-- ==============================================================================
-- The Second Brain - Neural Goals & Dynamic Categories (user_categories)
-- ==============================================================================
-- 1. Introduces a single unified table public.user_categories for both planned
--    Neural Goals (status = 'planned'), active learning categories ('active'),
--    and archived categories/goals ('archived').
-- 2. Enforces normalized unique (user_id, slug), per-owner unique accent_color,
--    reserved slug protection, lifecycle status validation, priority/timeline
--    validation, hex color validation, and reference_links JSONB validation.
-- 3. Provisions strict owner-only RLS via auth.uid() = user_id AND public.is_owner().
-- 4. Provides lifecycle trigger protection and idempotent, concurrency-safe RPCs:
--    - public.initialize_builtin_categories()
--    - public.activate_neural_goal(p_category_id)
--    - public.archive_user_category(p_category_id)
--    - public.restore_user_category(p_category_id)
--    - public.reorder_user_categories(p_ordered_ids)
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. REFERENCE LINKS JSONB VALIDATOR
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_valid_reference_links(p_links JSONB)
RETURNS BOOLEAN AS $$
DECLARE
  v_item JSONB;
  v_url TEXT;
BEGIN
  IF p_links IS NULL OR jsonb_typeof(p_links) <> 'array' THEN
    RETURN FALSE;
  END IF;

  IF jsonb_array_length(p_links) > 100 THEN
    RETURN FALSE;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_links)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RETURN FALSE;
    END IF;

    IF jsonb_typeof(v_item -> 'id') <> 'string'
       OR NULLIF(TRIM(v_item ->> 'id'), '') IS NULL THEN
      RETURN FALSE;
    END IF;

    IF jsonb_typeof(v_item -> 'title') <> 'string'
       OR NULLIF(TRIM(v_item ->> 'title'), '') IS NULL
       OR char_length(TRIM(v_item ->> 'title')) > 140 THEN
      RETURN FALSE;
    END IF;

    IF jsonb_typeof(v_item -> 'url') <> 'string' THEN
      RETURN FALSE;
    END IF;

    v_url := TRIM(v_item ->> 'url');
    IF char_length(v_url) < 10 OR char_length(v_url) > 2048 THEN
      RETURN FALSE;
    END IF;

    IF v_url !~* '^https?://[^\s/$.?#].[^\s]*$' THEN
      RETURN FALSE;
    END IF;
  END LOOP;

  RETURN TRUE;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

REVOKE EXECUTE ON FUNCTION public.is_valid_reference_links(JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_valid_reference_links(JSONB) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. USER CATEGORIES TABLE
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  slug TEXT NOT NULL CHECK (
    slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'
    AND char_length(slug) BETWEEN 1 AND 80
    AND slug NOT IN (
      'all', 'new', 'edit', 'notes', 'categories', 'neural-goals',
      'bookmarks', 'favorites', 'recent', 'settings', 'unlock', '404', 'api', 'admin'
    )
  ),
  description TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT 'brain-circuit' CHECK (char_length(trim(icon)) > 0),
  accent_color TEXT NOT NULL DEFAULT '#0D9488' CHECK (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'active', 'archived')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('high', 'medium', 'low')),
  learning_timeline TEXT NOT NULL DEFAULT 'next' CHECK (learning_timeline IN ('next', 'later', 'exploring')),
  target_start_at DATE NULL,
  reference_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  activated_at TIMESTAMPTZ NULL,
  archived_at TIMESTAMPTZ NULL,
  order_index INTEGER NOT NULL DEFAULT 0,
  is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
  subcategories TEXT[] NOT NULL DEFAULT '{}'::text[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT unique_user_category_slug UNIQUE (user_id, slug),
  CONSTRAINT valid_user_category_reference_links CHECK (public.is_valid_reference_links(reference_links))
);

