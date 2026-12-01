-- ==============================================================================
-- The Second Brain - Phase 1.1: Owner Authentication & RLS Lockdown Migration
-- ==============================================================================
-- 1. Provisions public.owner_security_config (single-owner security state & rate limiting)
-- 2. Provisions public.owner_passkeys (multi-device WebAuthn passkey credentials)
-- 3. Implements secure SECURITY DEFINER helper functions with explicit search_path
-- 4. Revokes public/anon access on canonical_notes and sets owner-only RLS policy
-- 5. Tightens RLS policies across all 10 user tables to the immutable owner UUID
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. OWNER SECURITY CONFIGURATION (Single-Row Table)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.owner_security_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  owner_email TEXT NOT NULL UNIQUE DEFAULT 'renish.bhuva.07@gmail.com',
  pin_hash TEXT,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  current_challenge TEXT,
  challenge_expires_at TIMESTAMPTZ,
  recovery_in_progress BOOLEAN NOT NULL DEFAULT FALSE,
  recovery_requested_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT single_owner_config_row CHECK (owner_email = 'renish.bhuva.07@gmail.com')
);

CREATE INDEX IF NOT EXISTS idx_owner_security_config_user ON public.owner_security_config (user_id);

DROP TRIGGER IF EXISTS tr_owner_security_config_updated_at ON public.owner_security_config;
CREATE TRIGGER tr_owner_security_config_updated_at
  BEFORE UPDATE ON public.owner_security_config
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- RLS: Table is strictly restricted to server-side service_role
ALTER TABLE public.owner_security_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.owner_security_config FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.owner_security_config TO service_role, postgres;

-- ------------------------------------------------------------------------------
-- 2. OWNER PASSKEYS (Multi-device WebAuthn Passkeys: MacBook, iPhone, etc.)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.owner_passkeys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  public_key TEXT NOT NULL,
  counter BIGINT NOT NULL DEFAULT 0,
  device_label TEXT NOT NULL,
  transports TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  last_used_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_owner_passkeys_user_id ON public.owner_passkeys (user_id);
CREATE INDEX IF NOT EXISTS idx_owner_passkeys_credential_id ON public.owner_passkeys (credential_id);

-- RLS: Authenticated owner can view registered devices; mutations reserved for service_role
ALTER TABLE public.owner_passkeys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.owner_passkeys FROM PUBLIC, anon;
GRANT SELECT ON public.owner_passkeys TO authenticated;
GRANT ALL ON public.owner_passkeys TO service_role, postgres;

-- ------------------------------------------------------------------------------
-- 3. SECURE SECURITY DEFINER FUNCTIONS (Explicit search_path & permissions)
-- ------------------------------------------------------------------------------

-- 3.1 Immutable Owner UUID Resolver
CREATE OR REPLACE FUNCTION public.get_owner_user_id()
RETURNS UUID AS $$
DECLARE
  v_user_id UUID;
BEGIN
  -- First try from owner_security_config
  SELECT user_id INTO v_user_id FROM public.owner_security_config LIMIT 1;
  IF v_user_id IS NOT NULL THEN
    RETURN v_user_id;
  END IF;

  -- Fallback to auth.users lookup by immutable owner email
  SELECT id INTO v_user_id FROM auth.users WHERE email = 'renish.bhuva.07@gmail.com' LIMIT 1;
  RETURN v_user_id;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE EXECUTE ON FUNCTION public.get_owner_user_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_owner_user_id() TO authenticated, service_role;

-- 3.2 Owner Check Helper (Enforces active unrevoked session in auth.sessions & recovery lock)
CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS BOOLEAN AS $$
DECLARE
  v_owner_id UUID;
  v_session_id UUID;
  v_cfg RECORD;
