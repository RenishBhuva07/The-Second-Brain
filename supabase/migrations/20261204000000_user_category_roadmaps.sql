-- ==============================================================================
-- The Second Brain - Neural Roadmap (user_category_roadmaps) Migration
-- ==============================================================================
-- 1. Provisions public.user_category_roadmaps for category-level knowledge
--    planning and manual documentation completion tracking.
-- 2. Enforces JSONB structural integrity via public.is_valid_roadmap_sections().
-- 3. Enforces unique (user_id, category_id) without redundant indexes.
-- 4. Provisions automatic updated_at trigger and strict owner-only RLS via
--    public.is_owner().
-- 5. Provides atomic, concurrency-safe RPCs:
--    - public.save_category_roadmap(p_category_id, p_sections, p_expected_version)
--    - public.toggle_roadmap_topic_completion(p_category_id, p_topic_id, p_completed, p_completed_at)
--    - public.link_roadmap_topic_note(p_category_id, p_topic_id, p_note_id)
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. JSONB STRUCTURE VALIDATOR
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_valid_roadmap_sections(p_sections JSONB)
RETURNS BOOLEAN AS $$
DECLARE
  v_section JSONB;
  v_topic JSONB;
BEGIN
  IF p_sections IS NULL OR jsonb_typeof(p_sections) <> 'array' THEN
    RETURN FALSE;
  END IF;

  FOR v_section IN SELECT value FROM jsonb_array_elements(p_sections)
  LOOP
    IF jsonb_typeof(v_section) <> 'object' THEN
      RETURN FALSE;
    END IF;

    IF jsonb_typeof(v_section -> 'id') <> 'string'
       OR NULLIF(TRIM(v_section ->> 'id'), '') IS NULL THEN
      RETURN FALSE;
    END IF;

    IF jsonb_typeof(v_section -> 'title') <> 'string'
       OR NULLIF(TRIM(v_section ->> 'title'), '') IS NULL THEN
      RETURN FALSE;
    END IF;

    IF jsonb_typeof(v_section -> 'topics') <> 'array' THEN
      RETURN FALSE;
    END IF;

    FOR v_topic IN SELECT value FROM jsonb_array_elements(v_section -> 'topics')
    LOOP
      IF jsonb_typeof(v_topic) <> 'object' THEN
        RETURN FALSE;
      END IF;

      IF jsonb_typeof(v_topic -> 'id') <> 'string'
         OR NULLIF(TRIM(v_topic ->> 'id'), '') IS NULL THEN
        RETURN FALSE;
      END IF;

      IF jsonb_typeof(v_topic -> 'title') <> 'string'
         OR NULLIF(TRIM(v_topic ->> 'title'), '') IS NULL THEN
        RETURN FALSE;
      END IF;

      IF jsonb_typeof(v_topic -> 'completed') <> 'boolean' THEN
        RETURN FALSE;
      END IF;

      IF (v_topic ? 'noteId')
         AND (v_topic -> 'noteId') <> 'null'::jsonb
         AND jsonb_typeof(v_topic -> 'noteId') <> 'string' THEN
        RETURN FALSE;
      END IF;

      IF (v_topic ? 'completedAt')
         AND (v_topic -> 'completedAt') <> 'null'::jsonb
         AND jsonb_typeof(v_topic -> 'completedAt') <> 'string' THEN
        RETURN FALSE;
      END IF;
    END LOOP;
  END LOOP;

  RETURN TRUE;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

REVOKE EXECUTE ON FUNCTION public.is_valid_roadmap_sections(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_valid_roadmap_sections(JSONB) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. USER CATEGORY ROADMAPS TABLE
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_category_roadmaps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL CHECK (char_length(trim(category_id)) > 0),
  sections JSONB NOT NULL DEFAULT '[]'::jsonb,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT unique_user_category_roadmap UNIQUE (user_id, category_id),
  CONSTRAINT valid_roadmap_sections_structure CHECK (public.is_valid_roadmap_sections(sections))
);

-- Note: unique_user_category_roadmap already creates a composite B-tree index on
-- (user_id, category_id), which covers both user-wide and per-category lookups
-- without introducing redundant indexes.

DROP TRIGGER IF EXISTS tr_user_category_roadmaps_updated_at ON public.user_category_roadmaps;
CREATE TRIGGER tr_user_category_roadmaps_updated_at
  BEFORE UPDATE ON public.user_category_roadmaps
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY & MINIMAL PRIVILEGES
-- ------------------------------------------------------------------------------
ALTER TABLE public.user_category_roadmaps ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_category_roadmaps FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_category_roadmaps TO authenticated;
GRANT ALL ON public.user_category_roadmaps TO service_role, postgres;

