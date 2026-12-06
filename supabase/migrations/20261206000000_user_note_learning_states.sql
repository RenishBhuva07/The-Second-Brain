-- =============================================================================
-- Migration: Unified Reading, Learning & Revision Lifecycle (Hardened)
-- =============================================================================

-- 1. Dedicated learning-state table
CREATE TABLE IF NOT EXISTS public.user_note_learning_states (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note_id UUID NOT NULL,
  slug TEXT NOT NULL,
  learned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  learning_source TEXT NOT NULL DEFAULT 'manual'
    CHECK (learning_source IN ('manual', 'legacy_revision')),
  operation_id TEXT,
  content_version_at_learn INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT unique_user_note_learning_state UNIQUE (user_id, note_id)
);

CREATE INDEX IF NOT EXISTS idx_user_note_learning_states_user_slug
  ON public.user_note_learning_states (user_id, slug);

ALTER TABLE public.user_note_learning_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_note_learning_states FROM PUBLIC, anon;
GRANT SELECT ON public.user_note_learning_states TO authenticated;

DROP POLICY IF EXISTS "Owner can read own learning states" ON public.user_note_learning_states;
CREATE POLICY "Owner can read own learning states"
  ON public.user_note_learning_states
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND public.is_owner());

DROP TRIGGER IF EXISTS tr_user_note_learning_states_updated_at ON public.user_note_learning_states;
CREATE TRIGGER tr_user_note_learning_states_updated_at
  BEFORE UPDATE ON public.user_note_learning_states
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- 1b. Durable undone-operation log (prevents delayed retry of an undone learn from recreating state)
CREATE TABLE IF NOT EXISTS public.user_note_undone_operations (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note_id UUID NOT NULL,
  operation_id TEXT NOT NULL,
  undone_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, operation_id)
);

ALTER TABLE public.user_note_undone_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_note_undone_operations FROM PUBLIC, anon, authenticated;

-- 2. Extend user_learning_activity_events & user_study_reviews
ALTER TABLE public.user_learning_activity_events
  ADD COLUMN IF NOT EXISTS source_event_id TEXT;

ALTER TABLE public.user_learning_activity_events
  DROP CONSTRAINT IF EXISTS user_learning_activity_events_event_type_check;

ALTER TABLE public.user_learning_activity_events
  ADD CONSTRAINT user_learning_activity_events_event_type_check
  CHECK (event_type IN (
    'reading_session',
    'note_completed',
    'topic_learned',
    'topic_revised',
    'note_created',
    'note_refactored'
  ));

CREATE UNIQUE INDEX IF NOT EXISTS idx_learning_activity_source_event
  ON public.user_learning_activity_events (user_id, event_type, source_event_id)
  WHERE source_event_id IS NOT NULL;

ALTER TABLE public.user_study_reviews
  ADD COLUMN IF NOT EXISTS content_version_at_revision INTEGER;

-- Revoke direct writes on user_study_reviews so all mutations go through transactional RPCs
REVOKE INSERT, UPDATE, DELETE ON public.user_study_reviews FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_study_reviews TO authenticated;