BEGIN
  v_owner_id := public.get_owner_user_id();
  IF auth.uid() IS NULL OR auth.uid() <> v_owner_id THEN
    RETURN FALSE;
  END IF;

  -- 1. Check owner security configuration (PIN must be initialized and no active recovery lock)
  SELECT pin_hash, recovery_in_progress 
  INTO v_cfg
  FROM public.owner_security_config
  WHERE user_id = v_owner_id
  LIMIT 1;

  -- Block all private data access if PIN has never been initialized
  -- or if a forgotten PIN recovery is actively in progress
  IF v_cfg.pin_hash IS NULL OR v_cfg.recovery_in_progress IS TRUE THEN
    RETURN FALSE;
  END IF;

  -- 2. If session_id claim is present in JWT, ensure session exists and has not been revoked
  v_session_id := NULLIF(auth.jwt() ->> 'session_id', '')::UUID;
  IF v_session_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM auth.sessions 
      WHERE id = v_session_id 
        AND user_id = v_owner_id
        AND (not_after IS NULL OR not_after > now())
    ) THEN
      RETURN FALSE;
    END IF;
  END IF;

  RETURN TRUE;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE EXECUTE ON FUNCTION public.is_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_owner() TO authenticated, service_role;

-- 3.3 Atomic PIN Attempt Reservation (Enforces lockout & resets expired locks)
CREATE OR REPLACE FUNCTION public.reserve_pin_attempt()
RETURNS JSONB AS $$
DECLARE
  v_cfg RECORD;
  v_new_attempts INTEGER;
  v_locked_until TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_cfg 
  FROM public.owner_security_config 
  LIMIT 1 
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'error', 'Security configuration not initialized'
    );
  END IF;

  -- Check if active lockout exists
  IF v_cfg.locked_until IS NOT NULL THEN
    IF v_cfg.locked_until > timezone('utc'::text, now()) THEN
      RETURN jsonb_build_object(
        'allowed', false,
        'error', 'Account is temporarily locked due to too many failed attempts.',
        'locked_until', v_cfg.locked_until,
        'remaining_seconds', CEIL(EXTRACT(EPOCH FROM (v_cfg.locked_until - timezone('utc'::text, now()))))
      );
    ELSE
      -- Expired lockout: reset counter
      v_cfg.failed_attempts := 0;
      v_cfg.locked_until := NULL;
    END IF;
  END IF;

  -- Atomically reserve attempt before validation
  v_new_attempts := v_cfg.failed_attempts + 1;
  IF v_new_attempts >= 5 THEN
    v_locked_until := timezone('utc'::text, now()) + interval '15 minutes';
  ELSE
    v_locked_until := NULL;
  END IF;

  UPDATE public.owner_security_config
  SET failed_attempts = v_new_attempts,
      locked_until = v_locked_until,
      updated_at = timezone('utc'::text, now())
  WHERE id = v_cfg.id;

  RETURN jsonb_build_object(
    'allowed', true,
    'attempt_number', v_new_attempts,
    'remaining_attempts', GREATEST(0, 5 - v_new_attempts),
    'locked_until', v_locked_until,
    'pin_hash', v_cfg.pin_hash
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE EXECUTE ON FUNCTION public.reserve_pin_attempt() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_pin_attempt() TO service_role;

-- 3.4 Reset PIN Attempts upon Successful Verification
CREATE OR REPLACE FUNCTION public.reset_pin_attempts()
RETURNS VOID AS $$
BEGIN
  UPDATE public.owner_security_config
  SET failed_attempts = 0,
      locked_until = NULL,
      updated_at = timezone('utc'::text, now());
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE EXECUTE ON FUNCTION public.reset_pin_attempts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_pin_attempts() TO service_role;

-- 3.5 WebAuthn Counter Validation & Update (Handles zero-counter & synced passkeys)
CREATE OR REPLACE FUNCTION public.verify_and_update_passkey_counter(
  p_credential_id TEXT,
  p_new_counter BIGINT
)
RETURNS JSONB AS $$
DECLARE
  v_passkey RECORD;
BEGIN
  SELECT * INTO v_passkey 
  FROM public.owner_passkeys 
  WHERE credential_id = p_credential_id 
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'error', 'Passkey not found');
  END IF;

  -- Standard WebAuthn Counter Check:
  -- Only enforce strictly increasing counters if counter is actively supported (> 0).
  -- Synced passkeys (Apple Keychain / Google Password Manager) typically emit 0.
  IF v_passkey.counter > 0 AND p_new_counter > 0 AND p_new_counter <= v_passkey.counter THEN
    RETURN jsonb_build_object('valid', false, 'error', 'Potential replay attack: signature counter did not advance');
  END IF;

  UPDATE public.owner_passkeys
  SET counter = p_new_counter,
      last_used_at = timezone('utc'::text, now())
  WHERE id = v_passkey.id;

  RETURN jsonb_build_object('valid', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE EXECUTE ON FUNCTION public.verify_and_update_passkey_counter(TEXT, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_and_update_passkey_counter(TEXT, BIGINT) TO service_role;

-- ------------------------------------------------------------------------------
-- 4. CANONICAL NOTES RLS & PERMISSION LOCKDOWN
-- ------------------------------------------------------------------------------
-- Revoke public read access from anon role
REVOKE SELECT ON public.canonical_notes FROM anon;

DROP POLICY IF EXISTS "Canonical notes are readable by everyone" ON public.canonical_notes;
DROP POLICY IF EXISTS "Canonical notes owner only access" ON public.canonical_notes;

CREATE POLICY "Canonical notes owner only access"
  ON public.canonical_notes
  FOR SELECT
  TO authenticated
  USING (auth.uid() = public.get_owner_user_id());

-- ------------------------------------------------------------------------------
-- 5. OWNER PASSKEYS RLS POLICY
-- ------------------------------------------------------------------------------
DROP POLICY IF EXISTS "Owner can view their own passkeys" ON public.owner_passkeys;
CREATE POLICY "Owner can view their own passkeys"
  ON public.owner_passkeys
  FOR SELECT
  TO authenticated
  USING (auth.uid() = public.get_owner_user_id());

-- ------------------------------------------------------------------------------
-- 6. TIGHTEN RLS ON ALL 10 USER TABLES TO IMMUTABLE OWNER UUID
-- ------------------------------------------------------------------------------

-- 6.1 user_notes
DROP POLICY IF EXISTS "Users can view their own notes" ON public.user_notes;
CREATE POLICY "Users can view their own notes"
  ON public.user_notes FOR SELECT
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can create their own notes" ON public.user_notes;
CREATE POLICY "Users can create their own notes"
  ON public.user_notes FOR INSERT
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can update their own notes" ON public.user_notes;
CREATE POLICY "Users can update their own notes"
  ON public.user_notes FOR UPDATE
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id())
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can delete their own notes" ON public.user_notes;
CREATE POLICY "Users can delete their own notes"
  ON public.user_notes FOR DELETE
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

-- 6.2 user_note_overrides
DROP POLICY IF EXISTS "Users can view their own note overrides" ON public.user_note_overrides;
CREATE POLICY "Users can view their own note overrides"
  ON public.user_note_overrides FOR SELECT
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can create their own note overrides" ON public.user_note_overrides;
CREATE POLICY "Users can create their own note overrides"
  ON public.user_note_overrides FOR INSERT
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can update their own note overrides" ON public.user_note_overrides;
CREATE POLICY "Users can update their own note overrides"
  ON public.user_note_overrides FOR UPDATE
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id())
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can delete their own note overrides" ON public.user_note_overrides;
CREATE POLICY "Users can delete their own note overrides"
  ON public.user_note_overrides FOR DELETE
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