CREATE INDEX IF NOT EXISTS idx_user_categories_user_status_order
  ON public.user_categories (user_id, status, order_index, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_categories_unique_user_color
  ON public.user_categories (user_id, upper(accent_color));

DROP TRIGGER IF EXISTS tr_user_categories_updated_at ON public.user_categories;
CREATE TRIGGER tr_user_categories_updated_at
  BEFORE UPDATE ON public.user_categories
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

CREATE OR REPLACE FUNCTION public.guard_user_category_lifecycle()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('app.category_rpc', true) = '1' THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'Cannot change category owner.';
  END IF;

  IF NEW.is_builtin IS DISTINCT FROM OLD.is_builtin THEN
    RAISE EXCEPTION 'Cannot modify built-in category flag.';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.activated_at IS DISTINCT FROM OLD.activated_at
     OR NEW.archived_at IS DISTINCT FROM OLD.archived_at THEN
    RAISE EXCEPTION 'Lifecycle transitions must use the dedicated category lifecycle RPCs.';
  END IF;

  IF OLD.status <> 'planned' AND NEW.slug IS DISTINCT FROM OLD.slug THEN
    RAISE EXCEPTION 'Category slug is locked after activation.';
  END IF;

  IF OLD.is_builtin = TRUE AND (
    NEW.name IS DISTINCT FROM OLD.name
    OR NEW.accent_color IS DISTINCT FROM OLD.accent_color
    OR NEW.icon IS DISTINCT FROM OLD.icon
  ) THEN
    RAISE EXCEPTION 'Built-in category identity fields are immutable.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_guard_user_category_lifecycle ON public.user_categories;
CREATE TRIGGER tr_guard_user_category_lifecycle
  BEFORE UPDATE ON public.user_categories
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_user_category_lifecycle();

-- ------------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY & MINIMAL PRIVILEGES
-- ------------------------------------------------------------------------------
ALTER TABLE public.user_categories ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_categories FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_categories TO authenticated;
GRANT ALL ON public.user_categories TO service_role, postgres;

DROP POLICY IF EXISTS "Users can view their own categories" ON public.user_categories;
CREATE POLICY "Users can view their own categories"
  ON public.user_categories
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can create their own categories" ON public.user_categories;
CREATE POLICY "Users can create their own categories"
  ON public.user_categories
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND public.is_owner()
    AND is_builtin = FALSE
    AND status = 'planned'
    AND activated_at IS NULL
    AND archived_at IS NULL
  );

DROP POLICY IF EXISTS "Users can update their own categories" ON public.user_categories;
CREATE POLICY "Users can update their own categories"
  ON public.user_categories
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id AND public.is_owner())
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can delete their own planned categories" ON public.user_categories;
CREATE POLICY "Users can delete their own planned categories"
  ON public.user_categories
  FOR DELETE
  TO authenticated
  USING (
    auth.uid() = user_id
    AND public.is_owner()
    AND is_builtin = FALSE
    AND status = 'planned'
  );

