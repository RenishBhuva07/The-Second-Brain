-- ==============================================================================
-- The Second Brain - Neural Chronicle Migration
-- ==============================================================================
-- 1. Provisions public.neural_chronicle_events (append-only, server-recorded).
-- 2. Enforces strict owner-only read-only RLS (no client INSERT/UPDATE/DELETE).
-- 3. Provisions restricted SECURITY DEFINER helpers for device attribution and
--    concurrency-safe bounded retention (latest 100 events per owner).
-- 4. Integrates atomic event recording into triggers and existing RPCs for
--    Notes, Learning, Bookmarks, Favorites, and Neural Goals.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. NEURAL CHRONICLE EVENTS TABLE
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.neural_chronicle_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'NOTE_CREATED',
    'NOTE_UPDATED',
    'NOTE_DELETED',
    'NOTE_RESTORED',
    'NOTE_VERSION_RESTORED',
    'NOTE_READ',
    'NOTE_MARKED_LEARNED',
    'NOTE_MARKED_UNLEARNED',
    'REVISION_COMPLETED',
    'BOOKMARK_ADDED',
    'BOOKMARK_REMOVED',
    'FAVORITE_ADDED',
    'FAVORITE_REMOVED',
    'GOAL_CREATED',
    'GOAL_UPDATED',
    'GOAL_ACTIVATED',
    'GOAL_DEACTIVATED',
    'GOAL_ARCHIVED',
    'GOAL_RESTORED',
    'GOAL_DELETED',
    'SIGNED_IN',
    'SIGNED_OUT',
    'OTHER_SESSIONS_REVOKED',
    'ALL_SESSIONS_REVOKED',
    'DEVICE_REGISTERED',
    'DEVICE_RENAMED'
  )),
  resource_type TEXT NOT NULL CHECK (resource_type IN (
    'note',
    'goal',
    'session',
    'device'
  )),
  resource_id UUID,
  resource_title TEXT NOT NULL,
  resource_slug TEXT,
  device_id UUID,
  device_name_snapshot TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT fk_neural_chronicle_device_owner
    FOREIGN KEY (device_id, user_id)
    REFERENCES public.owner_devices (id, user_id)
    ON DELETE SET NULL (device_id)
);

CREATE INDEX IF NOT EXISTS idx_neural_chronicle_user_occurred
  ON public.neural_chronicle_events (user_id, occurred_at DESC, id DESC);

-- ------------------------------------------------------------------------------
-- 2. ROW LEVEL SECURITY & MINIMAL PRIVILEGES (READ-ONLY FOR AUTHENTICATED)
-- ------------------------------------------------------------------------------
ALTER TABLE public.neural_chronicle_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.neural_chronicle_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.neural_chronicle_events TO authenticated;
GRANT ALL ON public.neural_chronicle_events TO service_role, postgres;

DROP POLICY IF EXISTS "Owner can view own neural chronicle events" ON public.neural_chronicle_events;
CREATE POLICY "Owner can view own neural chronicle events"
  ON public.neural_chronicle_events
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND public.is_owner());