-- 6.3 user_note_tombstones
DROP POLICY IF EXISTS "Users can view their own tombstones" ON public.user_note_tombstones;
CREATE POLICY "Users can view their own tombstones"
  ON public.user_note_tombstones FOR SELECT
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can create their own tombstones" ON public.user_note_tombstones;
CREATE POLICY "Users can create their own tombstones"
  ON public.user_note_tombstones FOR INSERT
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can delete their own tombstones" ON public.user_note_tombstones;
CREATE POLICY "Users can delete their own tombstones"
  ON public.user_note_tombstones FOR DELETE
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

-- 6.4 note_revisions
DROP POLICY IF EXISTS "Users can view their own note revisions" ON public.note_revisions;
CREATE POLICY "Users can view their own note revisions"
  ON public.note_revisions FOR SELECT
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can create their own note revisions" ON public.note_revisions;
CREATE POLICY "Users can create their own note revisions"
  ON public.note_revisions FOR INSERT
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can delete their own note revisions" ON public.note_revisions;
CREATE POLICY "Users can delete their own note revisions"
  ON public.note_revisions FOR DELETE
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

-- 6.5 user_favorites
DROP POLICY IF EXISTS "Users can view their own favorites" ON public.user_favorites;
CREATE POLICY "Users can view their own favorites"
  ON public.user_favorites FOR SELECT
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can insert their own favorites" ON public.user_favorites;
CREATE POLICY "Users can insert their own favorites"
  ON public.user_favorites FOR INSERT
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can delete their own favorites" ON public.user_favorites;
CREATE POLICY "Users can delete their own favorites"
  ON public.user_favorites FOR DELETE
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