-- ------------------------------------------------------------------------------
-- 4. IDEMPOTENT BUILT-IN CATEGORY INITIALIZATION RPC
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.initialize_builtin_categories()
RETURNS SETOF public.user_categories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Unauthorized: Caller is not the authorized owner.';
  END IF;

  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Authentication session missing.';
  END IF;

  INSERT INTO public.user_categories (
    user_id,
    name,
    slug,
    description,
    icon,
    accent_color,
    status,
    priority,
    learning_timeline,
    reference_links,
    activated_at,
    order_index,
    is_builtin,
    subcategories
  )
  VALUES
    (
      v_user_id,
      'JavaScript',
      'javascript',
      'The language underneath everything: scope, closures, the event loop and async code.',
      'braces',
      '#E8A43A',
      'active',
      'medium',
      'next',
      '[]'::jsonb,
      NULL,
      0,
      TRUE,
      ARRAY['Fundamentals', 'Functions and Scope', 'Objects and Arrays', 'Asynchronous JavaScript', 'Event Loop']
    ),
    (
      v_user_id,
      'React.js',
      'react',
      'Components, rendering, hooks and the mental model that makes React predictable.',
      'atom',
      '#3BA7D9',
      'active',
      'medium',
      'next',
      '[]'::jsonb,
      NULL,
      1,
      TRUE,
      ARRAY['Fundamentals', 'Rendering', 'Hooks']
    ),
    (
      v_user_id,
      'React Native',
      'react-native',
      'Native mobile apps with React: architecture, the new runtime and list performance.',
      'smartphone',
      '#20A779',
      'active',
      'medium',
      'next',
      '[]'::jsonb,
      NULL,
      2,
      TRUE,
      ARRAY['Architecture', 'Performance']
    ),
    (
      v_user_id,
      'Node.js',
      'nodejs',
      'Server-side JavaScript: the runtime, modules, streams and the event loop in practice.',
      'server',
      '#6DB36B',
      'active',
      'medium',
      'next',
      '[]'::jsonb,
      NULL,
      3,
      TRUE,
      ARRAY['Runtime', 'Modules', 'Streams']
    ),
    (
      v_user_id,
      'Data Structures & Algorithms',
      'dsa',
      'Complexity, arrays, strings, searching and sorting, explained with visuals.',
      'binary',
      '#8067F5',
      'active',
      'medium',
      'next',
      '[]'::jsonb,
      NULL,
      4,
      TRUE,
      ARRAY[
        'Complexity Analysis', 'Mathematics', 'Recursion', 'Arrays and Strings', 'Linked Lists',
        'Stacks and Queues', 'Hashing', 'Trees', 'Heaps and Priority Queues', 'Graphs', 'Tries',
        'Searching Algorithms', 'Sorting Algorithms', 'Backtracking', 'Greedy Algorithms',
        'Dynamic Programming', 'Bit Manipulation', 'Two Pointers', 'Sliding Window',
        'Prefix Sum', 'Divide and Conquer', 'Monotonic Stack', 'Union Find'
      ]
    ),
    (
      v_user_id,
      'System Design',
      'system-design',
      'Designing systems that scale: trade-offs, caching, queues and distributed thinking.',
      'network',
      '#E0708C',
      'active',
      'medium',
      'next',
      '[]'::jsonb,
      NULL,
      5,
      TRUE,
      ARRAY['Fundamentals', 'Scalability']
    ),
    (
      v_user_id,
      'TypeScript',
      'typescript',
      'Types as a thinking tool: narrowing, generics and designing safer APIs.',
      'shield-check',
      '#3B7DDD',
      'active',
      'medium',
      'next',
      '[]'::jsonb,
      NULL,
      6,
      TRUE,
      ARRAY['Fundamentals', 'Advanced Types']
    ),
    (
      v_user_id,
      'Web Development',
      'web-development',
      'How the browser, HTTP and the web platform fit together.',
      'globe',
      '#F08A4B',
      'active',
      'medium',
      'next',
      '[]'::jsonb,
      NULL,
      7,
      TRUE,
      ARRAY['Browser', 'HTTP', 'Rendering']
    )
  ON CONFLICT (user_id, slug) DO NOTHING;

  RETURN QUERY
  SELECT *
  FROM public.user_categories
  WHERE user_id = v_user_id
  ORDER BY order_index ASC, created_at ASC;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.initialize_builtin_categories() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.initialize_builtin_categories() TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. IDEMPOTENT NEURAL GOAL ACTIVATION RPC (planned -> active)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.activate_neural_goal(p_category_id UUID)
RETURNS public.user_categories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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

  -- Idempotent: if already active, return the existing record untouched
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

  RETURN v_updated;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.activate_neural_goal(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activate_neural_goal(UUID) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 6. SAFE ARCHIVE & RESTORE RPCs
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.archive_user_category(p_category_id UUID)
RETURNS public.user_categories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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

  RETURN v_updated;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.archive_user_category(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_user_category(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.restore_user_category(p_category_id UUID)
RETURNS public.user_categories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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

  RETURN v_updated;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.restore_user_category(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_user_category(UUID) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 7. SAFE REORDERING RPC (scoped to provided IDs without altering unrelated rows)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reorder_user_categories(p_ordered_ids UUID[])
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_idx INTEGER := 0;
  v_id UUID;
BEGIN
  IF NOT public.is_owner() THEN
    RAISE EXCEPTION 'Unauthorized: Caller is not the authorized owner.';
  END IF;

  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: Authentication session missing.';
  END IF;

  IF p_ordered_ids IS NULL OR array_length(p_ordered_ids, 1) IS NULL THEN
    RETURN;
  END IF;

  FOREACH v_id IN ARRAY p_ordered_ids
  LOOP
    UPDATE public.user_categories
    SET order_index = v_idx
    WHERE id = v_id AND user_id = v_user_id;
    v_idx := v_idx + 1;
  END LOOP;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reorder_user_categories(UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reorder_user_categories(UUID[]) TO authenticated, service_role;

COMMIT;
