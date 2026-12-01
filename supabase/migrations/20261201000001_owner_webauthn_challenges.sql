-- ==============================================================================
-- The Second Brain - Dedicated Domain-Scoped & Session-Bound WebAuthn Challenges
-- ==============================================================================
-- Replaces the single shared challenge slot on `owner_security_config` with a
-- dedicated `owner_webauthn_challenges` table and atomic `consume_webauthn_challenge`
-- RPC so concurrent devices, registration, and authentication ceremonies never
-- overwrite each other and cannot suffer from UPDATE ... RETURNING NULL bugs.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.owner_webauthn_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id UUID REFERENCES auth.sessions(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('registration', 'authentication')),
  challenge TEXT NOT NULL,
  origin TEXT NOT NULL,
  rp_id TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT owner_webauthn_challenges_session_scope CHECK (
    (purpose = 'authentication' AND session_id IS NULL)
    OR (purpose = 'registration' AND session_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_owner_webauthn_challenges_user_purpose
  ON public.owner_webauthn_challenges (user_id, purpose, expires_at);

CREATE INDEX IF NOT EXISTS idx_owner_webauthn_challenges_cleanup
  ON public.owner_webauthn_challenges (expires_at, consumed_at);

-- Strict server-only access via RLS
ALTER TABLE public.owner_webauthn_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.owner_webauthn_challenges FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.owner_webauthn_challenges TO service_role, postgres;

-- Atomic, single-use challenge consumption with row-level lock
CREATE OR REPLACE FUNCTION public.consume_webauthn_challenge(
  p_challenge_id UUID,
  p_user_id UUID,
  p_purpose TEXT,
  p_session_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_row RECORD;
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
  SELECT * INTO v_row
  FROM public.owner_webauthn_challenges
  WHERE id = p_challenge_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'found', false,
      'consumed', false,
      'reason', 'not_found'
    );
  END IF;

  IF v_row.user_id <> p_user_id THEN
    RETURN jsonb_build_object(
      'found', false,
      'consumed', false,
      'reason', 'owner_mismatch'
    );
  END IF;

  IF v_row.purpose <> p_purpose THEN
    RETURN jsonb_build_object(
      'found', true,
      'consumed', false,
      'reason', 'purpose_mismatch',
      'expected_purpose', p_purpose,
      'actual_purpose', v_row.purpose
    );
  END IF;

  IF v_row.purpose = 'registration' AND (p_session_id IS NULL OR v_row.session_id IS NULL OR v_row.session_id <> p_session_id) THEN
    RETURN jsonb_build_object(
      'found', true,
      'consumed', false,
      'reason', 'session_mismatch'
    );
  END IF;

  IF v_row.consumed_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'found', true,
      'consumed', false,
      'reason', 'already_consumed',
      'consumed_at', v_row.consumed_at
    );
  END IF;

  IF v_row.expires_at < v_now THEN
    RETURN jsonb_build_object(
      'found', true,
      'consumed', false,
      'reason', 'expired',
      'expires_at', v_row.expires_at
    );
  END IF;

  UPDATE public.owner_webauthn_challenges
  SET consumed_at = v_now
  WHERE id = p_challenge_id;

  RETURN jsonb_build_object(
    'found', true,
    'consumed', true,
    'id', v_row.id,
    'user_id', v_row.user_id,
    'session_id', v_row.session_id,
    'purpose', v_row.purpose,
    'challenge', v_row.challenge,
    'origin', v_row.origin,
    'rp_id', v_row.rp_id,
    'expires_at', v_row.expires_at,
    'created_at', v_row.created_at
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE EXECUTE ON FUNCTION public.consume_webauthn_challenge(UUID, UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_webauthn_challenge(UUID, UUID, TEXT, UUID) TO service_role;

-- Safe cleanup of stale expired / consumed challenges
CREATE OR REPLACE FUNCTION public.cleanup_expired_webauthn_challenges()
RETURNS INTEGER AS $$
DECLARE
  v_deleted INTEGER;
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
  DELETE FROM public.owner_webauthn_challenges
  WHERE expires_at < v_now - interval '5 minutes'
     OR (consumed_at IS NOT NULL AND consumed_at < v_now - interval '1 hour');

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE EXECUTE ON FUNCTION public.cleanup_expired_webauthn_challenges() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_webauthn_challenges() TO service_role;

-- Clear any legacy single-slot challenge state on owner_security_config
UPDATE public.owner_security_config
SET current_challenge = NULL,
    challenge_expires_at = NULL
WHERE current_challenge IS NOT NULL
   OR challenge_expires_at IS NOT NULL;
