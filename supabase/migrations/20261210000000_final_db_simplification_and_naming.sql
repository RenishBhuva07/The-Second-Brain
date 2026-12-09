-- ==============================================================================
-- The Second Brain - Final Database Simplification & Naming Standardization
-- ==============================================================================
-- Implements the 5 approved changes:
--   1. Rename `note_revisions` -> `note_versions` and `save_note_with_revision` -> `save_note_with_version`
--   2. Enforce single previous version retention per (user_id, note_id) with full restorable metadata
--      and reversible restoration (`restore_previous_note_version`)
--   3. Rename `user_study_reviews` -> `user_note_revisions` preserving all data, constraints & RPCs
--   4. Enforce maximum 5 recently viewed notes per user in `user_recent_views` via atomic RPC & trigger
--   5. Remove Undo Learning (`unmark_note_as_learned`) and retire `user_note_undone_operations`
--
-- Target public schema table count: 16 -> 15.
-- ==============================================================================

BEGIN;

-- ==============================================================================
-- PART 1 & 2: Rename `note_revisions` -> `note_versions` & Single Snapshot Retention
-- ==============================================================================

-- 1.1 Verify and deterministically prune historical snapshots before adding UNIQUE (user_id, note_id).
-- Abort on any orphaned snapshot, ambiguous version relationship, or missing immediately-previous version.
DO $$
DECLARE
  v_orphaned_cnt INTEGER;
  v_invalid_note_version_cnt INTEGER;
  v_missing_prev_cnt INTEGER;
  v_ambiguous_prev_cnt INTEGER;
  v_remaining_cnt INTEGER;
  v_distinct_notes_cnt INTEGER;
BEGIN
  -- Check for snapshots pointing to missing or deleted user_notes
  SELECT COUNT(*) INTO v_orphaned_cnt
  FROM public.note_revisions r
  LEFT JOIN public.user_notes u
    ON u.id = r.note_id AND u.user_id = r.user_id
  WHERE u.id IS NULL;

  IF v_orphaned_cnt > 0 THEN
    RAISE EXCEPTION 'Migration aborted: % orphaned snapshot(s) in note_revisions have no matching user_notes row.', v_orphaned_cnt;
  END IF;

  -- Check that every note with snapshots has current version > 1
  SELECT COUNT(*) INTO v_invalid_note_version_cnt
  FROM (
    SELECT DISTINCT r.user_id, r.note_id, u.version
    FROM public.note_revisions r
    JOIN public.user_notes u ON u.id = r.note_id AND u.user_id = r.user_id
    WHERE u.version <= 1
  ) t;

  IF v_invalid_note_version_cnt > 0 THEN
    RAISE EXCEPTION 'Migration aborted: % note(s) have snapshots despite current version <= 1.', v_invalid_note_version_cnt;
  END IF;

  -- Check that every note with snapshots has its exact immediately previous version (u.version - 1)
  SELECT COUNT(*) INTO v_missing_prev_cnt
  FROM (
    SELECT r.user_id, r.note_id
    FROM public.note_revisions r
    JOIN public.user_notes u ON u.id = r.note_id AND u.user_id = r.user_id
    GROUP BY r.user_id, r.note_id, u.version
    HAVING COUNT(*) FILTER (WHERE r.version = u.version - 1) = 0
  ) t;

  IF v_missing_prev_cnt > 0 THEN
    RAISE EXCEPTION 'Migration aborted: % note(s) in note_revisions are missing the immediately previous version (current_version - 1).', v_missing_prev_cnt;
  END IF;

  -- Check for ambiguous duplicate rows at (u.version - 1)
  SELECT COUNT(*) INTO v_ambiguous_prev_cnt
  FROM (
    SELECT r.user_id, r.note_id
    FROM public.note_revisions r
    JOIN public.user_notes u ON u.id = r.note_id AND u.user_id = r.user_id
    GROUP BY r.user_id, r.note_id, u.version
    HAVING COUNT(*) FILTER (WHERE r.version = u.version - 1) > 1
  ) t;

  IF v_ambiguous_prev_cnt > 0 THEN
    RAISE EXCEPTION 'Migration aborted: % note(s) have ambiguous duplicate snapshots at (current_version - 1).', v_ambiguous_prev_cnt;
  END IF;

  -- Deterministically retain only the immediately previous version (u.version - 1) per (user_id, note_id)
  DELETE FROM public.note_revisions r
  USING public.user_notes u
  WHERE u.id = r.note_id
    AND u.user_id = r.user_id
    AND r.version <> (u.version - 1);

  -- Verify 1:1 uniqueness invariant
  SELECT COUNT(*), COUNT(DISTINCT (user_id, note_id))
  INTO v_remaining_cnt, v_distinct_notes_cnt
  FROM public.note_revisions;

  IF v_remaining_cnt <> v_distinct_notes_cnt THEN
    RAISE EXCEPTION 'Migration aborted: post-cleanup snapshot count (%) does not match distinct note count (%).',
      v_remaining_cnt, v_distinct_notes_cnt;
  END IF;
END $$;

-- 1.2 Rename table note_revisions -> note_versions
ALTER TABLE public.note_revisions RENAME TO note_versions;

-- 1.3 Replace multi-version constraint with single-previous-version constraint UNIQUE (user_id, note_id)
ALTER TABLE public.note_versions
  DROP CONSTRAINT IF EXISTS unique_user_note_revision;

