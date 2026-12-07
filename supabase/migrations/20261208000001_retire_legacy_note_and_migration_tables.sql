-- ============================================================================
-- Phase E: Final Legacy Table Retirement (No DROP CASCADE)
-- ============================================================================
-- Retires: canonical_notes, user_note_overrides, user_note_tombstones,
--          and owner_migration_state in explicit dependency order.
-- ============================================================================

BEGIN;

-- 1. Safety Guard: Ensure user_notes holds all consolidated notes before retiring legacy tables
DO $$
DECLARE
  v_active_notes INTEGER;
BEGIN
  SELECT count(*) INTO v_active_notes FROM public.user_notes WHERE deleted_at IS NULL;
  IF v_active_notes < 32 THEN
    RAISE EXCEPTION 'Phase E aborted: expected at least 32 active notes in user_notes, found %', v_active_notes;
  END IF;
END $$;

-- 2. Drop triggers on retiring tables
DROP TRIGGER IF EXISTS tr_canonical_notes_updated_at ON public.canonical_notes;
DROP TRIGGER IF EXISTS tr_user_note_overrides_learning_activity ON public.user_note_overrides;
DROP TRIGGER IF EXISTS tr_user_note_overrides_updated_at ON public.user_note_overrides;
DROP TRIGGER IF EXISTS tr_user_tombstone_cascade_cleanup ON public.user_note_tombstones;
DROP TRIGGER IF EXISTS tr_owner_migration_state_updated_at ON public.owner_migration_state;

-- 3. Drop obsolete functions (explicit signatures, no CASCADE)
DROP FUNCTION IF EXISTS public.handle_tombstone_cascade_cleanup();
DROP FUNCTION IF EXISTS public.acquire_migration_lock(TEXT);
DROP FUNCTION IF EXISTS public.complete_owner_migration(TEXT, JSONB);
DROP FUNCTION IF EXISTS public.get_owner_migration_status();
DROP FUNCTION IF EXISTS public.release_migration_lock(TEXT);

-- 4. Drop the 4 retired tables in dependency order (no CASCADE)
DROP TABLE IF EXISTS public.user_note_tombstones;
DROP TABLE IF EXISTS public.user_note_overrides;
DROP TABLE IF EXISTS public.canonical_notes;
DROP TABLE IF EXISTS public.owner_migration_state;

COMMIT;
