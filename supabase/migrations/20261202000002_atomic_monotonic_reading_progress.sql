-- ==============================================================================
-- The Second Brain - Atomic Monotonic Reading Progress Migration (Prepared)
-- ==============================================================================
-- Enforces atomic high-water-mark reading progress at the database level
-- without adding new tables or columns:
--   1. Adds `public.upsert_reading_progress(p_slug, p_progress, p_note_id)` RPC:
--      - Strictly enforces `public.is_owner()` and `auth.uid()` ownership.
--      - Clamps `p_progress` to `[0.0000, 1.0000]`.
--      - Preserves reading progress across note slug renames by matching
--        `(user_id, note_id)` when `p_note_id` is provided and no row exists
--        at `p_slug` yet.
--      - Atomically enforces `GREATEST(existing.progress, incoming.progress)`
--        via `INSERT ... ON CONFLICT (user_id, slug) DO UPDATE`.
--      - Repairs missing/legacy `note_id` associations when `p_note_id` is supplied.
--   2. Adds a narrowly scoped `BEFORE UPDATE` trigger
--      `tr_user_reading_progress_monotonic` so any direct table `UPDATE` also
--      cannot regress `progress` below `OLD.progress` (while `DELETE` remains
--      unaffected for cascade cleanup).
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.enforce_monotonic_reading_progress()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.progress IS NULL OR NEW.progress < OLD.progress THEN
    NEW.progress = OLD.progress;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tr_user_reading_progress_monotonic ON public.user_reading_progress;
CREATE TRIGGER tr_user_reading_progress_monotonic
  BEFORE UPDATE OF progress ON public.user_reading_progress
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_monotonic_reading_progress();

CREATE OR REPLACE FUNCTION public.upsert_reading_progress(
  p_slug TEXT,
  p_progress NUMERIC,
  p_note_id UUID DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_user_id UUID;
  v_clean_slug TEXT;
  v_clamped_progress NUMERIC(5, 4);
  v_renamed_row RECORD;
  v_result JSONB;
BEGIN
  -- Strict Owner Authorization Check
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Unauthorized: Caller is not the authorized owner.';
  END IF;

  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Authentication session missing.';
  END IF;

  v_clean_slug := NULLIF(TRIM(p_slug), '');
  IF v_clean_slug IS NULL THEN
    RAISE EXCEPTION 'Invalid reading progress payload: slug is required.';
  END IF;

  v_clamped_progress := LEAST(1.0000, GREATEST(0.0000, COALESCE(p_progress, 0.0000)));

  -- If the note's slug was renamed, migrate the existing progress row matched by
  -- stable `note_id` in place when no row exists at the new slug yet.
  IF p_note_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.user_reading_progress
    WHERE user_id = v_user_id AND slug = v_clean_slug
  ) THEN
    SELECT * INTO v_renamed_row
    FROM public.user_reading_progress
    WHERE user_id = v_user_id AND note_id = p_note_id
    ORDER BY progress DESC, updated_at DESC
    LIMIT 1
    FOR UPDATE;

    IF v_renamed_row.id IS NOT NULL THEN
      UPDATE public.user_reading_progress
      SET
        slug = v_clean_slug,
        progress = GREATEST(v_renamed_row.progress, v_clamped_progress),
        updated_at = timezone('utc'::text, now())
      WHERE id = v_renamed_row.id
      RETURNING to_jsonb(public.user_reading_progress.*) INTO v_result;

      RETURN v_result;
    END IF;
  END IF;

  -- Atomic high-water-mark upsert on `(user_id, slug)`
  INSERT INTO public.user_reading_progress (
    user_id,
    slug,
    note_id,
    progress,
    updated_at
  ) VALUES (
    v_user_id,
    v_clean_slug,
    p_note_id,
    v_clamped_progress,
    timezone('utc'::text, now())
  )
  ON CONFLICT (user_id, slug) DO UPDATE
  SET
    progress = GREATEST(public.user_reading_progress.progress, EXCLUDED.progress),
    note_id = COALESCE(EXCLUDED.note_id, public.user_reading_progress.note_id),
    updated_at = timezone('utc'::text, now())
  RETURNING to_jsonb(public.user_reading_progress.*) INTO v_result;

  RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE ALL ON FUNCTION public.upsert_reading_progress(TEXT, NUMERIC, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_reading_progress(TEXT, NUMERIC, UUID) TO authenticated, service_role;

COMMIT;