ALTER TABLE public.note_versions
  ADD CONSTRAINT unique_user_note_version UNIQUE (user_id, note_id);

-- 1.4 Rename indexes
ALTER INDEX IF EXISTS public.idx_note_revisions_lookup RENAME TO idx_note_versions_lookup;
ALTER INDEX IF EXISTS public.idx_note_revisions_user_slug RENAME TO idx_note_versions_user_slug;

-- 1.5 Extend note_versions with full restorable metadata columns
ALTER TABLE public.note_versions
  ADD COLUMN IF NOT EXISTS category TEXT,
  ADD COLUMN IF NOT EXISTS subcategory TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS reading_time INTEGER NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS featured BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS order_index INTEGER,
  ADD COLUMN IF NOT EXISTS related_slugs TEXT[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS code_examples INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS toc JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;

-- 1.6 Update RLS policies on note_versions
DROP POLICY IF EXISTS "Users can view their own note revisions" ON public.note_versions;
DROP POLICY IF EXISTS "Users can create their own note revisions" ON public.note_versions;
DROP POLICY IF EXISTS "Users can update their own note revisions" ON public.note_versions;
DROP POLICY IF EXISTS "Users can delete their own note revisions" ON public.note_versions;

CREATE POLICY "Owner can view own note versions"
  ON public.note_versions FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

CREATE POLICY "Owner can create own note versions"
  ON public.note_versions FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

CREATE POLICY "Owner can update own note versions"
  ON public.note_versions FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id())
  WITH CHECK (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

CREATE POLICY "Owner can delete own note versions"
  ON public.note_versions FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

GRANT ALL ON public.note_versions TO authenticated, service_role;

-- 1.7 Replace save_note_with_revision -> save_note_with_version (atomic lock + single snapshot UPSERT)
DROP FUNCTION IF EXISTS public.save_note_with_revision(
  TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT[], INTEGER, BOOLEAN, INTEGER, TEXT[], TEXT, TEXT, INTEGER, JSONB, TEXT, BOOLEAN, BOOLEAN, JSONB
);

CREATE OR REPLACE FUNCTION public.save_note_with_version(
  p_target_id_or_slug TEXT,
  p_expected_version INTEGER DEFAULT NULL,
  p_title TEXT DEFAULT NULL,
  p_slug TEXT DEFAULT NULL,
  p_category TEXT DEFAULT NULL,
  p_subcategory TEXT DEFAULT NULL,
  p_description TEXT DEFAULT '',
  p_tags TEXT[] DEFAULT '{}',
  p_reading_time INTEGER DEFAULT 5,
  p_featured BOOLEAN DEFAULT FALSE,
  p_order_index INTEGER DEFAULT NULL,
  p_related_slugs TEXT[] DEFAULT '{}',
  p_raw_markdown TEXT DEFAULT '',
  p_plain_text TEXT DEFAULT '',
  p_code_examples INTEGER DEFAULT 0,
  p_toc JSONB DEFAULT '[]'::jsonb,
  p_remarks TEXT DEFAULT NULL,
  p_is_archived BOOLEAN DEFAULT FALSE,
  p_clear_subcategory BOOLEAN DEFAULT FALSE,
  p_content_blocks JSONB DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_user_id UUID;
  v_existing_note RECORD;
  v_target_slug TEXT;
  v_normalized_subcategory TEXT;
  v_next_title TEXT;
  v_next_category TEXT;
  v_next_subcategory TEXT;
  v_next_description TEXT;
  v_next_tags TEXT[];
  v_next_reading_time INTEGER;
  v_next_featured BOOLEAN;
  v_next_order_index INTEGER;
  v_next_related_slugs TEXT[];
  v_next_raw_markdown TEXT;
  v_next_plain_text TEXT;
  v_next_code_examples INTEGER;
  v_next_toc JSONB;
  v_next_content_blocks JSONB;
  v_next_is_archived BOOLEAN;
  v_is_unchanged BOOLEAN;
  v_result JSONB;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Unauthorized: Caller is not the authorized owner.';
  END IF;

  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Authentication session missing.';
  END IF;

  IF p_subcategory IS NOT NULL THEN
    v_normalized_subcategory := NULLIF(REGEXP_REPLACE(TRIM(p_subcategory), '\s+', ' ', 'g'), '');
  ELSE
    v_normalized_subcategory := NULL;
  END IF;

  -- Lock the target note row to serialize concurrent saves
  SELECT * INTO v_existing_note
  FROM public.user_notes
  WHERE user_id = v_user_id
    AND deleted_at IS NULL
    AND (id::text = p_target_id_or_slug OR slug = p_target_id_or_slug)
  LIMIT 1
  FOR UPDATE;

  IF v_existing_note.id IS NULL THEN
    RAISE EXCEPTION 'Note not found: %', p_target_id_or_slug;
  END IF;

  -- Optimistic concurrency check
  IF p_expected_version IS NOT NULL AND v_existing_note.version <> p_expected_version THEN
    RAISE EXCEPTION 'Concurrency conflict: Note version has changed (current: %, expected: %).',
      v_existing_note.version, p_expected_version
      USING ERRCODE = 'P0002';
  END IF;

  v_target_slug := COALESCE(NULLIF(TRIM(p_slug), ''), v_existing_note.slug);

  IF v_target_slug <> v_existing_note.slug THEN
    IF EXISTS (
      SELECT 1 FROM public.user_notes
      WHERE user_id = v_user_id AND slug = v_target_slug AND id <> v_existing_note.id AND deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Slug "%" is already in use by another active note.', v_target_slug;
    END IF;
  END IF;

  v_next_title := COALESCE(NULLIF(TRIM(p_title), ''), v_existing_note.title);
  v_next_category := COALESCE(NULLIF(TRIM(p_category), ''), v_existing_note.category);
  v_next_subcategory := CASE
    WHEN p_clear_subcategory OR (p_subcategory IS NOT NULL AND v_normalized_subcategory IS NULL) THEN NULL
    WHEN p_subcategory IS NOT NULL THEN v_normalized_subcategory
    ELSE v_existing_note.subcategory
  END;
  v_next_description := COALESCE(p_description, v_existing_note.description);
  v_next_tags := COALESCE(p_tags, v_existing_note.tags);
  v_next_reading_time := COALESCE(p_reading_time, v_existing_note.reading_time);
  v_next_featured := COALESCE(p_featured, v_existing_note.featured);
  v_next_order_index := COALESCE(p_order_index, v_existing_note.order_index);
  v_next_related_slugs := COALESCE(p_related_slugs, v_existing_note.related_slugs);
  v_next_raw_markdown := COALESCE(p_raw_markdown, v_existing_note.raw_markdown);
  v_next_plain_text := COALESCE(p_plain_text, v_existing_note.plain_text);
  v_next_code_examples := COALESCE(p_code_examples, v_existing_note.code_examples);
  v_next_toc := COALESCE(p_toc, v_existing_note.toc);
  v_next_content_blocks := COALESCE(p_content_blocks, v_existing_note.content_blocks);
  v_next_is_archived := COALESCE(p_is_archived, v_existing_note.is_archived);

  -- Skip unchanged saves & duplicate/stale offline retries
  v_is_unchanged :=
    v_next_title IS NOT DISTINCT FROM v_existing_note.title
    AND v_target_slug IS NOT DISTINCT FROM v_existing_note.slug
    AND v_next_category IS NOT DISTINCT FROM v_existing_note.category
    AND v_next_subcategory IS NOT DISTINCT FROM v_existing_note.subcategory
    AND v_next_description IS NOT DISTINCT FROM v_existing_note.description
    AND v_next_tags IS NOT DISTINCT FROM v_existing_note.tags
    AND v_next_reading_time IS NOT DISTINCT FROM v_existing_note.reading_time
    AND v_next_featured IS NOT DISTINCT FROM v_existing_note.featured
    AND v_next_order_index IS NOT DISTINCT FROM v_existing_note.order_index
    AND v_next_related_slugs IS NOT DISTINCT FROM v_existing_note.related_slugs
    AND v_next_raw_markdown IS NOT DISTINCT FROM v_existing_note.raw_markdown
    AND v_next_plain_text IS NOT DISTINCT FROM v_existing_note.plain_text
    AND v_next_code_examples IS NOT DISTINCT FROM v_existing_note.code_examples
    AND v_next_toc IS NOT DISTINCT FROM v_existing_note.toc
    AND v_next_content_blocks IS NOT DISTINCT FROM v_existing_note.content_blocks
    AND v_next_is_archived IS NOT DISTINCT FROM v_existing_note.is_archived;

  IF v_is_unchanged THEN
    RETURN to_jsonb(v_existing_note);
  END IF;

  -- Atomically replace the single previous version recovery snapshot
  INSERT INTO public.note_versions (
    user_id,
    note_id,
    version,
    title,
    slug,
    category,
    subcategory,
    description,
    tags,
    reading_time,
    featured,
    order_index,
    related_slugs,
    content_blocks,
    plain_text,
    raw_markdown,
    code_examples,
    toc,
    is_archived,
    remarks,
    created_at
  ) VALUES (
    v_user_id,
    v_existing_note.id,
    v_existing_note.version,
    v_existing_note.title,
    v_existing_note.slug,
    v_existing_note.category,
    v_existing_note.subcategory,
    COALESCE(v_existing_note.description, ''),
    COALESCE(v_existing_note.tags, '{}'::text[]),
    COALESCE(v_existing_note.reading_time, 5),
    COALESCE(v_existing_note.featured, FALSE),
    v_existing_note.order_index,
    COALESCE(v_existing_note.related_slugs, '{}'::text[]),
    COALESCE(v_existing_note.content_blocks, '[]'::jsonb),
    COALESCE(v_existing_note.plain_text, ''),
    COALESCE(v_existing_note.raw_markdown, v_existing_note.plain_text, ''),
    COALESCE(v_existing_note.code_examples, 0),
    COALESCE(v_existing_note.toc, '[]'::jsonb),
    COALESCE(v_existing_note.is_archived, FALSE),
    p_remarks,
    now()
  )
  ON CONFLICT (user_id, note_id) DO UPDATE SET
    version = EXCLUDED.version,
    title = EXCLUDED.title,
    slug = EXCLUDED.slug,
    category = EXCLUDED.category,
    subcategory = EXCLUDED.subcategory,
    description = EXCLUDED.description,
    tags = EXCLUDED.tags,
    reading_time = EXCLUDED.reading_time,
    featured = EXCLUDED.featured,
    order_index = EXCLUDED.order_index,
    related_slugs = EXCLUDED.related_slugs,
    content_blocks = EXCLUDED.content_blocks,
    plain_text = EXCLUDED.plain_text,
    raw_markdown = EXCLUDED.raw_markdown,
    code_examples = EXCLUDED.code_examples,
    toc = EXCLUDED.toc,
    is_archived = EXCLUDED.is_archived,
    remarks = EXCLUDED.remarks,
    created_at = EXCLUDED.created_at;

  UPDATE public.user_notes
  SET
    title = v_next_title,
    slug = v_target_slug,
    category = v_next_category,
    subcategory = v_next_subcategory,
    description = v_next_description,
    tags = v_next_tags,
    reading_time = v_next_reading_time,
    featured = v_next_featured,
    order_index = v_next_order_index,
    related_slugs = v_next_related_slugs,
    raw_markdown = v_next_raw_markdown,
    plain_text = v_next_plain_text,
    code_examples = v_next_code_examples,
    toc = v_next_toc,
    content_blocks = v_next_content_blocks,
    is_archived = v_next_is_archived,
    version = v_existing_note.version + 1,
    client_updated_at = now(),
    updated_at = now()
  WHERE id = v_existing_note.id
  RETURNING to_jsonb(public.user_notes.*) INTO v_result;

  RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE ALL ON FUNCTION public.save_note_with_version FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_note_with_version TO authenticated, service_role;

-- 1.8 Replace get_note_revision_history -> get_note_version_history
DROP FUNCTION IF EXISTS public.get_note_revision_history(TEXT);

CREATE OR REPLACE FUNCTION public.get_note_version_history(
  p_note_id_or_slug TEXT
)
RETURNS TABLE (
  id UUID,
  note_id UUID,
  slug TEXT,
  version INTEGER,
  title TEXT,
  category TEXT,
  subcategory TEXT,
  description TEXT,
  tags TEXT[],
  reading_time INTEGER,
  featured BOOLEAN,
  order_index INTEGER,
  related_slugs TEXT[],
  content_blocks JSONB,
  plain_text TEXT,
  raw_markdown TEXT,
  code_examples INTEGER,
  toc JSONB,
  is_archived BOOLEAN,
  remarks TEXT,
  created_at TIMESTAMPTZ
) AS $$
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Unauthorized: Caller is not the authorized owner.';
  END IF;

  RETURN QUERY
  SELECT
    v.id,
    v.note_id,
    v.slug,
    v.version,
    v.title,
    v.category,
    v.subcategory,
    v.description,
    v.tags,
    v.reading_time,
    v.featured,
    v.order_index,
    v.related_slugs,
    v.content_blocks,
    v.plain_text,
    v.raw_markdown,
    v.code_examples,
    v.toc,
    v.is_archived,
    v.remarks,
    v.created_at
  FROM public.note_versions v
  WHERE v.user_id = auth.uid()
    AND (v.note_id::text = p_note_id_or_slug OR v.slug = p_note_id_or_slug)
  ORDER BY v.version DESC;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE ALL ON FUNCTION public.get_note_version_history(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_note_version_history(TEXT) TO authenticated, service_role;

-- 1.9 Atomic, reversible previous-version restoration RPC
CREATE OR REPLACE FUNCTION public.restore_previous_note_version(
  p_target_id_or_slug TEXT,
  p_expected_version INTEGER DEFAULT NULL
)
RETURNS JSONB AS $$
DECLARE
  v_user_id UUID;
  v_existing_note RECORD;
  v_prev_version RECORD;
  v_target_slug TEXT;
  v_result JSONB;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Unauthorized: Caller is not the authorized owner.';
  END IF;

  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Authentication session missing.';
  END IF;

  SELECT * INTO v_existing_note
  FROM public.user_notes
  WHERE user_id = v_user_id
    AND deleted_at IS NULL
    AND (id::text = p_target_id_or_slug OR slug = p_target_id_or_slug)
  LIMIT 1
  FOR UPDATE;

  IF v_existing_note.id IS NULL THEN
    RAISE EXCEPTION 'Note not found: %', p_target_id_or_slug USING ERRCODE = 'P0002';
  END IF;

  IF p_expected_version IS NOT NULL AND v_existing_note.version <> p_expected_version THEN
    RAISE EXCEPTION 'Concurrency conflict: Note version has changed (current: %, expected: %).',
      v_existing_note.version, p_expected_version
      USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_prev_version
  FROM public.note_versions
  WHERE user_id = v_user_id
    AND note_id = v_existing_note.id
  LIMIT 1
  FOR UPDATE;

  IF v_prev_version.id IS NULL THEN
    RAISE EXCEPTION 'No previous version snapshot available to restore.' USING ERRCODE = 'P0002';
  END IF;

  v_target_slug := COALESCE(NULLIF(TRIM(v_prev_version.slug), ''), v_existing_note.slug);

  IF v_target_slug <> v_existing_note.slug THEN
    IF EXISTS (
      SELECT 1 FROM public.user_notes
      WHERE user_id = v_user_id AND slug = v_target_slug AND id <> v_existing_note.id AND deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Slug "%" from previous version is already in use by another active note.', v_target_slug;
    END IF;
  END IF;

  -- Swap: store displaced current note in note_versions (reversible restoration)
  UPDATE public.note_versions
  SET
    version = v_existing_note.version,
    title = v_existing_note.title,
    slug = v_existing_note.slug,
    category = v_existing_note.category,
    subcategory = v_existing_note.subcategory,
    description = COALESCE(v_existing_note.description, ''),
    tags = COALESCE(v_existing_note.tags, '{}'::text[]),
    reading_time = COALESCE(v_existing_note.reading_time, 5),
    featured = COALESCE(v_existing_note.featured, FALSE),
    order_index = v_existing_note.order_index,
    related_slugs = COALESCE(v_existing_note.related_slugs, '{}'::text[]),
    content_blocks = COALESCE(v_existing_note.content_blocks, '[]'::jsonb),
    plain_text = COALESCE(v_existing_note.plain_text, ''),
    raw_markdown = COALESCE(v_existing_note.raw_markdown, v_existing_note.plain_text, ''),
    code_examples = COALESCE(v_existing_note.code_examples, 0),
    toc = COALESCE(v_existing_note.toc, '[]'::jsonb),
    is_archived = COALESCE(v_existing_note.is_archived, FALSE),
    remarks = 'Before restoring version ' || v_prev_version.version::text,
    created_at = now()
  WHERE id = v_prev_version.id;

  -- Apply restored snapshot to user_notes with monotonically incremented version
  UPDATE public.user_notes
  SET
    title = COALESCE(NULLIF(TRIM(v_prev_version.title), ''), v_existing_note.title),
    slug = v_target_slug,
    category = COALESCE(NULLIF(TRIM(v_prev_version.category), ''), v_existing_note.category),
    subcategory = CASE
      WHEN v_prev_version.category IS NOT NULL THEN v_prev_version.subcategory
      ELSE v_existing_note.subcategory
    END,
    description = COALESCE(v_prev_version.description, v_existing_note.description),
    tags = CASE
      WHEN v_prev_version.category IS NOT NULL THEN COALESCE(v_prev_version.tags, '{}'::text[])
      ELSE v_existing_note.tags
    END,
    reading_time = COALESCE(v_prev_version.reading_time, v_existing_note.reading_time),
    featured = CASE
      WHEN v_prev_version.category IS NOT NULL THEN COALESCE(v_prev_version.featured, FALSE)
      ELSE v_existing_note.featured
    END,
    order_index = CASE
      WHEN v_prev_version.category IS NOT NULL THEN v_prev_version.order_index
      ELSE v_existing_note.order_index
    END,
    related_slugs = CASE
      WHEN v_prev_version.category IS NOT NULL THEN COALESCE(v_prev_version.related_slugs, '{}'::text[])
      ELSE v_existing_note.related_slugs
    END,
    content_blocks = COALESCE(v_prev_version.content_blocks, v_existing_note.content_blocks),
    plain_text = COALESCE(v_prev_version.plain_text, v_existing_note.plain_text),
    raw_markdown = COALESCE(v_prev_version.raw_markdown, v_existing_note.raw_markdown),
    code_examples = CASE
      WHEN v_prev_version.category IS NOT NULL THEN COALESCE(v_prev_version.code_examples, 0)
      ELSE v_existing_note.code_examples
    END,
    toc = CASE
      WHEN v_prev_version.category IS NOT NULL THEN COALESCE(v_prev_version.toc, '[]'::jsonb)
      ELSE v_existing_note.toc
    END,
    is_archived = COALESCE(v_prev_version.is_archived, v_existing_note.is_archived),
    version = v_existing_note.version + 1,
    client_updated_at = now(),
    updated_at = now()
  WHERE id = v_existing_note.id
  RETURNING to_jsonb(public.user_notes.*) INTO v_result;

  RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE ALL ON FUNCTION public.restore_previous_note_version(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_previous_note_version(TEXT, INTEGER) TO authenticated, service_role;


-- ==============================================================================
-- PART 3: Rename `user_study_reviews` -> `user_note_revisions`
-- ==============================================================================

ALTER TABLE public.user_study_reviews RENAME TO user_note_revisions;

ALTER INDEX IF EXISTS public.idx_user_study_reviews_user_slug RENAME TO idx_user_note_revisions_user_slug;
ALTER INDEX IF EXISTS public.idx_user_study_reviews_note_id RENAME TO idx_user_note_revisions_note_id;

DROP TRIGGER IF EXISTS tr_user_study_reviews_updated_at ON public.user_note_revisions;
CREATE TRIGGER tr_user_note_revisions_updated_at
  BEFORE UPDATE ON public.user_note_revisions
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE OR REPLACE FUNCTION public.enforce_note_revision_learned()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.note_id IS NULL THEN
    RAISE EXCEPTION 'note_id is required for note revisions' USING ERRCODE = 'P0001';
  END IF;

  PERFORM public.acquire_note_lifecycle_lock(NEW.user_id, NEW.note_id);

  IF NOT EXISTS (
    SELECT 1
    FROM public.user_note_learning_states ls
    WHERE ls.user_id = NEW.user_id
      AND ls.note_id = NEW.note_id
  ) THEN
    RAISE EXCEPTION 'note_not_learned' USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_enforce_study_review_learned ON public.user_note_revisions;
DROP TRIGGER IF EXISTS tr_enforce_note_revision_learned ON public.user_note_revisions;
CREATE TRIGGER tr_enforce_note_revision_learned
  BEFORE INSERT OR UPDATE OF user_id, note_id ON public.user_note_revisions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_note_revision_learned();

DROP FUNCTION IF EXISTS public.enforce_study_review_learned();

-- Update RLS policies on user_note_revisions (direct writes remain revoked; mutations go through RPCs)
DROP POLICY IF EXISTS "Users can view their own study reviews" ON public.user_note_revisions;
DROP POLICY IF EXISTS "Users can insert their own study reviews" ON public.user_note_revisions;
DROP POLICY IF EXISTS "Users can update their own study reviews" ON public.user_note_revisions;
DROP POLICY IF EXISTS "Users can delete their own study reviews" ON public.user_note_revisions;

CREATE POLICY "Owner can view own note revisions"
  ON public.user_note_revisions FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND auth.uid() = public.get_owner_user_id());

REVOKE INSERT, UPDATE, DELETE ON public.user_note_revisions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_note_revisions TO authenticated, service_role;

-- Update cascade delete trigger function to reference note_versions & user_note_revisions
CREATE OR REPLACE FUNCTION public.handle_user_note_cascade_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  DELETE FROM public.note_versions
  WHERE user_id = OLD.user_id AND note_id = OLD.id;

  DELETE FROM public.user_favorites
  WHERE user_id = OLD.user_id AND (note_id = OLD.id OR (note_id IS NULL AND slug = OLD.slug));

  DELETE FROM public.user_bookmarks
  WHERE user_id = OLD.user_id AND (note_id = OLD.id OR (note_id IS NULL AND slug = OLD.slug));

  DELETE FROM public.user_reading_progress
  WHERE user_id = OLD.user_id AND (note_id = OLD.id OR (note_id IS NULL AND slug = OLD.slug));

  DELETE FROM public.user_recent_views
  WHERE user_id = OLD.user_id AND (note_id = OLD.id OR (note_id IS NULL AND slug = OLD.slug));

  DELETE FROM public.user_note_revisions
  WHERE user_id = OLD.user_id AND (note_id = OLD.id OR (note_id IS NULL AND topic_slug = OLD.slug));

  RETURN OLD;
END;
$$;

-- Update revision RPCs to reference user_note_revisions
CREATE OR REPLACE FUNCTION public.record_study_revision(
  p_id TEXT,
  p_note_id UUID,
  p_topic_slug TEXT,
  p_revised_at TIMESTAMPTZ,
  p_activity_date DATE,
  p_remarks TEXT DEFAULT NULL,
  p_note_title TEXT DEFAULT NULL,
  p_content_version INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_note_slug TEXT;
  v_note_title TEXT;
  v_existing public.user_note_revisions%ROWTYPE;
  v_effective_revised_at TIMESTAMPTZ := COALESCE(p_revised_at, now());
BEGIN
  IF v_user_id IS NULL OR NOT public.is_owner() THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;

  IF v_effective_revised_at > now() + interval '5 minutes' THEN
    v_effective_revised_at := now();
  END IF;

  SELECT resolved_slug, resolved_title
  INTO v_note_slug, v_note_title
  FROM public.validate_owner_note_identity(v_user_id, p_note_id);

  IF v_note_slug IS NULL THEN
    RAISE EXCEPTION 'note_not_found' USING ERRCODE = 'P0002';
  END IF;

  PERFORM public.acquire_note_lifecycle_lock(v_user_id, p_note_id);

  SELECT * INTO v_existing
  FROM public.user_note_revisions
  WHERE id = p_id;

  IF FOUND THEN
    IF v_existing.user_id <> v_user_id OR v_existing.note_id <> p_note_id THEN
      RAISE EXCEPTION 'conflicting_revision_id' USING ERRCODE = '23505';
    END IF;
    RETURN to_jsonb(v_existing);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.user_note_learning_states
    WHERE user_id = v_user_id AND note_id = p_note_id
  ) THEN
    RAISE EXCEPTION 'note_not_learned' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.user_note_revisions (
    id, user_id, note_id, topic_slug, revised_at, remarks, content_version_at_revision
  )
  VALUES (
    p_id, v_user_id, p_note_id, v_note_slug, v_effective_revised_at, p_remarks, p_content_version
  )
  RETURNING * INTO v_existing;

  INSERT INTO public.user_learning_activity_events (
    user_id, note_id, slug, note_title, event_type, activity_date, occurred_at, source_event_id
  )
  VALUES (
    v_user_id, p_note_id, v_note_slug, COALESCE(v_note_title, p_note_title),
    'topic_revised', p_activity_date, v_effective_revised_at, p_id
  )
  ON CONFLICT (user_id, event_type, source_event_id) WHERE source_event_id IS NOT NULL
  DO NOTHING;

  RETURN to_jsonb(v_existing);
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_study_revision(p_id TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_note_id UUID;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_owner() THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT note_id INTO v_note_id
  FROM public.user_note_revisions
  WHERE id = p_id AND user_id = v_user_id;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  IF v_note_id IS NOT NULL THEN
    PERFORM public.acquire_note_lifecycle_lock(v_user_id, v_note_id);
  END IF;

  DELETE FROM public.user_note_revisions
  WHERE id = p_id AND user_id = v_user_id;

  DELETE FROM public.user_learning_activity_events
  WHERE user_id = v_user_id
    AND event_type = 'topic_revised'
    AND source_event_id = p_id;

  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_topic_study_reviews(p_topic_slug TEXT)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_deleted_count INTEGER := 0;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_owner() THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.user_learning_activity_events
  WHERE user_id = v_user_id
    AND event_type = 'topic_revised'
    AND source_event_id IN (
      SELECT id FROM public.user_note_revisions
      WHERE user_id = v_user_id AND topic_slug = p_topic_slug
    );

  DELETE FROM public.user_note_revisions
  WHERE user_id = v_user_id AND topic_slug = p_topic_slug;

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
  RETURN v_deleted_count;
END;
$$;


-- ==============================================================================
-- PART 4: `user_recent_views` — Maximum Five Recently Viewed Notes
-- ==============================================================================

-- 4.1 Clean up invalid/duplicate recent views and retain latest 5 unique valid notes per user
DO $$
BEGIN
  -- Backfill any missing note_id from active user_notes
  UPDATE public.user_recent_views rv
  SET note_id = u.id
  FROM public.user_notes u
  WHERE rv.note_id IS NULL
    AND u.user_id = rv.user_id
    AND u.slug = rv.slug
    AND u.deleted_at IS NULL;

  -- Remove entries whose note no longer exists or is soft-deleted
  DELETE FROM public.user_recent_views rv
  WHERE rv.note_id IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM public.user_notes u
       WHERE u.id = rv.note_id
         AND u.user_id = rv.user_id
         AND u.deleted_at IS NULL
     );

  -- Deduplicate by (user_id, note_id), keeping most recent (viewed_at DESC, id DESC)
  DELETE FROM public.user_recent_views rv
  WHERE rv.id NOT IN (
    SELECT DISTINCT ON (user_id, note_id) id
    FROM public.user_recent_views
    ORDER BY user_id, note_id, viewed_at DESC, id DESC
  );

  -- Retain only the 5 most recent views per user
  DELETE FROM public.user_recent_views rv
  WHERE rv.id NOT IN (
    SELECT ranked.id
    FROM (
      SELECT id,
             ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY viewed_at DESC, id DESC) AS rn
      FROM public.user_recent_views
    ) ranked
    WHERE ranked.rn <= 5
  );
END $$;

-- 4.2 Enforce unique (user_id, note_id) on stable note identity
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_recent_views_user_note_id
  ON public.user_recent_views (user_id, note_id)
  WHERE note_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_user_recent_views_user_viewed_at_id
  ON public.user_recent_views (user_id, viewed_at DESC, id DESC);

-- 4.3 Trigger-level safety net so direct INSERT/UPDATE cannot bypass the 5-record limit
CREATE OR REPLACE FUNCTION public.enforce_max_five_recent_views()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('recent_views:' || NEW.user_id::text));

  DELETE FROM public.user_recent_views
  WHERE user_id = NEW.user_id
    AND id NOT IN (
      SELECT id
      FROM public.user_recent_views
      WHERE user_id = NEW.user_id
      ORDER BY viewed_at DESC, id DESC
      LIMIT 5
    );

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS tr_enforce_max_five_recent_views ON public.user_recent_views;
CREATE TRIGGER tr_enforce_max_five_recent_views
  AFTER INSERT OR UPDATE ON public.user_recent_views
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_max_five_recent_views();

-- 4.4 Transactional RPC `record_recent_view` with per-user advisory lock & stale-event protection
CREATE OR REPLACE FUNCTION public.record_recent_view(
  p_slug TEXT,
  p_viewed_at TIMESTAMPTZ DEFAULT now(),
  p_note_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_note_id UUID;
  v_note_slug TEXT;
  v_effective_viewed_at TIMESTAMPTZ := COALESCE(p_viewed_at, now());
  v_existing public.user_recent_views%ROWTYPE;
  v_newer_count INTEGER := 0;
  v_row public.user_recent_views%ROWTYPE;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_owner() THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;

  IF v_effective_viewed_at > now() + interval '5 minutes' THEN
    v_effective_viewed_at := now();
  END IF;

  -- Resolve canonical note identity
  SELECT u.id, u.slug
  INTO v_note_id, v_note_slug
  FROM public.user_notes u
  WHERE u.user_id = v_user_id
    AND u.deleted_at IS NULL
    AND (
      (p_note_id IS NOT NULL AND u.id = p_note_id)
      OR u.slug = p_slug
    )
  ORDER BY CASE WHEN p_note_id IS NOT NULL AND u.id = p_note_id THEN 0 ELSE 1 END
  LIMIT 1;

  IF v_note_id IS NULL THEN
    RAISE EXCEPTION 'note_not_found' USING ERRCODE = 'P0002';
  END IF;

  -- Serialize concurrent recent-view mutations per user across devices
  PERFORM pg_advisory_xact_lock(hashtext('recent_views:' || v_user_id::text));

  SELECT * INTO v_existing
  FROM public.user_recent_views
  WHERE user_id = v_user_id
    AND (note_id = v_note_id OR slug = v_note_slug)
  LIMIT 1;

  IF FOUND THEN
    -- Stale offline protection: never regress viewed_at to an older timestamp
    UPDATE public.user_recent_views
    SET
      note_id = v_note_id,
      slug = v_note_slug,
      viewed_at = GREATEST(viewed_at, v_effective_viewed_at)
    WHERE id = v_existing.id
    RETURNING * INTO v_row;
  ELSE
    -- Stale offline protection: do not evict 5 newer views with an outdated offline event
    SELECT COUNT(*) INTO v_newer_count
    FROM public.user_recent_views
    WHERE user_id = v_user_id
      AND viewed_at > v_effective_viewed_at;

    IF v_newer_count >= 5 THEN
      RETURN jsonb_build_object(
        'skipped_stale', TRUE,
        'note_id', v_note_id,
        'slug', v_note_slug
      );
    END IF;

    INSERT INTO public.user_recent_views (user_id, note_id, slug, viewed_at)
    VALUES (v_user_id, v_note_id, v_note_slug, v_effective_viewed_at)
    RETURNING * INTO v_row;
  END IF;

  -- Atomically prune any entries beyond the latest 5
  DELETE FROM public.user_recent_views
  WHERE user_id = v_user_id
    AND id NOT IN (
      SELECT id
      FROM public.user_recent_views
      WHERE user_id = v_user_id
      ORDER BY viewed_at DESC, id DESC
      LIMIT 5
    );

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.record_recent_view(TEXT, TIMESTAMPTZ, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_recent_view(TEXT, TIMESTAMPTZ, UUID) TO authenticated, service_role;


-- ==============================================================================
-- PART 5: Remove Undo Learning & Retire `user_note_undone_operations`
-- ==============================================================================

-- 5.1 Drop obsolete Undo Learning RPC
DROP FUNCTION IF EXISTS public.unmark_note_as_learned(UUID, TEXT);

-- 5.2 Update mark_note_as_learned to remove user_note_undone_operations replay check
CREATE OR REPLACE FUNCTION public.mark_note_as_learned(
  p_note_id UUID,
  p_slug TEXT,
  p_activity_date DATE,
  p_learned_at TIMESTAMPTZ DEFAULT now(),
  p_operation_id TEXT DEFAULT NULL,
  p_content_version INTEGER DEFAULT NULL,
  p_note_title TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_note_slug TEXT;
  v_note_title TEXT;
  v_effective_learned_at TIMESTAMPTZ := COALESCE(p_learned_at, now());
  v_row public.user_note_learning_states%ROWTYPE;
  v_inserted BOOLEAN := FALSE;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_owner() THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;

  IF NULLIF(trim(COALESCE(p_operation_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'operation_id is required' USING ERRCODE = '22023';
  END IF;

  IF v_effective_learned_at > now() + interval '5 minutes' THEN
    v_effective_learned_at := now();
  END IF;

  SELECT resolved_slug, resolved_title
  INTO v_note_slug, v_note_title
  FROM public.validate_owner_note_identity(v_user_id, p_note_id);

  IF v_note_slug IS NULL THEN
    RAISE EXCEPTION 'note_not_found' USING ERRCODE = 'P0002';
  END IF;

  PERFORM public.acquire_note_lifecycle_lock(v_user_id, p_note_id);

  SELECT * INTO v_row
  FROM public.user_note_learning_states
  WHERE user_id = v_user_id AND note_id = p_note_id;

  IF NOT FOUND THEN
    INSERT INTO public.user_note_learning_states (
      user_id, note_id, slug, learned_at, learning_source, operation_id, content_version_at_learn
    )
    VALUES (
      v_user_id, p_note_id, v_note_slug, v_effective_learned_at, 'manual', p_operation_id, p_content_version
    )
    RETURNING * INTO v_row;
    v_inserted := TRUE;

    INSERT INTO public.user_learning_activity_events (
      user_id, note_id, slug, note_title, event_type, activity_date, occurred_at, source_event_id
    )
    VALUES (
      v_user_id, p_note_id, v_note_slug, COALESCE(v_note_title, p_note_title),
      'topic_learned', p_activity_date, v_effective_learned_at, p_note_id::text
    )
    ON CONFLICT (user_id, event_type, source_event_id) WHERE source_event_id IS NOT NULL
    DO NOTHING;
  ELSE
    UPDATE public.user_note_learning_states
    SET slug = v_note_slug,
        updated_at = now()
    WHERE id = v_row.id
    RETURNING * INTO v_row;
  END IF;

  RETURN jsonb_build_object(
    'note_id', v_row.note_id,
    'slug', v_row.slug,
    'learned_at', v_row.learned_at,
    'learning_source', v_row.learning_source,
    'operation_id', v_row.operation_id,
    'content_version_at_learn', v_row.content_version_at_learn,
    'already_learned', NOT v_inserted
  );
END;
$$;

-- 5.3 History-based deletion of initial Learned entry (preserves lifecycle invariant)
CREATE OR REPLACE FUNCTION public.delete_note_learning_state(
  p_note_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_deleted_count INTEGER := 0;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_owner() THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;

  PERFORM public.acquire_note_lifecycle_lock(v_user_id, p_note_id);

  IF EXISTS (
    SELECT 1 FROM public.user_note_revisions
    WHERE user_id = v_user_id AND note_id = p_note_id
  ) THEN
    RAISE EXCEPTION 'cannot_unlearn_with_revisions' USING ERRCODE = 'P0001';
  END IF;

  DELETE FROM public.user_note_learning_states
  WHERE user_id = v_user_id AND note_id = p_note_id;

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

  IF v_deleted_count > 0 THEN
    DELETE FROM public.user_learning_activity_events
    WHERE user_id = v_user_id
      AND event_type = 'topic_learned'
      AND source_event_id = p_note_id::text;
  END IF;

  RETURN jsonb_build_object(
    'note_id', p_note_id,
    'deleted', v_deleted_count > 0
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_note_learning_state(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_note_learning_state(UUID) TO authenticated;

-- 5.4 Retire user_note_undone_operations without CASCADE (all dependencies removed above)
DROP TABLE IF EXISTS public.user_note_undone_operations;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';

COMMIT;
