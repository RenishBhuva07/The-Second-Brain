-- ==============================================================================
-- The Second Brain - Additive Learning Activity Events Migration
-- ==============================================================================
-- 1. Provisions public.user_learning_activity_events for prospective tracking
--    of meaningful reading sessions and note completions.
-- 2. Adds reading_tracking_started_at to public.user_settings to persist an
--    explicit tracking start date per user without inferring from earliest event.
-- 3. Enforces owner-only RLS via public.is_owner() and grants only necessary
--    table privileges to authenticated users.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. LEARNING ACTIVITY EVENTS TABLE
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_learning_activity_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note_id UUID NOT NULL,
  slug TEXT NOT NULL,
  note_title TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN ('reading_session', 'note_completed')),
  activity_date DATE NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT unique_user_note_daily_activity UNIQUE (user_id, note_id, activity_date, event_type)
);

CREATE INDEX IF NOT EXISTS idx_user_learning_activity_user_date
  ON public.user_learning_activity_events (user_id, activity_date DESC);

-- ------------------------------------------------------------------------------
-- 2. ROW LEVEL SECURITY & MINIMAL PRIVILEGES
-- ------------------------------------------------------------------------------
ALTER TABLE public.user_learning_activity_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_learning_activity_events FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_learning_activity_events TO authenticated;
GRANT ALL ON public.user_learning_activity_events TO service_role, postgres;

DROP POLICY IF EXISTS "Users can view their own learning activity" ON public.user_learning_activity_events;
CREATE POLICY "Users can view their own learning activity"
  ON public.user_learning_activity_events
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can insert their own learning activity" ON public.user_learning_activity_events;
CREATE POLICY "Users can insert their own learning activity"
  ON public.user_learning_activity_events
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can update their own learning activity" ON public.user_learning_activity_events;
CREATE POLICY "Users can update their own learning activity"
  ON public.user_learning_activity_events
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id AND public.is_owner())
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can delete their own learning activity" ON public.user_learning_activity_events;
CREATE POLICY "Users can delete their own learning activity"
  ON public.user_learning_activity_events
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id AND public.is_owner());

-- ------------------------------------------------------------------------------
-- 3. EXPLICIT READING TRACKING START DATE IN USER SETTINGS
-- ------------------------------------------------------------------------------
ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS reading_tracking_started_at DATE;
