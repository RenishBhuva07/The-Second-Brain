-- ============================================================================
-- Phase A/C: Atomic, Non-Destructive Notes Consolidation & Revision Deduplication
-- ============================================================================
-- Consolidates canonical_notes, user_note_overrides, and user_note_tombstones
-- into public.user_notes without dropping legacy tables (Phase E).
-- ============================================================================

BEGIN;

-- 1. Extend public.user_notes with source and deleted_at
ALTER TABLE public.user_notes
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'custom'
    CHECK (source IN ('builtin', 'custom')),
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_user_notes_user_active_slug
  ON public.user_notes (user_id, slug)
  WHERE deleted_at IS NULL;

-- 2. Update trigger functions BEFORE data consolidation so they work with unified user_notes
CREATE OR REPLACE FUNCTION public.check_user_note_slug_collision()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.deleted_at IS NULL AND EXISTS (
    SELECT 1 FROM public.user_notes
    WHERE user_id = NEW.user_id
      AND slug = NEW.slug
      AND id <> NEW.id
      AND deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Slug "%" is already in use by another active note.', NEW.slug;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_note_persistence_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_note_id UUID;
  v_tz TEXT := COALESCE(NULLIF(current_setting('app.time_zone', true), ''), 'UTC');
  v_activity_date DATE := COALESCE(
    NULLIF(current_setting('app.activity_date', true), '')::date,
    (now() AT TIME ZONE v_tz)::date
  );
BEGIN
  -- Suppress artificial activity events during migration/consolidation
  IF current_setting('app.suppress_learning_activity', true) = 'true' THEN
    RETURN NEW;
  END IF;

  IF NEW.is_archived IS TRUE OR (TG_TABLE_NAME = 'user_notes' AND NEW.deleted_at IS NOT NULL) THEN
    RETURN NEW;
  END IF;

  v_note_id := NEW.id;

  IF TG_OP = 'INSERT' AND TG_TABLE_NAME = 'user_notes' THEN
    INSERT INTO public.user_learning_activity_events (
      user_id, note_id, slug, note_title, event_type, activity_date, occurred_at, source_event_id
    )
    VALUES (
      NEW.user_id, v_note_id, NEW.slug, NEW.title, 'note_created', v_activity_date, now(), v_note_id::text
    )
    ON CONFLICT (user_id, event_type, source_event_id) WHERE source_event_id IS NOT NULL
    DO NOTHING;
  ELSIF TG_OP = 'UPDATE' AND (OLD.content_blocks IS DISTINCT FROM NEW.content_blocks OR OLD.raw_markdown IS DISTINCT FROM NEW.raw_markdown) THEN
    INSERT INTO public.user_learning_activity_events (
      user_id, note_id, slug, note_title, event_type, activity_date, occurred_at, source_event_id
    )
    VALUES (
      NEW.user_id, v_note_id, NEW.slug, NEW.title, 'note_refactored', v_activity_date, now(),
      v_note_id::text || ':' || v_activity_date::text
    )
    ON CONFLICT (user_id, event_type, source_event_id) WHERE source_event_id IS NOT NULL
    DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_user_note_cascade_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  DELETE FROM public.note_revisions
  WHERE user_id = OLD.user_id AND note_id = OLD.id;

  DELETE FROM public.user_favorites
  WHERE user_id = OLD.user_id AND (note_id = OLD.id OR (note_id IS NULL AND slug = OLD.slug));

  DELETE FROM public.user_bookmarks
  WHERE user_id = OLD.user_id AND (note_id = OLD.id OR (note_id IS NULL AND slug = OLD.slug));

  DELETE FROM public.user_reading_progress
  WHERE user_id = OLD.user_id AND (note_id = OLD.id OR (note_id IS NULL AND slug = OLD.slug));

  DELETE FROM public.user_recent_views
  WHERE user_id = OLD.user_id AND (note_id = OLD.id OR (note_id IS NULL AND slug = OLD.slug));

  DELETE FROM public.user_study_reviews
  WHERE user_id = OLD.user_id AND (note_id = OLD.id OR (note_id IS NULL AND topic_slug = OLD.slug));

  RETURN OLD;
END;
$$;

-- Temporarily disable updated_at trigger during consolidation so original timestamps are preserved
ALTER TABLE public.user_notes DISABLE TRIGGER tr_user_notes_updated_at;

-- 3. Transactional Data Consolidation with Strict Integrity & Fidelity Checks
DO $$
DECLARE
  v_owner_id UUID;
  v_owner_count INTEGER;
  v_canonical_cnt INTEGER;
  v_custom_cnt INTEGER;
  v_override_cnt INTEGER;
  v_tombstone_cnt INTEGER;
  v_uuid_collisions INTEGER;
  v_slug_collisions INTEGER;
  v_orphaned_overrides INTEGER;
  v_final_active_cnt INTEGER;
  v_expected_active_cnt INTEGER;
BEGIN
  -- Suppress learning activity trigger for this transaction
  PERFORM set_config('app.suppress_learning_activity', 'true', true);

  -- Resolve single authorized owner
  SELECT count(*), min(user_id::text)::uuid
    INTO v_owner_count, v_owner_id
    FROM public.owner_security_config;

  IF v_owner_count <> 1 OR v_owner_id IS NULL THEN
    RAISE EXCEPTION 'Consolidation aborted: expected exactly 1 owner in owner_security_config, found %', v_owner_count;
  END IF;

  -- Baseline counts
  SELECT count(*) INTO v_canonical_cnt FROM public.canonical_notes;
  SELECT count(*) INTO v_custom_cnt FROM public.user_notes WHERE source = 'custom';
  SELECT count(*) INTO v_override_cnt FROM public.user_note_overrides WHERE user_id = v_owner_id;
  SELECT count(*) INTO v_tombstone_cnt FROM public.user_note_tombstones WHERE user_id = v_owner_id;

  -- Integrity checks
  SELECT count(*) INTO v_uuid_collisions
    FROM public.canonical_notes c
    JOIN public.user_notes u ON c.id = u.id;
  IF v_uuid_collisions > 0 THEN
    RAISE EXCEPTION 'Consolidation aborted: % UUID collision(s) between canonical_notes and user_notes', v_uuid_collisions;
  END IF;

  SELECT count(*) INTO v_slug_collisions
    FROM public.canonical_notes c
    JOIN public.user_notes u ON c.slug = u.slug AND u.user_id = v_owner_id;
  IF v_slug_collisions > 0 THEN
    RAISE EXCEPTION 'Consolidation aborted: % slug collision(s) between canonical_notes and user_notes', v_slug_collisions;
  END IF;

  SELECT count(*) INTO v_orphaned_overrides
    FROM public.user_note_overrides o
    LEFT JOIN public.canonical_notes c ON c.slug = o.slug
   WHERE o.user_id = v_owner_id AND c.id IS NULL;
  IF v_orphaned_overrides > 0 THEN
    RAISE EXCEPTION 'Consolidation aborted: % orphaned override(s) in user_note_overrides', v_orphaned_overrides;
  END IF;

  -- Migrate canonical_notes into user_notes preserving exact UUIDs & timestamps
  INSERT INTO public.user_notes (
    id, user_id, source, slug, title, category, subcategory, description,
    tags, reading_time, featured, order_index, related_slugs,
    content_blocks, plain_text, code_examples, toc, raw_markdown,
    is_archived, version, client_updated_at, created_at, updated_at, deleted_at
  )
  SELECT
    c.id, v_owner_id, 'builtin', c.slug, c.title, c.category, c.subcategory, COALESCE(c.description, ''),
    COALESCE(c.tags, '{}'::text[]), COALESCE(c.reading_time, 0), COALESCE(c.featured, false), c.order_index, COALESCE(c.related_slugs, '{}'::text[]),
    COALESCE(c.content_blocks, '[]'::jsonb), COALESCE(c.plain_text, ''), COALESCE(c.code_examples, 0), COALESCE(c.toc, '[]'::jsonb), NULL,
    false, COALESCE(c.version, 1), COALESCE(c.updated_at, c.created_at, now()), COALESCE(c.created_at, now()), COALESCE(c.updated_at, now()), NULL
  FROM public.canonical_notes c;

  -- Apply latest effective canonical overrides onto migrated builtin notes
  UPDATE public.user_notes u
     SET title = o.title,
         category = o.category,
         subcategory = o.subcategory,
         description = COALESCE(o.description, ''),
         tags = COALESCE(o.tags, '{}'::text[]),
         reading_time = COALESCE(o.reading_time, 0),
         featured = COALESCE(o.featured, false),
         order_index = o.order_index,
         related_slugs = COALESCE(o.related_slugs, '{}'::text[]),
         content_blocks = COALESCE(o.content_blocks, '[]'::jsonb),
         plain_text = COALESCE(o.plain_text, ''),
         code_examples = COALESCE(o.code_examples, 0),
         toc = COALESCE(o.toc, '[]'::jsonb),
         raw_markdown = o.raw_markdown,
         is_archived = COALESCE(o.is_archived, false),
         version = GREATEST(u.version, COALESCE(o.version, 1)),
         client_updated_at = COALESCE(o.client_updated_at, o.updated_at, u.client_updated_at),
         updated_at = COALESCE(o.updated_at, u.updated_at)
    FROM public.user_note_overrides o
   WHERE u.user_id = v_owner_id
     AND u.source = 'builtin'
     AND u.slug = o.slug
     AND o.user_id = v_owner_id;

  -- Apply tombstones as soft-deletes (deleted_at)
  UPDATE public.user_notes u
     SET deleted_at = COALESCE(t.deleted_at, now())
    FROM public.user_note_tombstones t
   WHERE u.user_id = v_owner_id
     AND u.source = 'builtin'
     AND u.slug = t.slug
     AND t.user_id = v_owner_id;

  -- Reconcile active note count
  SELECT count(*) INTO v_final_active_cnt
    FROM public.user_notes
   WHERE user_id = v_owner_id AND deleted_at IS NULL;

  v_expected_active_cnt := v_canonical_cnt + v_custom_cnt - v_tombstone_cnt;
  IF v_final_active_cnt <> v_expected_active_cnt THEN
    RAISE EXCEPTION 'Consolidation reconciliation failed: expected % active notes, got %',
      v_expected_active_cnt, v_final_active_cnt;
  END IF;

  -- Reconcile full field fidelity for overridden notes
  IF EXISTS (
    SELECT 1
      FROM public.user_note_overrides o
      JOIN public.user_notes u ON u.user_id = o.user_id AND u.slug = o.slug
     WHERE o.user_id = v_owner_id
       AND (
         u.title IS DISTINCT FROM o.title
         OR u.category IS DISTINCT FROM o.category
         OR u.subcategory IS DISTINCT FROM o.subcategory
         OR u.description IS DISTINCT FROM COALESCE(o.description, '')
         OR u.tags IS DISTINCT FROM COALESCE(o.tags, '{}'::text[])
         OR u.content_blocks IS DISTINCT FROM COALESCE(o.content_blocks, '[]'::jsonb)
         OR u.raw_markdown IS DISTINCT FROM o.raw_markdown
         OR u.is_archived IS DISTINCT FROM COALESCE(o.is_archived, false)
         OR u.version < COALESCE(o.version, 1)
       )
  ) THEN
    RAISE EXCEPTION 'Consolidation reconciliation failed: override field fidelity mismatch detected';
  END IF;

  -- Reconcile non-overridden canonical notes fidelity
  IF EXISTS (
    SELECT 1
      FROM public.canonical_notes c
      LEFT JOIN public.user_note_overrides o ON o.user_id = v_owner_id AND o.slug = c.slug
      JOIN public.user_notes u ON u.id = c.id AND u.user_id = v_owner_id
     WHERE o.id IS NULL
       AND (
         u.slug IS DISTINCT FROM c.slug
         OR u.title IS DISTINCT FROM c.title
         OR u.category IS DISTINCT FROM c.category
         OR u.subcategory IS DISTINCT FROM c.subcategory
         OR u.content_blocks IS DISTINCT FROM COALESCE(c.content_blocks, '[]'::jsonb)
         OR u.created_at IS DISTINCT FROM COALESCE(c.created_at, u.created_at)
       )
  ) THEN
    RAISE EXCEPTION 'Consolidation reconciliation failed: canonical note field fidelity mismatch detected';
  END IF;
END $$;

ALTER TABLE public.user_notes ENABLE TRIGGER tr_user_notes_updated_at;

-- 4. Update validate_owner_note_identity to query unified user_notes
CREATE OR REPLACE FUNCTION public.validate_owner_note_identity(
  p_user_id UUID,
  p_note_id UUID
)
RETURNS TABLE(resolved_slug TEXT, resolved_title TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT u.slug, u.title
    FROM public.user_notes u
   WHERE u.id = p_note_id
     AND u.user_id = p_user_id
     AND u.deleted_at IS NULL
   LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_owner_note_identity(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- 5. Update save_note_with_revision for unified user_notes + unchanged-save deduplication
DROP FUNCTION IF EXISTS public.save_note_with_revision(
  TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT[], INTEGER, BOOLEAN, INTEGER, TEXT[], TEXT, TEXT, INTEGER, JSONB, TEXT, BOOLEAN, BOOLEAN
);

CREATE OR REPLACE FUNCTION public.save_note_with_revision(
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

  SELECT * INTO v_existing_note
  FROM public.user_notes
  WHERE user_id = v_user_id
    AND deleted_at IS NULL
    AND (id::text = p_target_id_or_slug OR slug = p_target_id_or_slug)
  LIMIT 1;

  IF v_existing_note.id IS NULL THEN
    RAISE EXCEPTION 'Note not found: %', p_target_id_or_slug;
  END IF;

  -- Concurrency conflict check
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
  v_next_order_index := p_order_index;
  v_next_related_slugs := COALESCE(p_related_slugs, v_existing_note.related_slugs);
  v_next_raw_markdown := COALESCE(p_raw_markdown, v_existing_note.raw_markdown);
  v_next_plain_text := COALESCE(p_plain_text, v_existing_note.plain_text);
  v_next_code_examples := COALESCE(p_code_examples, v_existing_note.code_examples);
  v_next_toc := COALESCE(p_toc, v_existing_note.toc);
  v_next_content_blocks := COALESCE(p_content_blocks, v_existing_note.content_blocks);
  v_next_is_archived := COALESCE(p_is_archived, v_existing_note.is_archived);

  -- Deduplicate unchanged saves & offline retries (including structured content_blocks)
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

  -- Snapshot current version before updating
  INSERT INTO public.note_revisions (
    user_id, note_id, version, title, slug, content_blocks, plain_text, raw_markdown, remarks, created_at
  ) VALUES (
    v_user_id,
    v_existing_note.id,
    v_existing_note.version,
    v_existing_note.title,
    v_existing_note.slug,
    COALESCE(v_existing_note.content_blocks, '[]'::jsonb),
    COALESCE(v_existing_note.plain_text, ''),
    COALESCE(v_existing_note.raw_markdown, v_existing_note.plain_text, ''),
    p_remarks,
    now()
  ) ON CONFLICT (user_id, note_id, version) DO NOTHING;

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

REVOKE ALL ON FUNCTION public.save_note_with_revision FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_note_with_revision TO authenticated, service_role;

COMMIT;