DROP POLICY IF EXISTS "Users can view their own category roadmaps" ON public.user_category_roadmaps;
CREATE POLICY "Users can view their own category roadmaps"
  ON public.user_category_roadmaps
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can create their own category roadmaps" ON public.user_category_roadmaps;
CREATE POLICY "Users can create their own category roadmaps"
  ON public.user_category_roadmaps
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can update their own category roadmaps" ON public.user_category_roadmaps;
CREATE POLICY "Users can update their own category roadmaps"
  ON public.user_category_roadmaps
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id AND public.is_owner())
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can delete their own category roadmaps" ON public.user_category_roadmaps;
CREATE POLICY "Users can delete their own category roadmaps"
  ON public.user_category_roadmaps
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id AND public.is_owner());

-- ------------------------------------------------------------------------------
-- 4. ATOMIC ROADMAP SAVE RPC WITH OPTIMISTIC CONCURRENCY CONTROL
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_category_roadmap(
  p_category_id TEXT,
  p_sections JSONB,
  p_expected_version INTEGER DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_user_id UUID;
  v_clean_category TEXT;
  v_existing RECORD;
  v_result JSONB;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Unauthorized: Caller is not the authorized owner.';
  END IF;

  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Authentication session missing.';
  END IF;

  v_clean_category := NULLIF(TRIM(p_category_id), '');
  IF v_clean_category IS NULL THEN
    RAISE EXCEPTION 'Invalid category_id: category_id is required.';
  END IF;

  IF NOT public.is_valid_roadmap_sections(p_sections) THEN
    RAISE EXCEPTION 'Invalid roadmap sections payload.';
  END IF;

  SELECT * INTO v_existing
  FROM public.user_category_roadmaps
  WHERE user_id = v_user_id AND category_id = v_clean_category
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    IF p_expected_version IS NOT NULL AND p_expected_version > 0 THEN
      RAISE EXCEPTION 'Concurrency conflict: Roadmap was modified or removed (current: 0, expected: %).',
        p_expected_version
        USING ERRCODE = 'P0002';
    END IF;

    INSERT INTO public.user_category_roadmaps (
      user_id,
      category_id,
      sections,
      version
    ) VALUES (
      v_user_id,
      v_clean_category,
      COALESCE(p_sections, '[]'::jsonb),
      1
    )
    RETURNING to_jsonb(public.user_category_roadmaps.*) INTO v_result;

    RETURN v_result;
  END IF;

  IF p_expected_version IS NOT NULL AND v_existing.version <> p_expected_version THEN
    RAISE EXCEPTION 'Concurrency conflict: Roadmap version has changed (current: %, expected: %).',
      v_existing.version, p_expected_version
      USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.user_category_roadmaps
  SET
    sections = COALESCE(p_sections, '[]'::jsonb),
    version = v_existing.version + 1,
    updated_at = timezone('utc'::text, now())
  WHERE id = v_existing.id
  RETURNING to_jsonb(public.user_category_roadmaps.*) INTO v_result;

  RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE ALL ON FUNCTION public.save_category_roadmap(TEXT, JSONB, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_category_roadmap(TEXT, JSONB, INTEGER) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. ATOMIC TOPIC COMPLETION TOGGLE RPC (CONCURRENT CROSS-DEVICE SAFE)
-- ------------------------------------------------------------------------------
-- Mutates only the targeted topic inside the latest server JSONB document under
-- a row lock so toggling Topic A on Device 1 never overwrites a concurrent toggle
-- on Topic B from Device 2.
CREATE OR REPLACE FUNCTION public.toggle_roadmap_topic_completion(
  p_category_id TEXT,
  p_topic_id TEXT,
  p_completed BOOLEAN,
  p_completed_at TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_user_id UUID;
  v_clean_category TEXT;
  v_clean_topic_id TEXT;
  v_existing RECORD;
  v_completed_at TEXT;
  v_found BOOLEAN := FALSE;
  v_next_sections JSONB := '[]'::jsonb;
  v_section JSONB;
  v_topic JSONB;
  v_next_topics JSONB;
  v_updated_topic JSONB;
  v_result JSONB;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Unauthorized: Caller is not the authorized owner.';
  END IF;

  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Authentication session missing.';
  END IF;

  v_clean_category := NULLIF(TRIM(p_category_id), '');
  v_clean_topic_id := NULLIF(TRIM(p_topic_id), '');
  IF v_clean_category IS NULL OR v_clean_topic_id IS NULL THEN
    RAISE EXCEPTION 'Invalid parameters: category_id and topic_id are required.';
  END IF;

  SELECT * INTO v_existing
  FROM public.user_category_roadmaps
  WHERE user_id = v_user_id AND category_id = v_clean_category
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Roadmap not found for category "%".', v_clean_category
      USING ERRCODE = 'P0002';
  END IF;

  IF p_completed THEN
    v_completed_at := COALESCE(
      NULLIF(TRIM(p_completed_at), ''),
      to_char(timezone('utc'::text, now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    );
  END IF;

  FOR v_section IN SELECT value FROM jsonb_array_elements(v_existing.sections)
  LOOP
    v_next_topics := '[]'::jsonb;
    FOR v_topic IN SELECT value FROM jsonb_array_elements(v_section -> 'topics')
    LOOP
      IF (v_topic ->> 'id') = v_clean_topic_id THEN
        v_found := TRUE;
        IF p_completed THEN
          v_updated_topic := (v_topic - 'completedAt') || jsonb_build_object(
            'completed', TRUE,
            'completedAt', v_completed_at
          );
        ELSE
          v_updated_topic := (v_topic - 'completedAt') || jsonb_build_object(
            'completed', FALSE
          );
        END IF;
        v_next_topics := v_next_topics || jsonb_build_array(v_updated_topic);
      ELSE
        v_next_topics := v_next_topics || jsonb_build_array(v_topic);
      END IF;
    END LOOP;

    v_next_sections := v_next_sections || jsonb_build_array(
      v_section || jsonb_build_object('topics', v_next_topics)
    );
  END LOOP;

  IF NOT v_found THEN
    RAISE EXCEPTION 'Roadmap topic "%" not found in category "%".', v_clean_topic_id, v_clean_category
      USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.user_category_roadmaps
  SET
    sections = v_next_sections,
    version = v_existing.version + 1,
    updated_at = timezone('utc'::text, now())
  WHERE id = v_existing.id
  RETURNING to_jsonb(public.user_category_roadmaps.*) INTO v_result;

  RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE ALL ON FUNCTION public.toggle_roadmap_topic_completion(TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_roadmap_topic_completion(TEXT, TEXT, BOOLEAN, TEXT) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 6. ATOMIC TOPIC NOTE LINK/UNLINK RPC
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.link_roadmap_topic_note(
  p_category_id TEXT,
  p_topic_id TEXT,
  p_note_id TEXT DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_user_id UUID;
  v_clean_category TEXT;
  v_clean_topic_id TEXT;
  v_clean_note_id TEXT;
  v_existing RECORD;
  v_found BOOLEAN := FALSE;
  v_next_sections JSONB := '[]'::jsonb;
  v_section JSONB;
  v_topic JSONB;
  v_next_topics JSONB;
  v_updated_topic JSONB;
  v_result JSONB;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Unauthorized: Caller is not the authorized owner.';
  END IF;

  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Authentication session missing.';
  END IF;

  v_clean_category := NULLIF(TRIM(p_category_id), '');
  v_clean_topic_id := NULLIF(TRIM(p_topic_id), '');
  v_clean_note_id := NULLIF(TRIM(COALESCE(p_note_id, '')), '');

  IF v_clean_category IS NULL OR v_clean_topic_id IS NULL THEN
    RAISE EXCEPTION 'Invalid parameters: category_id and topic_id are required.';
  END IF;

  SELECT * INTO v_existing
  FROM public.user_category_roadmaps
  WHERE user_id = v_user_id AND category_id = v_clean_category
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Roadmap not found for category "%".', v_clean_category
      USING ERRCODE = 'P0002';
  END IF;

  FOR v_section IN SELECT value FROM jsonb_array_elements(v_existing.sections)
  LOOP
    v_next_topics := '[]'::jsonb;
    FOR v_topic IN SELECT value FROM jsonb_array_elements(v_section -> 'topics')
    LOOP
      IF (v_topic ->> 'id') = v_clean_topic_id THEN
        v_found := TRUE;
        IF v_clean_note_id IS NOT NULL THEN
          v_updated_topic := (v_topic - 'noteId') || jsonb_build_object('noteId', v_clean_note_id);
        ELSE
          v_updated_topic := v_topic - 'noteId';
        END IF;
        v_next_topics := v_next_topics || jsonb_build_array(v_updated_topic);
      ELSE
        v_next_topics := v_next_topics || jsonb_build_array(v_topic);
      END IF;
    END LOOP;

    v_next_sections := v_next_sections || jsonb_build_array(
      v_section || jsonb_build_object('topics', v_next_topics)
    );
  END LOOP;

  IF NOT v_found THEN
    RAISE EXCEPTION 'Roadmap topic "%" not found in category "%".', v_clean_topic_id, v_clean_category
      USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.user_category_roadmaps
  SET
    sections = v_next_sections,
    version = v_existing.version + 1,
    updated_at = timezone('utc'::text, now())
  WHERE id = v_existing.id
  RETURNING to_jsonb(public.user_category_roadmaps.*) INTO v_result;

  RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE ALL ON FUNCTION public.link_roadmap_topic_note(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.link_roadmap_topic_note(TEXT, TEXT, TEXT) TO authenticated, service_role;

COMMIT;
