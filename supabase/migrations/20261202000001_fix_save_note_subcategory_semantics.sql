-- ==============================================================================
-- The Second Brain - Atomic Subcategory Update Semantics Migration (Prepared)
-- ==============================================================================
-- Fixes `public.save_note_with_revision` so subcategory updates enforce atomic,
-- unambiguous semantics directly inside PostgreSQL:
--   - p_subcategory IS NULL AND NOT p_clear_subcategory => preserve existing
--   - p_clear_subcategory = TRUE OR trimmed p_subcategory = '' => clear (NULL)
--   - non-empty p_subcategory => normalize whitespace & save
--
-- Backward Compatibility:
--   - Replaces the 18-parameter signature in a transaction with a 19-parameter
--     signature whose trailing `p_clear_subcategory BOOLEAN DEFAULT FALSE`
--     defaults to FALSE, so existing callers remain 100% compatible without
--     creating an ambiguous function overload.
-- ==============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.save_note_with_revision(
  TEXT,
  INTEGER,
  TEXT,
  TEXT,
  TEXT,
  TEXT,
  TEXT,
  TEXT[],
  INTEGER,
  BOOLEAN,
  INTEGER,
  TEXT[],
  TEXT,
  TEXT,
  INTEGER,
  JSONB,
  TEXT,
  BOOLEAN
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
  p_clear_subcategory BOOLEAN DEFAULT FALSE
)
RETURNS JSONB AS $$
DECLARE
  v_user_id UUID;
  v_existing_user_note RECORD;
  v_existing_override RECORD;
  v_canonical RECORD;
  v_target_slug TEXT;
  v_canonical_conflict RECORD;
  v_normalized_subcategory TEXT;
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

  IF p_subcategory IS NOT NULL THEN
    v_normalized_subcategory := NULLIF(REGEXP_REPLACE(TRIM(p_subcategory), '\s+', ' ', 'g'), '');
  ELSE
    v_normalized_subcategory := NULL;
  END IF;

  -- 1. Check if the target is an existing custom note in user_notes
  SELECT * INTO v_existing_user_note
  FROM public.user_notes
  WHERE user_id = v_user_id
    AND (id::text = p_target_id_or_slug OR slug = p_target_id_or_slug)
  LIMIT 1;

  IF v_existing_user_note.id IS NOT NULL THEN
    -- Concurrency conflict check
    IF p_expected_version IS NOT NULL AND v_existing_user_note.version <> p_expected_version THEN
      RAISE EXCEPTION 'Concurrency conflict: Note version has changed (current: %, expected: %).' ,
        v_existing_user_note.version, p_expected_version
        USING ERRCODE = 'P0002';
    END IF;

    v_target_slug := COALESCE(NULLIF(TRIM(p_slug), ''), v_existing_user_note.slug);

    -- Slug uniqueness check if slug changed
    IF v_target_slug <> v_existing_user_note.slug THEN
      SELECT id INTO v_canonical_conflict FROM public.canonical_notes WHERE slug = v_target_slug LIMIT 1;
      IF v_canonical_conflict.id IS NOT NULL THEN
        RAISE EXCEPTION 'Slug "%" is reserved by a canonical note.', v_target_slug;
      END IF;

      IF EXISTS (SELECT 1 FROM public.user_notes WHERE user_id = v_user_id AND slug = v_target_slug AND id <> v_existing_user_note.id) THEN
        RAISE EXCEPTION 'Slug "%" is already in use by another user note.', v_target_slug;
      END IF;
    END IF;

    -- Snapshot current version before updating
    INSERT INTO public.note_revisions (
      user_id,
      note_id,
      version,
      title,
      slug,
      content_blocks,
      plain_text,
      raw_markdown,
      remarks,
      created_at
    ) VALUES (
      v_user_id,
      v_existing_user_note.id,
      v_existing_user_note.version,
      v_existing_user_note.title,
      v_existing_user_note.slug,
      COALESCE(v_existing_user_note.content_blocks, '[]'::jsonb),
      COALESCE(v_existing_user_note.plain_text, ''),
      COALESCE(v_existing_user_note.raw_markdown, v_existing_user_note.plain_text, ''),
      p_remarks,
      now()
    ) ON CONFLICT (user_id, note_id, version) DO NOTHING;

    -- Update user note with incremented version
    UPDATE public.user_notes
    SET
      title = COALESCE(NULLIF(TRIM(p_title), ''), v_existing_user_note.title),
      slug = v_target_slug,
      category = COALESCE(NULLIF(TRIM(p_category), ''), v_existing_user_note.category),
      subcategory = CASE
        WHEN p_clear_subcategory OR (p_subcategory IS NOT NULL AND v_normalized_subcategory IS NULL) THEN NULL
        WHEN p_subcategory IS NOT NULL THEN v_normalized_subcategory
        ELSE v_existing_user_note.subcategory
      END,
      description = COALESCE(p_description, v_existing_user_note.description),
      tags = COALESCE(p_tags, v_existing_user_note.tags),
      reading_time = COALESCE(p_reading_time, v_existing_user_note.reading_time),
      featured = COALESCE(p_featured, v_existing_user_note.featured),
      order_index = p_order_index,
      related_slugs = COALESCE(p_related_slugs, v_existing_user_note.related_slugs),
      raw_markdown = COALESCE(p_raw_markdown, v_existing_user_note.raw_markdown),
      plain_text = COALESCE(p_plain_text, v_existing_user_note.plain_text),
      code_examples = COALESCE(p_code_examples, v_existing_user_note.code_examples),
      toc = COALESCE(p_toc, v_existing_user_note.toc),
      is_archived = COALESCE(p_is_archived, v_existing_user_note.is_archived),
      version = v_existing_user_note.version + 1,
      client_updated_at = now(),
      updated_at = now()
    WHERE id = v_existing_user_note.id
    RETURNING to_jsonb(public.user_notes.*) INTO v_result;

    RETURN v_result || jsonb_build_object('source', 'user');
  END IF;

  -- 2. Check if the target is an existing canonical override in user_note_overrides
  SELECT * INTO v_existing_override
  FROM public.user_note_overrides
  WHERE user_id = v_user_id
    AND (canonical_note_id::text = p_target_id_or_slug OR slug = p_target_id_or_slug)
  LIMIT 1;

  IF v_existing_override.id IS NOT NULL THEN
    -- Concurrency conflict check
    IF p_expected_version IS NOT NULL AND v_existing_override.version <> p_expected_version THEN
      RAISE EXCEPTION 'Concurrency conflict: Override version has changed (current: %, expected: %).' ,
        v_existing_override.version, p_expected_version
        USING ERRCODE = 'P0002';
    END IF;

    v_target_slug := COALESCE(NULLIF(TRIM(p_slug), ''), v_existing_override.slug);

    -- Snapshot current override version before updating
    INSERT INTO public.note_revisions (
      user_id,
      note_id,
      version,
      title,
      slug,
      content_blocks,
      plain_text,
      raw_markdown,
      remarks,
      created_at
    ) VALUES (
      v_user_id,
      v_existing_override.canonical_note_id,
      v_existing_override.version,
      v_existing_override.title,
      v_existing_override.slug,
      COALESCE(v_existing_override.content_blocks, '[]'::jsonb),
      COALESCE(v_existing_override.plain_text, ''),
      COALESCE(v_existing_override.raw_markdown, v_existing_override.plain_text, ''),
      p_remarks,
      now()
    ) ON CONFLICT (user_id, note_id, version) DO NOTHING;

    -- Update existing override with incremented version
    UPDATE public.user_note_overrides
    SET
      title = COALESCE(NULLIF(TRIM(p_title), ''), v_existing_override.title),
      slug = v_target_slug,
      category = COALESCE(NULLIF(TRIM(p_category), ''), v_existing_override.category),
      subcategory = CASE
        WHEN p_clear_subcategory OR (p_subcategory IS NOT NULL AND v_normalized_subcategory IS NULL) THEN NULL
        WHEN p_subcategory IS NOT NULL THEN v_normalized_subcategory
        ELSE v_existing_override.subcategory
      END,
      description = COALESCE(p_description, v_existing_override.description),
      tags = COALESCE(p_tags, v_existing_override.tags),
      reading_time = COALESCE(p_reading_time, v_existing_override.reading_time),
      featured = COALESCE(p_featured, v_existing_override.featured),
      order_index = p_order_index,
      related_slugs = COALESCE(p_related_slugs, v_existing_override.related_slugs),
      raw_markdown = COALESCE(p_raw_markdown, v_existing_override.raw_markdown),
      plain_text = COALESCE(p_plain_text, v_existing_override.plain_text),
      code_examples = COALESCE(p_code_examples, v_existing_override.code_examples),
      toc = COALESCE(p_toc, v_existing_override.toc),
      is_archived = COALESCE(p_is_archived, v_existing_override.is_archived),
      version = v_existing_override.version + 1,
      client_updated_at = now(),
      updated_at = now()
    WHERE id = v_existing_override.id
    RETURNING to_jsonb(public.user_note_overrides.*) INTO v_result;

    RETURN v_result || jsonb_build_object('source', 'user', 'id', v_existing_override.canonical_note_id);
  END IF;

  -- 3. Check if target is a canonical note being modified for the first time (Copy-on-Write)
  SELECT * INTO v_canonical
  FROM public.canonical_notes
  WHERE (id::text = p_target_id_or_slug OR slug = p_target_id_or_slug)
  LIMIT 1;

  IF v_canonical.id IS NOT NULL THEN
    -- Snapshot the baseline canonical note as version 1
    INSERT INTO public.note_revisions (
      user_id,
      note_id,
      version,
      title,
      slug,
      content_blocks,
      plain_text,
      raw_markdown,
      remarks,
      created_at
    ) VALUES (
      v_user_id,
      v_canonical.id,
      1,
      v_canonical.title,
      v_canonical.slug,
      COALESCE(v_canonical.content_blocks, '[]'::jsonb),
      COALESCE(v_canonical.plain_text, ''),
      COALESCE(v_canonical.plain_text, ''),
      'Original canonical baseline',
      now()
    ) ON CONFLICT (user_id, note_id, version) DO NOTHING;

    -- Insert new override with version 2
    INSERT INTO public.user_note_overrides (
      user_id,
      canonical_note_id,
      slug,
      title,
      category,
      subcategory,
      description,
      tags,
      reading_time,
      featured,
      order_index,
      related_slugs,
      raw_markdown,
      plain_text,
      code_examples,
      toc,
      is_archived,
      version,
      client_updated_at
    ) VALUES (
      v_user_id,
      v_canonical.id,
      COALESCE(NULLIF(TRIM(p_slug), ''), v_canonical.slug),
      COALESCE(NULLIF(TRIM(p_title), ''), v_canonical.title),
      COALESCE(NULLIF(TRIM(p_category), ''), v_canonical.category),
      CASE
        WHEN p_clear_subcategory OR (p_subcategory IS NOT NULL AND v_normalized_subcategory IS NULL) THEN NULL
        WHEN p_subcategory IS NOT NULL THEN v_normalized_subcategory
        ELSE v_canonical.subcategory
      END,
      COALESCE(p_description, v_canonical.description),
      COALESCE(p_tags, v_canonical.tags),
      COALESCE(p_reading_time, v_canonical.reading_time),
      COALESCE(p_featured, v_canonical.featured),
      COALESCE(p_order_index, v_canonical.order_index),
      COALESCE(p_related_slugs, v_canonical.related_slugs),
      COALESCE(p_raw_markdown, v_canonical.plain_text),
      COALESCE(p_plain_text, v_canonical.plain_text),
      COALESCE(p_code_examples, v_canonical.code_examples),
      COALESCE(p_toc, v_canonical.toc),
      COALESCE(p_is_archived, FALSE),
      2,
      now()
    )
    RETURNING to_jsonb(public.user_note_overrides.*) INTO v_result;

    RETURN v_result || jsonb_build_object('source', 'user', 'id', v_canonical.id);
  END IF;

  RAISE EXCEPTION 'Note not found: %' , p_target_id_or_slug;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE ALL ON FUNCTION public.save_note_with_revision FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_note_with_revision TO authenticated, service_role;

COMMIT;
