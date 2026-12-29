-- ==============================================================================
-- The Second Brain - P0 Data Integrity Fix: save_note_with_version Parameter Defaults
-- ==============================================================================
-- Fixes destructive non-NULL parameter defaults in `public.save_note_with_version`:
--   Previously, omitting optional parameters in partial updates (e.g. `{ content }`
--   from Neural Interview question mutations) caused PostgREST to omit those keys
--   and PostgreSQL to bind non-NULL defaults (`''`, `'{}'`, `5`, `FALSE`, `0`,
--   `'[]'::jsonb`), making `COALESCE(p_field, v_existing_note.field)` overwrite
--   existing metadata (`description`, `tags`, `reading_time`, `featured`,
--   `related_slugs`, etc.) with empty/default values.
--
-- Changing those parameter defaults to `NULL` preserves the exact function
-- signature, return type, security/RLS semantics, and single-snapshot
-- `note_versions` retention while ensuring omitted (`NULL`) arguments preserve
-- existing values and explicit empty values (`''`, `'{}'`, `FALSE`, `0`) still
-- apply intentionally.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.save_note_with_version(
  p_target_id_or_slug TEXT,
  p_expected_version INTEGER DEFAULT NULL,
  p_title TEXT DEFAULT NULL,
  p_slug TEXT DEFAULT NULL,
  p_category TEXT DEFAULT NULL,
  p_subcategory TEXT DEFAULT NULL,
  p_description TEXT DEFAULT NULL,
  p_tags TEXT[] DEFAULT NULL,
  p_reading_time INTEGER DEFAULT NULL,
  p_featured BOOLEAN DEFAULT NULL,
  p_order_index INTEGER DEFAULT NULL,
  p_related_slugs TEXT[] DEFAULT NULL,
  p_raw_markdown TEXT DEFAULT NULL,
  p_plain_text TEXT DEFAULT NULL,
  p_code_examples INTEGER DEFAULT NULL,
  p_toc JSONB DEFAULT NULL,
  p_remarks TEXT DEFAULT NULL,
  p_is_archived BOOLEAN DEFAULT NULL,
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

  PERFORM public.record_neural_chronicle_event(
    v_user_id,
    'NOTE_UPDATED',
    'note',
    v_existing_note.id,
    v_next_title,
    v_target_slug
  );

  RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE ALL ON FUNCTION public.save_note_with_version FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_note_with_version TO authenticated, service_role;