-- 6.6 user_bookmarks
DROP POLICY IF EXISTS "Users can view their own bookmarks" ON public.user_bookmarks;
CREATE POLICY "Users can view their own bookmarks"
  ON public.user_bookmarks FOR SELECT
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can insert their own bookmarks" ON public.user_bookmarks;
CREATE POLICY "Users can insert their own bookmarks"
  ON public.user_bookmarks FOR INSERT
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can delete their own bookmarks" ON public.user_bookmarks;
CREATE POLICY "Users can delete their own bookmarks"
  ON public.user_bookmarks FOR DELETE
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

-- 6.7 user_recent_views
DROP POLICY IF EXISTS "Users can view their own recent views" ON public.user_recent_views;
CREATE POLICY "Users can view their own recent views"
  ON public.user_recent_views FOR SELECT
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can insert their own recent views" ON public.user_recent_views;
CREATE POLICY "Users can insert their own recent views"
  ON public.user_recent_views FOR INSERT
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can update their own recent views" ON public.user_recent_views;
CREATE POLICY "Users can update their own recent views"
  ON public.user_recent_views FOR UPDATE
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id())
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can delete their own recent views" ON public.user_recent_views;
CREATE POLICY "Users can delete their own recent views"
  ON public.user_recent_views FOR DELETE
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

-- 6.8 user_reading_progress
DROP POLICY IF EXISTS "Users can view their own reading progress" ON public.user_reading_progress;
CREATE POLICY "Users can view their own reading progress"
  ON public.user_reading_progress FOR SELECT
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can insert their own reading progress" ON public.user_reading_progress;
CREATE POLICY "Users can insert their own reading progress"
  ON public.user_reading_progress FOR INSERT
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can update their own reading progress" ON public.user_reading_progress;
CREATE POLICY "Users can update their own reading progress"
  ON public.user_reading_progress FOR UPDATE
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id())
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can delete their own reading progress" ON public.user_reading_progress;
CREATE POLICY "Users can delete their own reading progress"
  ON public.user_reading_progress FOR DELETE
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

-- 6.9 user_study_reviews
DROP POLICY IF EXISTS "Users can view their own study reviews" ON public.user_study_reviews;
CREATE POLICY "Users can view their own study reviews"
  ON public.user_study_reviews FOR SELECT
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can insert their own study reviews" ON public.user_study_reviews;
CREATE POLICY "Users can insert their own study reviews"
  ON public.user_study_reviews FOR INSERT
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can delete their own study reviews" ON public.user_study_reviews;
CREATE POLICY "Users can delete their own study reviews"
  ON public.user_study_reviews FOR DELETE
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

-- 6.10 user_settings
DROP POLICY IF EXISTS "Users can view their own settings" ON public.user_settings;
CREATE POLICY "Users can view their own settings"
  ON public.user_settings FOR SELECT
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can insert their own settings" ON public.user_settings;
CREATE POLICY "Users can insert their own settings"
  ON public.user_settings FOR INSERT
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can update their own settings" ON public.user_settings;
CREATE POLICY "Users can update their own settings"
  ON public.user_settings FOR UPDATE
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id())
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

DROP POLICY IF EXISTS "Users can delete their own settings" ON public.user_settings;
CREATE POLICY "Users can delete their own settings"
  ON public.user_settings FOR DELETE
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());