-- 3. Shared transaction-level advisory lock for user + note lifecycle operations
CREATE OR REPLACE FUNCTION public.acquire_note_lifecycle_lock(
  p_user_id UUID,
  p_note_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtext(p_user_id::text || ':' || p_note_id::text)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.acquire_note_lifecycle_lock(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- 4. Helper to validate note existence and ownership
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
  SELECT uo.slug, uo.title
  FROM public.user_note_overrides uo
  WHERE uo.user_id = p_user_id AND uo.canonical_note_id = p_note_id
  LIMIT 1;
  IF FOUND THEN RETURN; END IF;

  RETURN QUERY
  SELECT un.slug, un.title
  FROM public.user_notes un
  WHERE un.user_id = p_user_id AND un.id = p_note_id
  LIMIT 1;
  IF FOUND THEN RETURN; END IF;

  RETURN QUERY
  SELECT cn.slug, cn.title
  FROM public.canonical_notes cn
  WHERE cn.id = p_note_id
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_owner_note_identity(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- 5. Unambiguous Historical Backfill (BEFORE enabling restrictive trigger)
DO $$
DECLARE
  v_unresolved_count INTEGER := 0;
BEGIN
  -- Resolve missing note_ids only when ownership-aware match is unambiguous (count = 1)
  WITH candidate_matches AS (
    SELECT
      r.id AS review_id,
      (
        SELECT COUNT(DISTINCT m.id)
        FROM (
          SELECT uo.canonical_note_id AS id FROM public.user_note_overrides uo WHERE uo.user_id = r.user_id AND uo.slug = r.topic_slug
          UNION ALL
          SELECT un.id FROM public.user_notes un WHERE un.user_id = r.user_id AND un.slug = r.topic_slug
          UNION ALL
          SELECT cn.id FROM public.canonical_notes cn WHERE cn.slug = r.topic_slug
        ) m
      ) AS match_count,
      (
        SELECT MIN(m.id::text)::uuid
        FROM (
          SELECT uo.canonical_note_id AS id FROM public.user_note_overrides uo WHERE uo.user_id = r.user_id AND uo.slug = r.topic_slug
          UNION ALL
          SELECT un.id FROM public.user_notes un WHERE un.user_id = r.user_id AND un.slug = r.topic_slug
          UNION ALL
          SELECT cn.id FROM public.canonical_notes cn WHERE cn.slug = r.topic_slug
        ) m
      ) AS resolved_id
    FROM public.user_study_reviews r
    WHERE r.note_id IS NULL
  )
  UPDATE public.user_study_reviews r
  SET note_id = cm.resolved_id
  FROM candidate_matches cm
  WHERE r.id = cm.review_id
    AND cm.match_count = 1
    AND cm.resolved_id IS NOT NULL;

  SELECT COUNT(*) INTO v_unresolved_count
  FROM public.user_study_reviews
  WHERE note_id IS NULL;

  IF v_unresolved_count > 0 THEN
    RAISE NOTICE 'Unresolved legacy user_study_reviews without note_id: %', v_unresolved_count;
  END IF;
END;
$$;

INSERT INTO public.user_note_learning_states (
  user_id, note_id, slug, learned_at, learning_source
)
SELECT
  r.user_id,
  r.note_id,
  MIN(r.topic_slug),
  MIN(r.revised_at),
  'legacy_revision'
FROM public.user_study_reviews r
WHERE r.note_id IS NOT NULL
GROUP BY r.user_id, r.note_id
ON CONFLICT (user_id, note_id) DO NOTHING;

-- 6. Direct mutation protection on user_study_reviews (INSERT and UPDATE)
CREATE OR REPLACE FUNCTION public.enforce_study_review_learned()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.note_id IS NULL THEN
    RAISE EXCEPTION 'note_id is required for study reviews' USING ERRCODE = 'P0001';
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

DROP TRIGGER IF EXISTS tr_enforce_study_review_learned ON public.user_study_reviews;
CREATE TRIGGER tr_enforce_study_review_learned
  BEFORE INSERT OR UPDATE OF user_id, note_id ON public.user_study_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_study_review_learned();

-- 7. RPC: mark_note_as_learned (requires non-empty operation_id, blocks undone retries)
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

  -- Prevent delayed retry of a previously undone operation from recreating learning state
  IF EXISTS (
    SELECT 1 FROM public.user_note_undone_operations
    WHERE user_id = v_user_id AND operation_id = p_operation_id
  ) THEN
    RETURN jsonb_build_object(
      'note_id', p_note_id,
      'slug', v_note_slug,
      'already_undone', TRUE
    );
  END IF;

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

REVOKE ALL ON FUNCTION public.mark_note_as_learned(UUID, TEXT, DATE, TIMESTAMPTZ, TEXT, INTEGER, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_note_as_learned(UUID, TEXT, DATE, TIMESTAMPTZ, TEXT, INTEGER, TEXT) TO authenticated;

-- 8. RPC: unmark_note_as_learned (requires exact expected_operation_id)
CREATE OR REPLACE FUNCTION public.unmark_note_as_learned(
  p_note_id UUID,
  p_expected_operation_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_row public.user_note_learning_states%ROWTYPE;
BEGIN
  IF v_user_id IS NULL OR NOT public.is_owner() THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '42501';
  END IF;

  IF NULLIF(trim(COALESCE(p_expected_operation_id, '')), '') IS NULL THEN
    RAISE EXCEPTION 'expected_operation_id is required' USING ERRCODE = '22023';
  END IF;

  PERFORM public.acquire_note_lifecycle_lock(v_user_id, p_note_id);

  INSERT INTO public.user_note_undone_operations (user_id, note_id, operation_id)
  VALUES (v_user_id, p_note_id, p_expected_operation_id)
  ON CONFLICT (user_id, operation_id) DO NOTHING;

  SELECT * INTO v_row
  FROM public.user_note_learning_states
  WHERE user_id = v_user_id AND note_id = p_note_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('note_id', p_note_id, 'unmarked', FALSE, 'reason', 'not_found');
  END IF;

  IF v_row.operation_id IS DISTINCT FROM p_expected_operation_id THEN
    RETURN jsonb_build_object('note_id', p_note_id, 'unmarked', FALSE, 'reason', 'stale_operation');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_study_reviews
    WHERE user_id = v_user_id AND note_id = p_note_id
  ) THEN
    RAISE EXCEPTION 'cannot_unlearn_with_revisions' USING ERRCODE = 'P0001';
  END IF;

  DELETE FROM public.user_note_learning_states
  WHERE id = v_row.id;

  DELETE FROM public.user_learning_activity_events
  WHERE user_id = v_user_id
    AND event_type = 'topic_learned'
    AND source_event_id = p_note_id::text;

  RETURN jsonb_build_object('note_id', p_note_id, 'unmarked', TRUE);
END;
$$;

REVOKE ALL ON FUNCTION public.unmark_note_as_learned(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unmark_note_as_learned(UUID, TEXT) TO authenticated;

-- 9. RPC: record_study_revision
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
  v_existing public.user_study_reviews%ROWTYPE;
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
  FROM public.user_study_reviews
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

  INSERT INTO public.user_study_reviews (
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

REVOKE ALL ON FUNCTION public.record_study_revision(TEXT, UUID, TEXT, TIMESTAMPTZ, DATE, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_study_revision(TEXT, UUID, TEXT, TIMESTAMPTZ, DATE, TEXT, TEXT, INTEGER) TO authenticated;

-- 10. Transactional Note Created & Note Refactored Activity Triggers
CREATE OR REPLACE FUNCTION public.record_note_persistence_activity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_note_id UUID;
  v_tz TEXT := COALESCE(NULLIF(current_setting('app.time_zone', true), ''), 'UTC');
  v_activity_date DATE := COALESCE(
    NULLIF(current_setting('app.activity_date', true), '')::date,
    (now() AT TIME ZONE v_tz)::date
  );
  v_canonical_blocks JSONB;
BEGIN
  IF NEW.is_archived IS TRUE THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'user_note_overrides' THEN
    v_note_id := NEW.canonical_note_id;
  ELSE
    v_note_id := NEW.id;
  END IF;

  IF TG_OP = 'INSERT' AND TG_TABLE_NAME = 'user_notes' THEN
    INSERT INTO public.user_learning_activity_events (
      user_id, note_id, slug, note_title, event_type, activity_date, occurred_at, source_event_id
    )
    VALUES (
      NEW.user_id, v_note_id, NEW.slug, NEW.title, 'note_created', v_activity_date, now(), v_note_id::text
    )
    ON CONFLICT (user_id, event_type, source_event_id) WHERE source_event_id IS NOT NULL
    DO NOTHING;
  ELSIF TG_OP = 'INSERT' AND TG_TABLE_NAME = 'user_note_overrides' THEN
    SELECT cn.content_blocks INTO v_canonical_blocks
    FROM public.canonical_notes cn
    WHERE cn.id = NEW.canonical_note_id;

    IF v_canonical_blocks IS DISTINCT FROM NEW.content_blocks THEN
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
  ELSIF TG_OP = 'UPDATE' AND (OLD.content_blocks IS DISTINCT FROM NEW.content_blocks) THEN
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

DROP TRIGGER IF EXISTS tr_user_notes_learning_activity ON public.user_notes;
CREATE TRIGGER tr_user_notes_learning_activity
  AFTER INSERT OR UPDATE ON public.user_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.record_note_persistence_activity();

DROP TRIGGER IF EXISTS tr_user_note_overrides_learning_activity ON public.user_note_overrides;
CREATE TRIGGER tr_user_note_overrides_learning_activity
  AFTER INSERT OR UPDATE ON public.user_note_overrides
  FOR EACH ROW
  EXECUTE FUNCTION public.record_note_persistence_activity();

-- 11. RPCs: delete_study_revision & clear_topic_study_reviews (replaces direct DELETE on user_study_reviews)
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
  FROM public.user_study_reviews
  WHERE id = p_id AND user_id = v_user_id;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  IF v_note_id IS NOT NULL THEN
    PERFORM public.acquire_note_lifecycle_lock(v_user_id, v_note_id);
  END IF;

  DELETE FROM public.user_study_reviews
  WHERE id = p_id AND user_id = v_user_id;

  DELETE FROM public.user_learning_activity_events
  WHERE user_id = v_user_id
    AND event_type = 'topic_revised'
    AND source_event_id = p_id;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_study_revision(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_study_revision(TEXT) TO authenticated;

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
      SELECT id FROM public.user_study_reviews
      WHERE user_id = v_user_id AND topic_slug = p_topic_slug
    );

  DELETE FROM public.user_study_reviews
  WHERE user_id = v_user_id AND topic_slug = p_topic_slug;

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;
  RETURN v_deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.clear_topic_study_reviews(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_topic_study_reviews(TEXT) TO authenticated;