-- ------------------------------------------------------------------------------
-- 3. SERVER-SIDE DEVICE ATTRIBUTION & RECORDING HELPERS
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolve_chronicle_device_attribution(
  p_user_id UUID,
  p_session_id UUID DEFAULT NULL
)
RETURNS TABLE (
  resolved_device_id UUID,
  resolved_device_name TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_session_id UUID;
  v_device_id UUID;
  v_device_name TEXT;
  v_browser TEXT;
  v_os TEXT;
BEGIN
  v_session_id := COALESCE(p_session_id, NULLIF(auth.jwt() ->> 'session_id', '')::UUID);

  IF v_session_id IS NOT NULL THEN
    SELECT
      s.device_id,
      NULLIF(btrim(d.device_name), ''),
      NULLIF(NULLIF(btrim(s.browser_family), ''), 'Unknown'),
      NULLIF(NULLIF(btrim(s.os_family), ''), 'Unknown')
    INTO v_device_id, v_device_name, v_browser, v_os
    FROM public.owner_authorized_sessions s
    LEFT JOIN public.owner_devices d
      ON d.id = s.device_id
     AND d.user_id = s.user_id
    WHERE s.user_id = p_user_id
      AND s.session_id = v_session_id
    LIMIT 1;
  END IF;

  IF v_device_name IS NOT NULL THEN
    RETURN QUERY SELECT v_device_id, v_device_name;
    RETURN;
  END IF;

  IF v_browser IS NOT NULL AND v_os IS NOT NULL THEN
    RETURN QUERY SELECT v_device_id, v_browser || ' on ' || v_os;
    RETURN;
  END IF;

  IF v_browser IS NOT NULL THEN
    RETURN QUERY SELECT v_device_id, v_browser || ' browser';
    RETURN;
  END IF;

  IF v_os IS NOT NULL THEN
    RETURN QUERY SELECT v_device_id, v_os || ' device';
    RETURN;
  END IF;

  RETURN QUERY SELECT NULL::UUID, 'Unknown device'::TEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_chronicle_device_attribution(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_chronicle_device_attribution(UUID, UUID) TO service_role, postgres;

CREATE OR REPLACE FUNCTION public.record_neural_chronicle_event(
  p_user_id UUID,
  p_event_type TEXT,
  p_resource_type TEXT,
  p_resource_id UUID DEFAULT NULL,
  p_resource_title TEXT DEFAULT '',
  p_resource_slug TEXT DEFAULT NULL,
  p_session_id UUID DEFAULT NULL,
  p_device_id UUID DEFAULT NULL,
  p_device_name_snapshot TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_device_id UUID := p_device_id;
  v_device_name TEXT := NULLIF(btrim(COALESCE(p_device_name_snapshot, '')), '');
  v_clean_title TEXT := COALESCE(NULLIF(btrim(COALESCE(p_resource_title, '')), ''), 'Untitled');
  v_clean_slug TEXT := NULLIF(btrim(COALESCE(p_resource_slug, '')), '');
  v_inserted_id UUID;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'user_id is required for neural chronicle events';
  END IF;

  IF v_device_name IS NULL THEN
    SELECT a.resolved_device_id, a.resolved_device_name
    INTO v_device_id, v_device_name
    FROM public.resolve_chronicle_device_attribution(p_user_id, p_session_id) a;
  ELSIF v_device_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.owner_devices d
      WHERE d.id = v_device_id AND d.user_id = p_user_id
    ) THEN
      v_device_id := NULL;
    END IF;
  END IF;

  IF v_device_name IS NULL THEN
    v_device_name := 'Unknown device';
  END IF;

  -- Serialize bounded retention pruning per owner
  PERFORM pg_advisory_xact_lock(hashtext('neural_chronicle:' || p_user_id::text));

  INSERT INTO public.neural_chronicle_events (
    user_id,
    event_type,
    resource_type,
    resource_id,
    resource_title,
    resource_slug,
    device_id,
    device_name_snapshot,
    occurred_at
  )
  VALUES (
    p_user_id,
    p_event_type,
    p_resource_type,
    p_resource_id,
    v_clean_title,
    v_clean_slug,
    v_device_id,
    v_device_name,
    timezone('utc'::text, now())
  )
  RETURNING id INTO v_inserted_id;

  -- Concurrency-safe bounded retention: keep latest 100 per owner
  DELETE FROM public.neural_chronicle_events
  WHERE user_id = p_user_id
    AND id NOT IN (
      SELECT e.id
      FROM public.neural_chronicle_events e
      WHERE e.user_id = p_user_id
      ORDER BY e.occurred_at DESC, e.id DESC
      LIMIT 100
    );

  RETURN v_inserted_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_neural_chronicle_event(
  UUID, TEXT, TEXT, UUID, TEXT, TEXT, UUID, UUID, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_neural_chronicle_event(
  UUID, TEXT, TEXT, UUID, TEXT, TEXT, UUID, UUID, TEXT
) TO service_role, postgres;

-- ------------------------------------------------------------------------------
-- 4. TRIGGERS FOR NOTES, LEARNING, BOOKMARKS, FAVORITES, AND GOALS
-- ------------------------------------------------------------------------------

-- 4.1 Notes lifecycle trigger (create, soft-delete, restore, hard-delete)
--     Updates & version restores are recorded directly in save_note_with_version
--     and restore_previous_note_version to avoid double-recording.
CREATE OR REPLACE FUNCTION public.handle_user_notes_chronicle()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.source <> 'builtin' AND NEW.deleted_at IS NULL THEN
      PERFORM public.record_neural_chronicle_event(
        NEW.user_id,
        'NOTE_CREATED',
        'note',
        NEW.id,
        NEW.title,
        NEW.slug
      );
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
      PERFORM public.record_neural_chronicle_event(
        NEW.user_id,
        'NOTE_DELETED',
        'note',
        NEW.id,
        NEW.title,
        NEW.slug
      );
    ELSIF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
      PERFORM public.record_neural_chronicle_event(
        NEW.user_id,
        'NOTE_RESTORED',
        'note',
        NEW.id,
        NEW.title,
        NEW.slug
      );
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.deleted_at IS NULL THEN
      PERFORM public.record_neural_chronicle_event(
        OLD.user_id,
        'NOTE_DELETED',
        'note',
        OLD.id,
        OLD.title,
        OLD.slug
      );
    END IF;
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS tr_user_notes_neural_chronicle ON public.user_notes;
CREATE TRIGGER tr_user_notes_neural_chronicle
  AFTER INSERT OR UPDATE OR DELETE ON public.user_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_user_notes_chronicle();

-- 4.2 Meaningful note read completion trigger
CREATE OR REPLACE FUNCTION public.handle_learning_activity_chronicle()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
BEGIN
  IF NEW.event_type = 'note_completed' THEN
    PERFORM public.record_neural_chronicle_event(
      NEW.user_id,
      'NOTE_READ',
      'note',
      NEW.note_id,
      COALESCE(NULLIF(btrim(COALESCE(NEW.note_title, '')), ''), NEW.slug),
      NEW.slug
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_learning_activity_neural_chronicle ON public.user_learning_activity_events;
CREATE TRIGGER tr_learning_activity_neural_chronicle
  AFTER INSERT ON public.user_learning_activity_events
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_learning_activity_chronicle();

-- 4.3 Bookmarks trigger
CREATE OR REPLACE FUNCTION public.handle_user_bookmarks_chronicle()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_note_id UUID;
  v_slug TEXT;
  v_title TEXT;
BEGIN
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;

  v_user_id := CASE WHEN TG_OP = 'INSERT' THEN NEW.user_id ELSE OLD.user_id END;
  v_note_id := CASE WHEN TG_OP = 'INSERT' THEN NEW.note_id ELSE OLD.note_id END;
  v_slug := CASE WHEN TG_OP = 'INSERT' THEN NEW.slug ELSE OLD.slug END;

  SELECT u.id, u.title, u.slug
  INTO v_note_id, v_title, v_slug
  FROM public.user_notes u
  WHERE u.user_id = v_user_id
    AND ((v_note_id IS NOT NULL AND u.id = v_note_id) OR u.slug = v_slug)
  LIMIT 1;

  v_title := COALESCE(v_title, CASE WHEN TG_OP = 'INSERT' THEN NEW.slug ELSE OLD.slug END);
  v_slug := COALESCE(v_slug, CASE WHEN TG_OP = 'INSERT' THEN NEW.slug ELSE OLD.slug END);

  PERFORM public.record_neural_chronicle_event(
    v_user_id,
    CASE WHEN TG_OP = 'INSERT' THEN 'BOOKMARK_ADDED' ELSE 'BOOKMARK_REMOVED' END,
    'note',
    v_note_id,
    v_title,
    v_slug
  );

  RETURN CASE WHEN TG_OP = 'INSERT' THEN NEW ELSE OLD END;
END;
$$;

DROP TRIGGER IF EXISTS tr_user_bookmarks_neural_chronicle ON public.user_bookmarks;
CREATE TRIGGER tr_user_bookmarks_neural_chronicle
  AFTER INSERT OR DELETE ON public.user_bookmarks
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_user_bookmarks_chronicle();

-- 4.4 Favorites trigger
CREATE OR REPLACE FUNCTION public.handle_user_favorites_chronicle()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_note_id UUID;
  v_slug TEXT;
  v_title TEXT;
BEGIN
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;

  v_user_id := CASE WHEN TG_OP = 'INSERT' THEN NEW.user_id ELSE OLD.user_id END;
  v_note_id := CASE WHEN TG_OP = 'INSERT' THEN NEW.note_id ELSE OLD.note_id END;
  v_slug := CASE WHEN TG_OP = 'INSERT' THEN NEW.slug ELSE OLD.slug END;

  SELECT u.id, u.title, u.slug
  INTO v_note_id, v_title, v_slug
  FROM public.user_notes u
  WHERE u.user_id = v_user_id
    AND ((v_note_id IS NOT NULL AND u.id = v_note_id) OR u.slug = v_slug)
  LIMIT 1;

  v_title := COALESCE(v_title, CASE WHEN TG_OP = 'INSERT' THEN NEW.slug ELSE OLD.slug END);
  v_slug := COALESCE(v_slug, CASE WHEN TG_OP = 'INSERT' THEN NEW.slug ELSE OLD.slug END);

  PERFORM public.record_neural_chronicle_event(
    v_user_id,
    CASE WHEN TG_OP = 'INSERT' THEN 'FAVORITE_ADDED' ELSE 'FAVORITE_REMOVED' END,
    'note',
    v_note_id,
    v_title,
    v_slug
  );

  RETURN CASE WHEN TG_OP = 'INSERT' THEN NEW ELSE OLD END;
END;
$$;

DROP TRIGGER IF EXISTS tr_user_favorites_neural_chronicle ON public.user_favorites;
CREATE TRIGGER tr_user_favorites_neural_chronicle
  AFTER INSERT OR DELETE ON public.user_favorites
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_user_favorites_chronicle();

-- 4.5 Neural Goals trigger (create, meaningful update, delete)
--     Lifecycle transitions (activate, deactivate, archive, restore) are
--     recorded directly in their dedicated RPCs.
CREATE OR REPLACE FUNCTION public.handle_user_categories_chronicle()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_meaningful_change BOOLEAN;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.is_builtin IS FALSE THEN
      PERFORM public.record_neural_chronicle_event(
        NEW.user_id,
        'GOAL_CREATED',
        'goal',
        NEW.id,
        NEW.name,
        NEW.slug
      );
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.is_builtin IS TRUE THEN
      RETURN NEW;
    END IF;

    -- Lifecycle RPCs record their own specific events
    IF current_setting('app.category_rpc', true) = '1' THEN
      RETURN NEW;
    END IF;

    v_meaningful_change :=
      NEW.name IS DISTINCT FROM OLD.name
      OR NEW.slug IS DISTINCT FROM OLD.slug
      OR NEW.description IS DISTINCT FROM OLD.description
      OR NEW.icon IS DISTINCT FROM OLD.icon
      OR NEW.accent_color IS DISTINCT FROM OLD.accent_color
      OR NEW.priority IS DISTINCT FROM OLD.priority
      OR NEW.learning_timeline IS DISTINCT FROM OLD.learning_timeline
      OR NEW.target_start_at IS DISTINCT FROM OLD.target_start_at
      OR NEW.reference_links IS DISTINCT FROM OLD.reference_links
      OR NEW.subcategories IS DISTINCT FROM OLD.subcategories;

    IF v_meaningful_change THEN
      PERFORM public.record_neural_chronicle_event(
        NEW.user_id,
        'GOAL_UPDATED',
        'goal',
        NEW.id,
        NEW.name,
        NEW.slug
      );
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.is_builtin IS FALSE THEN
      PERFORM public.record_neural_chronicle_event(
        OLD.user_id,
        'GOAL_DELETED',
        'goal',
        OLD.id,
        OLD.name,
        OLD.slug
      );
    END IF;
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS tr_user_categories_neural_chronicle ON public.user_categories;
CREATE TRIGGER tr_user_categories_neural_chronicle
  AFTER INSERT OR UPDATE OR DELETE ON public.user_categories
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_user_categories_chronicle();

-- ------------------------------------------------------------------------------
-- 5. TRANSACTIONAL RPC INTEGRATIONS (SAME-TRANSACTION RECORDING)
-- ------------------------------------------------------------------------------

-- 5.1 save_note_with_version -> NOTE_UPDATED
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

  INSERT INTO public.note_versions (
    user_id, note_id, version, title, slug, category, subcategory, description,
    tags, reading_time, featured, order_index, related_slugs, content_blocks,
    plain_text, raw_markdown, code_examples, toc, is_archived, remarks, created_at
  ) VALUES (
    v_user_id, v_existing_note.id, v_existing_note.version, v_existing_note.title,
    v_existing_note.slug, v_existing_note.category, v_existing_note.subcategory,
    COALESCE(v_existing_note.description, ''), COALESCE(v_existing_note.tags, '{}'::text[]),
    COALESCE(v_existing_note.reading_time, 5), COALESCE(v_existing_note.featured, FALSE),
    v_existing_note.order_index, COALESCE(v_existing_note.related_slugs, '{}'::text[]),
    COALESCE(v_existing_note.content_blocks, '[]'::jsonb), COALESCE(v_existing_note.plain_text, ''),
    COALESCE(v_existing_note.raw_markdown, v_existing_note.plain_text, ''),
    COALESCE(v_existing_note.code_examples, 0), COALESCE(v_existing_note.toc, '[]'::jsonb),
    COALESCE(v_existing_note.is_archived, FALSE), p_remarks, now()
  )
  ON CONFLICT (user_id, note_id) DO UPDATE SET
    version = EXCLUDED.version, title = EXCLUDED.title, slug = EXCLUDED.slug,
    category = EXCLUDED.category, subcategory = EXCLUDED.subcategory,
    description = EXCLUDED.description, tags = EXCLUDED.tags,
    reading_time = EXCLUDED.reading_time, featured = EXCLUDED.featured,
    order_index = EXCLUDED.order_index, related_slugs = EXCLUDED.related_slugs,
    content_blocks = EXCLUDED.content_blocks, plain_text = EXCLUDED.plain_text,
    raw_markdown = EXCLUDED.raw_markdown, code_examples = EXCLUDED.code_examples,
    toc = EXCLUDED.toc, is_archived = EXCLUDED.is_archived,
    remarks = EXCLUDED.remarks, created_at = EXCLUDED.created_at;

  UPDATE public.user_notes
  SET
    title = v_next_title, slug = v_target_slug, category = v_next_category,
    subcategory = v_next_subcategory, description = v_next_description,
    tags = v_next_tags, reading_time = v_next_reading_time,
    featured = v_next_featured, order_index = v_next_order_index,
    related_slugs = v_next_related_slugs, raw_markdown = v_next_raw_markdown,
    plain_text = v_next_plain_text, code_examples = v_next_code_examples,
    toc = v_next_toc, content_blocks = v_next_content_blocks,
    is_archived = v_next_is_archived,
    version = v_existing_note.version + 1,
    client_updated_at = now(), updated_at = now()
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

-- 5.2 restore_previous_note_version -> NOTE_VERSION_RESTORED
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
  v_restored_title TEXT;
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

  v_restored_title := COALESCE(NULLIF(TRIM(v_prev_version.title), ''), v_existing_note.title);

  UPDATE public.user_notes
  SET
    title = v_restored_title,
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

  PERFORM public.record_neural_chronicle_event(
    v_user_id,
    'NOTE_VERSION_RESTORED',
    'note',
    v_existing_note.id,
    v_restored_title,
    v_target_slug
  );

  RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;

-- 5.3 mark_note_as_learned -> NOTE_MARKED_LEARNED (only when newly learned)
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
SET search_path = public, auth, pg_temp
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

    PERFORM public.record_neural_chronicle_event(
      v_user_id,
      'NOTE_MARKED_LEARNED',
      'note',
      p_note_id,
      COALESCE(v_note_title, p_note_title, v_note_slug),
      v_note_slug
    );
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

-- 5.4 delete_note_learning_state -> NOTE_MARKED_UNLEARNED
CREATE OR REPLACE FUNCTION public.delete_note_learning_state(
  p_note_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_deleted_count INTEGER := 0;
  v_note_slug TEXT;
  v_note_title TEXT;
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

  SELECT resolved_slug, resolved_title
  INTO v_note_slug, v_note_title
  FROM public.validate_owner_note_identity(v_user_id, p_note_id);

  DELETE FROM public.user_note_learning_states
  WHERE user_id = v_user_id AND note_id = p_note_id;

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

  IF v_deleted_count > 0 THEN
    DELETE FROM public.user_learning_activity_events
    WHERE user_id = v_user_id
      AND event_type = 'topic_learned'
      AND source_event_id = p_note_id::text;

    PERFORM public.record_neural_chronicle_event(
      v_user_id,
      'NOTE_MARKED_UNLEARNED',
      'note',
      p_note_id,
      COALESCE(v_note_title, v_note_slug, 'Note'),
      v_note_slug
    );
  END IF;

  RETURN jsonb_build_object(
    'note_id', p_note_id,
    'deleted', v_deleted_count > 0
  );
END;
$$;

-- 5.5 record_study_revision -> REVISION_COMPLETED (only on new revision insert)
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
SET search_path = public, auth, pg_temp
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

  PERFORM public.record_neural_chronicle_event(
    v_user_id,
    'REVISION_COMPLETED',
    'note',
    p_note_id,
    COALESCE(v_note_title, p_note_title, v_note_slug),
    v_note_slug
  );

  RETURN to_jsonb(v_existing);
END;
$$;

-- 5.6 Neural Goal lifecycle RPCs -> GOAL_ACTIVATED, GOAL_DEACTIVATED, GOAL_ARCHIVED, GOAL_RESTORED
CREATE OR REPLACE FUNCTION public.activate_neural_goal(p_category_id UUID)
RETURNS public.user_categories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_existing public.user_categories;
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

  SELECT * INTO v_existing
  FROM public.user_categories
  WHERE id = p_category_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Category not found or not owned by caller.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_existing.status = 'active' THEN
    RETURN v_existing;
  END IF;

  IF v_existing.status = 'archived' THEN
    RAISE EXCEPTION 'Cannot activate an archived goal. Restore it first.';
  END IF;

  SELECT COALESCE(MAX(order_index), -1) + 1
  INTO v_next_order
  FROM public.user_categories
  WHERE user_id = v_user_id AND status = 'active';

  PERFORM set_config('app.category_rpc', '1', true);

  UPDATE public.user_categories
  SET
    status = 'active',
    activated_at = COALESCE(activated_at, timezone('utc'::text, now())),
    archived_at = NULL,
    order_index = v_next_order
  WHERE id = p_category_id AND user_id = v_user_id
  RETURNING * INTO v_updated;

  PERFORM public.record_neural_chronicle_event(
    v_user_id,
    'GOAL_ACTIVATED',
    'goal',
    v_updated.id,
    v_updated.name,
    v_updated.slug
  );

  RETURN v_updated;
END;
$$;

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

  IF v_existing.status = 'planned' THEN
    RETURN v_existing;
  END IF;

  IF v_existing.status = 'archived' THEN
    RAISE EXCEPTION 'Archived goals must be restored before moving to Upcoming.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_notes
    WHERE user_id = v_user_id AND category = v_existing.slug
  ) THEN
    RAISE EXCEPTION 'Cannot move "%" to Upcoming because it still has notes (including archived or recently deleted notes).',
      v_existing.name;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.note_versions
    WHERE user_id = v_user_id AND category = v_existing.slug
  ) THEN
    RAISE EXCEPTION 'Cannot move "%" to Upcoming because note version history exists for this category.',
      v_existing.name;
  END IF;

  SELECT id, sections
  INTO v_roadmap_id, v_roadmap_sections
  FROM public.user_category_roadmaps
  WHERE user_id = v_user_id AND category_id = v_existing.slug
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

  PERFORM public.record_neural_chronicle_event(
    v_user_id,
    'GOAL_DEACTIVATED',
    'goal',
    v_updated.id,
    v_updated.name,
    v_updated.slug
  );

  RETURN v_updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.archive_user_category(p_category_id UUID)
RETURNS public.user_categories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_existing public.user_categories;
  v_updated public.user_categories;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Unauthorized: Caller is not the authorized owner.';
  END IF;

  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Authentication session missing.';
  END IF;

  SELECT * INTO v_existing
  FROM public.user_categories
  WHERE id = p_category_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Category not found or not owned by caller.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_existing.is_builtin THEN
    RAISE EXCEPTION 'Built-in core categories cannot be archived.';
  END IF;

  IF v_existing.status = 'archived' THEN
    RETURN v_existing;
  END IF;

  PERFORM set_config('app.category_rpc', '1', true);

  UPDATE public.user_categories
  SET
    status = 'archived',
    archived_at = timezone('utc'::text, now())
  WHERE id = p_category_id AND user_id = v_user_id
  RETURNING * INTO v_updated;

  PERFORM public.record_neural_chronicle_event(
    v_user_id,
    'GOAL_ARCHIVED',
    'goal',
    v_updated.id,
    v_updated.name,
    v_updated.slug
  );

  RETURN v_updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_user_category(p_category_id UUID)
RETURNS public.user_categories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id UUID;
  v_existing public.user_categories;
  v_target_status TEXT;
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

  SELECT * INTO v_existing
  FROM public.user_categories
  WHERE id = p_category_id AND user_id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Category not found or not owned by caller.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_existing.status <> 'archived' THEN
    RETURN v_existing;
  END IF;

  v_target_status := CASE
    WHEN v_existing.activated_at IS NOT NULL THEN 'active'
    ELSE 'planned'
  END;

  SELECT COALESCE(MAX(order_index), -1) + 1
  INTO v_next_order
  FROM public.user_categories
  WHERE user_id = v_user_id AND status = v_target_status;

  PERFORM set_config('app.category_rpc', '1', true);

  UPDATE public.user_categories
  SET
    status = v_target_status,
    archived_at = NULL,
    order_index = v_next_order
  WHERE id = p_category_id AND user_id = v_user_id
  RETURNING * INTO v_updated;

  PERFORM public.record_neural_chronicle_event(
    v_user_id,
    'GOAL_RESTORED',
    'goal',
    v_updated.id,
    v_updated.name,
    v_updated.slug
  );

  RETURN v_updated;
END;
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
