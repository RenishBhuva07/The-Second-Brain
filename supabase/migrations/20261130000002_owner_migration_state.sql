-- ==============================================================================
-- The Second Brain - Phase 5: Owner Remote Migration State & Concurrency Lock
-- ==============================================================================
-- 1. Provisions public.owner_migration_state tracking trusted, owner-specific
--    migration completion and multi-device concurrency locking.
-- 2. Implements trusted SECURITY DEFINER functions for acquiring locks,
--    releasing locks, and marking migration complete only with matching lock tokens.
-- 3. Restricts access strictly via public.is_owner().
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.owner_migration_state (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  migration_completed BOOLEAN NOT NULL DEFAULT false,
  migrated_at TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  record_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
  lock_token TEXT,
  locked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_owner_migration_state_user 
  ON public.owner_migration_state (user_id);

DROP TRIGGER IF EXISTS tr_owner_migration_state_updated_at ON public.owner_migration_state;
CREATE TRIGGER tr_owner_migration_state_updated_at
  BEFORE UPDATE ON public.owner_migration_state
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.owner_migration_state ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owner can view their own migration state" ON public.owner_migration_state;
CREATE POLICY "Owner can view their own migration state"
  ON public.owner_migration_state
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND public.is_owner());

-- ------------------------------------------------------------------------------
-- 1. Helper: Acquire Migration Lock (Prevents concurrent migration across devices)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.acquire_migration_lock(p_token TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  v_owner_id UUID;
  v_current RECORD;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Unauthorized: only the verified workspace owner can acquire a migration lock.';
  END IF;

  v_owner_id := auth.uid();

  -- Upsert owner row if not exists
  INSERT INTO public.owner_migration_state (user_id)
  VALUES (v_owner_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT lock_token, locked_at, migration_completed 
  INTO v_current 
  FROM public.owner_migration_state
  WHERE user_id = v_owner_id
  FOR UPDATE;

  -- If already migrated, do not acquire new lock
  IF v_current.migration_completed IS TRUE THEN
    RETURN FALSE;
  END IF;

  -- Lock is active if locked within the last 15 minutes by a different token
  IF v_current.lock_token IS NOT NULL 
     AND v_current.lock_token <> p_token 
     AND v_current.locked_at > (timezone('utc'::text, now()) - interval '15 minutes') THEN
    RETURN FALSE; -- Locked by another device/session
  END IF;

  UPDATE public.owner_migration_state
  SET lock_token = p_token,
      locked_at = timezone('utc'::text, now()),
      updated_at = timezone('utc'::text, now())
  WHERE user_id = v_owner_id;

  RETURN TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

-- ------------------------------------------------------------------------------
-- 2. Helper: Release Migration Lock
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.release_migration_lock(p_token TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  v_owner_id UUID;
BEGIN
  IF NOT public.is_owner() THEN
    RETURN FALSE;
  END IF;

  v_owner_id := auth.uid();

  UPDATE public.owner_migration_state
  SET lock_token = NULL,
      locked_at = NULL,
      updated_at = timezone('utc'::text, now())
  WHERE user_id = v_owner_id 
    AND (lock_token = p_token OR locked_at < (timezone('utc'::text, now()) - interval '15 minutes'));

  RETURN TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

-- ------------------------------------------------------------------------------
-- 3. Helper: Complete Migration (Trusted server-side completion recording)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.complete_owner_migration(p_token TEXT, p_counts JSONB)
RETURNS BOOLEAN AS $$
DECLARE
  v_owner_id UUID;
  v_current RECORD;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Unauthorized: only the verified workspace owner can complete migration.';
  END IF;

  v_owner_id := auth.uid();

  SELECT lock_token, locked_at 
  INTO v_current 
  FROM public.owner_migration_state
  WHERE user_id = v_owner_id
  FOR UPDATE;

  -- Verify that caller holds the active lock
  IF v_current.lock_token IS NULL OR v_current.lock_token <> p_token THEN
    RAISE EXCEPTION 'Cannot complete migration: invalid or expired lock token.';
  END IF;

  UPDATE public.owner_migration_state
  SET migration_completed = true,
      migrated_at = timezone('utc'::text, now()),
      verified_at = timezone('utc'::text, now()),
      record_counts = COALESCE(p_counts, '{}'::jsonb),
      lock_token = NULL,
      locked_at = NULL,
      updated_at = timezone('utc'::text, now())
  WHERE user_id = v_owner_id;

  RETURN TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

-- ------------------------------------------------------------------------------
-- 4. Helper: Get Owner Migration Status
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_owner_migration_status()
RETURNS JSONB AS $$
DECLARE
  v_owner_id UUID;
  v_state RECORD;
BEGIN
  IF NOT public.is_owner() THEN
    RETURN jsonb_build_object('migration_completed', false, 'is_locked', false);
  END IF;

  v_owner_id := auth.uid();

  SELECT * INTO v_state 
  FROM public.owner_migration_state
  WHERE user_id = v_owner_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'migration_completed', false,
      'is_locked', false,
      'migrated_at', null,
      'record_counts', '{}'::jsonb
    );
  END IF;

  RETURN jsonb_build_object(
    'migration_completed', v_state.migration_completed,
    'is_locked', (v_state.lock_token IS NOT NULL AND v_state.locked_at > timezone('utc'::text, now()) - interval '15 minutes'),
    'migrated_at', v_state.migrated_at,
    'verified_at', v_state.verified_at,
    'record_counts', v_state.record_counts
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE ALL ON FUNCTION public.acquire_migration_lock(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.acquire_migration_lock(TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.release_migration_lock(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.release_migration_lock(TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.complete_owner_migration(TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_owner_migration(TEXT, JSONB) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_owner_migration_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_owner_migration_status() TO authenticated, service_role;

GRANT SELECT ON public.owner_migration_state TO authenticated, service_role;
