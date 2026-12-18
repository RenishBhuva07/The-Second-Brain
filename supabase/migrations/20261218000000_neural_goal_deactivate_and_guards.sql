-- ==============================================================================
-- The Second Brain - Reversible Neural Goal Lifecycle & Concurrency Guards
-- ==============================================================================
-- 1. Establishes a strict, consistent lock acquisition order:
--      public.user_categories -> dependent tables (user_category_roadmaps)
--    across deactivate_neural_goal, save_category_roadmap,
--    toggle_roadmap_topic_completion, and link_roadmap_topic_note.
-- 2. Adds public.lock_active_category_for_write(p_user_id, p_category_slug)
--    with FOR SHARE locking, strict built-in-only NOT FOUND fallback, and
--    rejection of unknown, deleted, planned, or archived categories.
-- 3. Adds public.deactivate_neural_goal(p_category_id UUID) for safe, atomic
--    Active -> Planned ("Move to Upcoming") transitions on custom categories.
-- 4. Adds FOR SHARE concurrency guards on user_notes and user_category_roadmaps,
--    preventing empty placeholder roadmap creation for inactive categories.
-- 5. Preserves the existing 16-table schema with zero new tables or columns.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. SHARED ACTIVE-CATEGORY LOCK & VALIDATION HELPER
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.lock_active_category_for_write(
  p_user_id UUID,
  p_category_slug TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_cat_status TEXT;
BEGIN
  SELECT status INTO v_cat_status
  FROM public.user_categories
  WHERE user_id = p_user_id
    AND slug = p_category_slug
  FOR SHARE;

  IF NOT FOUND THEN
    IF p_category_slug IN (
      'javascript', 'react', 'react-native', 'nodejs',
      'dsa', 'system-design', 'typescript', 'web-development'
    ) THEN
      RETURN;
    END IF;

    RAISE EXCEPTION 'Cannot write to unknown or deleted category "%".',
      p_category_slug;
  END IF;

  IF v_cat_status <> 'active' THEN
    RAISE EXCEPTION 'Category "%" is currently "%" and cannot accept active learning content.',
      p_category_slug, v_cat_status;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.lock_active_category_for_write(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lock_active_category_for_write(UUID, TEXT) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. SAFE REVERSIBLE LIFECYCLE RPC (active -> planned)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.deactivate_neural_goal(p_category_id UUID)
RETURNS public.user_categories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_existing public.user_categories;
  v_roadmap_id UUID;
  v_roadmap_sections JSONB;
  v_next_order INTEGER;
  v_updated public.user_categories;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Unauthorized: Caller is not the authorized owner.';
  END IF;

  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Authentication session missing.';
  END IF;

  -- Lock category row first (consistent lock-order root)
  SELECT * INTO v_existing
  FROM public.user_categories
  WHERE id = p_category_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Category not found or not owned by caller.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_existing.is_builtin THEN
    RAISE EXCEPTION 'Built-in core categories cannot be moved to Upcoming.';
  END IF;

  -- Idempotent: already planned
  IF v_existing.status = 'planned' THEN
    RETURN v_existing;
  END IF;

  IF v_existing.status = 'archived' THEN
    RAISE EXCEPTION 'Archived goals must be restored before moving to Upcoming.';
  END IF;

  -- Block if any user notes exist for this category (including archived or soft-deleted recoverable notes)
  IF EXISTS (
    SELECT 1
    FROM public.user_notes
    WHERE user_id = v_user_id
      AND category = v_existing.slug
  ) THEN
    RAISE EXCEPTION 'Cannot move "%" to Upcoming because it still has notes (including archived or recently deleted notes).',
      v_existing.name;
  END IF;

  -- Block if any note version recovery history exists for this category
  IF EXISTS (
    SELECT 1
    FROM public.note_versions
    WHERE user_id = v_user_id
      AND category = v_existing.slug
  ) THEN
    RAISE EXCEPTION 'Cannot move "%" to Upcoming because note version history exists for this category.',
      v_existing.name;
  END IF;

  -- Lock roadmap row after category row (matches user_categories -> user_category_roadmaps order)
  SELECT id, sections
  INTO v_roadmap_id, v_roadmap_sections
  FROM public.user_category_roadmaps
  WHERE user_id = v_user_id
    AND category_id = v_existing.slug
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    IF jsonb_array_length(COALESCE(v_roadmap_sections, '[]'::jsonb)) > 0 THEN
      RAISE EXCEPTION 'Cannot move "%" to Upcoming because it has a Neural Roadmap. Clear or remove the roadmap first.',
        v_existing.name;
    END IF;

    DELETE FROM public.user_category_roadmaps
    WHERE id = v_roadmap_id
      AND user_id = v_user_id
      AND jsonb_array_length(COALESCE(sections, '[]'::jsonb)) = 0;
  END IF;

  SELECT COALESCE(MAX(order_index), -1) + 1
  INTO v_next_order
  FROM public.user_categories
  WHERE user_id = v_user_id AND status = 'planned';

  PERFORM set_config('app.category_rpc', '1', true);

  UPDATE public.user_categories
  SET
    status = 'planned',
    activated_at = NULL,
    archived_at = NULL,
    order_index = v_next_order
  WHERE id = p_category_id AND user_id = v_user_id
  RETURNING * INTO v_updated;

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.deactivate_neural_goal(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deactivate_neural_goal(UUID) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 3. CONCURRENCY PROTECTION TRIGGERS FOR DEPENDENT WRITES
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_active_category_for_note()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
     AND NEW.category IS NOT DISTINCT FROM OLD.category
     AND OLD.deleted_at IS NULL THEN
    RETURN NEW;
  END IF;

  PERFORM public.lock_active_category_for_write(NEW.user_id, NEW.category);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_guard_active_category_for_note ON public.user_notes;
CREATE TRIGGER tr_guard_active_category_for_note
  BEFORE INSERT OR UPDATE OF category, deleted_at ON public.user_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_active_category_for_note();

CREATE OR REPLACE FUNCTION public.guard_active_category_for_roadmap()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  PERFORM public.lock_active_category_for_write(NEW.user_id, NEW.category_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_guard_active_category_for_roadmap ON public.user_category_roadmaps;
CREATE TRIGGER tr_guard_active_category_for_roadmap
  BEFORE INSERT OR UPDATE OF category_id, sections ON public.user_category_roadmaps
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_active_category_for_roadmap();

-- ------------------------------------------------------------------------------
-- 4. UPDATE ROADMAP RPCs TO ACQUIRE CATEGORY LOCK FIRST (DEADLOCK-FREE)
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

  -- Lock category row first (matches user_categories -> user_category_roadmaps order)
  PERFORM public.lock_active_category_for_write(v_user_id, v_clean_category);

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

  -- Lock category row first (matches user_categories -> user_category_roadmaps order)
  PERFORM public.lock_active_category_for_write(v_user_id, v_clean_category);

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

  -- Lock category row first (matches user_categories -> user_category_roadmaps order)
  PERFORM public.lock_active_category_for_write(v_user_id, v_clean_category);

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
