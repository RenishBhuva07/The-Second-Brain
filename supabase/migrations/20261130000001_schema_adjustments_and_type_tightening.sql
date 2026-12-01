-- ==============================================================================
-- The Second Brain - Phase 2: Schema Adjustments & Type Tightening Migration
-- ==============================================================================
-- 1. OWNER AUTHORIZED WORKSPACE SESSIONS
--    - Provisions public.owner_authorized_sessions tracking individual PIN/passkey
--      verified sessions with foreign key cascade to auth.sessions
--    - Upgrades public.is_owner() to strictly verify that the caller's individual
--      session_id was explicitly authorized via PIN or biometric passkey,
--      preventing ordinary Magic Link sessions from accessing any private workspace data
--
-- 2. CANONICAL & USER SLUG INTEGRITY & COLLISION PREVENTION
--    - Enforces unique constraint on user_note_overrides (user_id, slug)
--    - Drops duplicate non-unique indexes on overrides and tombstones
--    - Prevents user_notes from colliding with reserved canonical_notes slugs
--
-- 3. USER SETTINGS
--    - Adds missing fields: sidebar_collapsed and sidebar_expanded_categories
--
-- 4. USER STUDY REVIEWS (Spaced Repetition & Study Revisions)
--    - Alters id from UUID to TEXT (DEFAULT gen_random_uuid()::text)
--      to preserve existing revision IDs (both UUID and legacy rev_* strings)
--    - Adds note_id UUID column to preserve explicit note relationships
--    - Adds updated_at TIMESTAMPTZ column with handle_updated_at trigger
--    - Adds necessary index on (user_id, note_id)
--
-- 5. NOTE REVISIONS
--    - Adds slug TEXT and remarks TEXT to preserve revision metadata
--    - Adds index on (user_id, slug, version DESC)
--
-- 6. USER FAVORITES, BOOKMARKS, RECENT VIEWS, READING PROGRESS
--    - Adds note_id UUID to user_recent_views and user_reading_progress
--    - Adds necessary index on (user_id, note_id) for favorites and bookmarks
--    - Omits redundant indexes on low-cardinality user_recent_views / user_reading_progress
--
-- 7. USER NOTE TOMBSTONES
--    - Adds unique constraint on (user_id, slug)
--
-- 8. PRECISE CASCADE BEHAVIOR TRIGGERS
--    - Cascades cleanup when a user note is deleted using exact note_id and owner
--      without accidentally deleting unrelated canonical or user notes sharing a slug
--    - Cascades cleanup when a canonical note is tombstoned/hidden
--
-- 9. STRICT OWNER-ONLY RLS POLICIES & COMPREHENSIVE UPDATE POLICIES
--    - Upgrades all private table RLS policies to use public.is_owner()
--      verifying individual session authorization
--    - Ensures all UPDATE policies have symmetric USING and WITH CHECK conditions
--    - Grants full table-level permissions to authenticated role
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. OWNER AUTHORIZED WORKSPACE SESSIONS TABLE & UPGRADED is_owner()
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.owner_authorized_sessions (
  session_id UUID PRIMARY KEY REFERENCES auth.sessions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  auth_method TEXT NOT NULL CHECK (auth_method IN ('pin', 'passkey')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_owner_authorized_sessions_user 
  ON public.owner_authorized_sessions (user_id);

ALTER TABLE public.owner_authorized_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.owner_authorized_sessions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.owner_authorized_sessions TO service_role, postgres;

-- Upgraded public.is_owner() enforcing individual session authorization
CREATE OR REPLACE FUNCTION public.is_owner()
RETURNS BOOLEAN AS $$
DECLARE
  v_owner_id UUID;
  v_session_id UUID;
  v_cfg RECORD;
BEGIN
  v_owner_id := public.get_owner_user_id();
  IF auth.uid() IS NULL OR auth.uid() <> v_owner_id THEN
    RETURN FALSE;
  END IF;

  -- 1. Check owner security configuration (PIN configured and no active recovery lock)
  SELECT pin_hash, recovery_in_progress 
  INTO v_cfg
  FROM public.owner_security_config
  WHERE user_id = v_owner_id
  LIMIT 1;

  IF v_cfg.pin_hash IS NULL OR v_cfg.recovery_in_progress IS TRUE THEN
    RETURN FALSE;
  END IF;

  -- 2. Distinguish individual PIN/passkey-authorized workspace sessions from ordinary Magic Link sessions
  v_session_id := NULLIF(auth.jwt() ->> 'session_id', '')::UUID;
  IF v_session_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Verify that this individual session_id was explicitly authorized via PIN or passkey
  -- and that it remains active and unexpired in auth.sessions
  IF NOT EXISTS (
    SELECT 1 
    FROM auth.sessions s
    INNER JOIN public.owner_authorized_sessions a ON a.session_id = s.id
    WHERE s.id = v_session_id 
      AND s.user_id = v_owner_id
      AND (s.not_after IS NULL OR s.not_after > now())
  ) THEN
    RETURN FALSE;
  END IF;

  RETURN TRUE;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, auth, pg_temp;

REVOKE EXECUTE ON FUNCTION public.is_owner() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_owner() TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. CANONICAL & USER SLUG INTEGRITY & COLLISION PREVENTION
-- ------------------------------------------------------------------------------
-- Prevent custom notes in user_notes from colliding with canonical note slugs
CREATE OR REPLACE FUNCTION public.check_user_note_slug_collision()
RETURNS TRIGGER AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.canonical_notes WHERE slug = NEW.slug) THEN
    RAISE EXCEPTION 'Slug "%" is reserved by a canonical note. Custom notes must have a unique slug.', NEW.slug;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tr_check_user_note_slug ON public.user_notes;
CREATE TRIGGER tr_check_user_note_slug
  BEFORE INSERT OR UPDATE OF slug ON public.user_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.check_user_note_slug_collision();

-- ------------------------------------------------------------------------------
-- 3. USER SETTINGS
-- ------------------------------------------------------------------------------
ALTER TABLE public.user_settings
  ADD COLUMN IF NOT EXISTS sidebar_collapsed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sidebar_expanded_categories TEXT[] NOT NULL DEFAULT '{}';

-- ------------------------------------------------------------------------------
-- 4. USER NOTE OVERRIDES
-- ------------------------------------------------------------------------------
ALTER TABLE public.user_note_overrides
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false;

-- Drop old non-unique index if present and establish unique constraint
DROP INDEX IF EXISTS public.idx_user_overrides_slug;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'unique_user_override_slug'
  ) THEN
    ALTER TABLE public.user_note_overrides
      ADD CONSTRAINT unique_user_override_slug UNIQUE (user_id, slug);
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 5. USER STUDY REVIEWS (Spaced Repetition & Study Revisions)
-- ------------------------------------------------------------------------------
-- Alter id from UUID to TEXT to preserve both UUID and legacy rev_* string IDs
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
      AND table_name = 'user_study_reviews' 
      AND column_name = 'id' 
      AND data_type = 'uuid'
  ) THEN
    ALTER TABLE public.user_study_reviews 
      ALTER COLUMN id TYPE TEXT USING id::text;
  END IF;
END $$;

ALTER TABLE public.user_study_reviews 
  ALTER COLUMN id SET DEFAULT gen_random_uuid()::text;

ALTER TABLE public.user_study_reviews 
  ADD COLUMN IF NOT EXISTS note_id UUID,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now());

CREATE INDEX IF NOT EXISTS idx_user_study_reviews_note_id 
  ON public.user_study_reviews (user_id, note_id);

DROP TRIGGER IF EXISTS tr_user_study_reviews_updated_at ON public.user_study_reviews;
CREATE TRIGGER tr_user_study_reviews_updated_at
  BEFORE UPDATE ON public.user_study_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 6. NOTE REVISIONS
-- ------------------------------------------------------------------------------
ALTER TABLE public.note_revisions
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS remarks TEXT;

CREATE INDEX IF NOT EXISTS idx_note_revisions_user_slug 
  ON public.note_revisions (user_id, slug, version DESC);

-- ------------------------------------------------------------------------------
-- 7. USER FAVORITES, BOOKMARKS, RECENT VIEWS, READING PROGRESS
-- ------------------------------------------------------------------------------
ALTER TABLE public.user_recent_views
  ADD COLUMN IF NOT EXISTS note_id UUID;

ALTER TABLE public.user_reading_progress
  ADD COLUMN IF NOT EXISTS note_id UUID;

CREATE INDEX IF NOT EXISTS idx_user_favorites_note_id 
  ON public.user_favorites (user_id, note_id);

CREATE INDEX IF NOT EXISTS idx_user_bookmarks_note_id 
  ON public.user_bookmarks (user_id, note_id);

-- ------------------------------------------------------------------------------
-- 8. USER NOTE TOMBSTONES
-- ------------------------------------------------------------------------------
-- Drop old non-unique index and replace with unique constraint
DROP INDEX IF EXISTS public.idx_user_tombstones_slug;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'unique_user_tombstone_slug'
  ) THEN
    ALTER TABLE public.user_note_tombstones
      ADD CONSTRAINT unique_user_tombstone_slug UNIQUE (user_id, slug);
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 9. PRECISE CASCADE BEHAVIOR TRIGGERS
-- ------------------------------------------------------------------------------
-- 9.1 Cascade cleanup when a user note is deleted
-- Uses exact note_id and owner, and protects canonical note records from slug collisions
CREATE OR REPLACE FUNCTION public.handle_user_note_cascade_delete()
RETURNS TRIGGER AS $$
BEGIN
  -- Strict note_id matching for revisions (revisions always have note_id = user note id)
  DELETE FROM public.note_revisions 
  WHERE user_id = OLD.user_id AND note_id = OLD.id;

  -- Exact note_id matching or unassociated slug fallback (excluding canonical note slugs)
  DELETE FROM public.user_favorites 
  WHERE user_id = OLD.user_id 
    AND (note_id = OLD.id OR (note_id IS NULL AND slug = OLD.slug AND NOT EXISTS (SELECT 1 FROM public.canonical_notes WHERE slug = OLD.slug)));

  DELETE FROM public.user_bookmarks 
  WHERE user_id = OLD.user_id 
    AND (note_id = OLD.id OR (note_id IS NULL AND slug = OLD.slug AND NOT EXISTS (SELECT 1 FROM public.canonical_notes WHERE slug = OLD.slug)));

  DELETE FROM public.user_reading_progress 
  WHERE user_id = OLD.user_id 
    AND (note_id = OLD.id OR (note_id IS NULL AND slug = OLD.slug AND NOT EXISTS (SELECT 1 FROM public.canonical_notes WHERE slug = OLD.slug)));

  DELETE FROM public.user_recent_views 
  WHERE user_id = OLD.user_id 
    AND (note_id = OLD.id OR (note_id IS NULL AND slug = OLD.slug AND NOT EXISTS (SELECT 1 FROM public.canonical_notes WHERE slug = OLD.slug)));

  DELETE FROM public.user_study_reviews 
  WHERE user_id = OLD.user_id 
    AND (note_id = OLD.id OR (note_id IS NULL AND topic_slug = OLD.slug AND NOT EXISTS (SELECT 1 FROM public.canonical_notes WHERE slug = OLD.slug)));

  RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS tr_user_notes_cascade_delete ON public.user_notes;
CREATE TRIGGER tr_user_notes_cascade_delete
  AFTER DELETE ON public.user_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_user_note_cascade_delete();

-- 9.2 Cascade cleanup when a built-in note tombstone is created
CREATE OR REPLACE FUNCTION public.handle_tombstone_cascade_cleanup()
RETURNS TRIGGER AS $$
BEGIN
  DELETE FROM public.user_favorites 
  WHERE user_id = NEW.user_id 
    AND (note_id = NEW.note_id OR (note_id IS NULL AND slug = NEW.slug));

  DELETE FROM public.user_bookmarks 
  WHERE user_id = NEW.user_id 
    AND (note_id = NEW.note_id OR (note_id IS NULL AND slug = NEW.slug));

  DELETE FROM public.user_reading_progress 
  WHERE user_id = NEW.user_id 
    AND (note_id = NEW.note_id OR (note_id IS NULL AND slug = NEW.slug));

  DELETE FROM public.user_recent_views 
  WHERE user_id = NEW.user_id 
    AND (note_id = NEW.note_id OR (note_id IS NULL AND slug = NEW.slug));

  DELETE FROM public.user_study_reviews 
  WHERE user_id = NEW.user_id 
    AND (note_id = NEW.note_id OR (note_id IS NULL AND topic_slug = NEW.slug));

  -- Also delete any user note override for this canonical note
  DELETE FROM public.user_note_overrides 
  WHERE user_id = NEW.user_id 
    AND (canonical_note_id = NEW.note_id OR slug = NEW.slug);

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

DROP TRIGGER IF EXISTS tr_user_tombstone_cascade_cleanup ON public.user_note_tombstones;
CREATE TRIGGER tr_user_tombstone_cascade_cleanup
  AFTER INSERT ON public.user_note_tombstones
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_tombstone_cascade_cleanup();

-- ------------------------------------------------------------------------------
-- 10. STRICT OWNER-ONLY RLS POLICIES & COMPREHENSIVE UPDATE POLICIES
-- ------------------------------------------------------------------------------

-- 10.1 Canonical Notes
DROP POLICY IF EXISTS "Canonical notes owner only access" ON public.canonical_notes;
DROP POLICY IF EXISTS "Canonical notes are readable by everyone" ON public.canonical_notes;
CREATE POLICY "Canonical notes owner only access"
  ON public.canonical_notes
  FOR SELECT
  TO authenticated
  USING (public.is_owner());

-- 10.2 User Notes
DROP POLICY IF EXISTS "Users can view their own notes" ON public.user_notes;
CREATE POLICY "Users can view their own notes"
  ON public.user_notes FOR SELECT
  USING (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can create their own notes" ON public.user_notes;
CREATE POLICY "Users can create their own notes"
  ON public.user_notes FOR INSERT
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can update their own notes" ON public.user_notes;
CREATE POLICY "Users can update their own notes"
  ON public.user_notes FOR UPDATE
  USING (auth.uid() = user_id AND public.is_owner())
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can delete their own notes" ON public.user_notes;
CREATE POLICY "Users can delete their own notes"
  ON public.user_notes FOR DELETE
  USING (auth.uid() = user_id AND public.is_owner());

-- 10.3 User Note Overrides
DROP POLICY IF EXISTS "Users can view their own note overrides" ON public.user_note_overrides;
CREATE POLICY "Users can view their own note overrides"
  ON public.user_note_overrides FOR SELECT
  USING (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can create their own note overrides" ON public.user_note_overrides;
CREATE POLICY "Users can create their own note overrides"
  ON public.user_note_overrides FOR INSERT
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can update their own note overrides" ON public.user_note_overrides;
CREATE POLICY "Users can update their own note overrides"
  ON public.user_note_overrides FOR UPDATE
  USING (auth.uid() = user_id AND public.is_owner())
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can delete their own note overrides" ON public.user_note_overrides;
CREATE POLICY "Users can delete their own note overrides"
  ON public.user_note_overrides FOR DELETE
  USING (auth.uid() = user_id AND public.is_owner());

-- 10.4 User Note Tombstones
DROP POLICY IF EXISTS "Users can view their own tombstones" ON public.user_note_tombstones;
CREATE POLICY "Users can view their own tombstones"
  ON public.user_note_tombstones FOR SELECT
  USING (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can create their own tombstones" ON public.user_note_tombstones;
CREATE POLICY "Users can create their own tombstones"
  ON public.user_note_tombstones FOR INSERT
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can update their own tombstones" ON public.user_note_tombstones;
CREATE POLICY "Users can update their own tombstones"
  ON public.user_note_tombstones FOR UPDATE
  USING (auth.uid() = user_id AND public.is_owner())
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can delete their own tombstones" ON public.user_note_tombstones;
CREATE POLICY "Users can delete their own tombstones"
  ON public.user_note_tombstones FOR DELETE
  USING (auth.uid() = user_id AND public.is_owner());

-- 10.5 Note Revisions
DROP POLICY IF EXISTS "Users can view their own note revisions" ON public.note_revisions;
CREATE POLICY "Users can view their own note revisions"
  ON public.note_revisions FOR SELECT
  USING (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can create their own note revisions" ON public.note_revisions;
CREATE POLICY "Users can create their own note revisions"
  ON public.note_revisions FOR INSERT
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can update their own note revisions" ON public.note_revisions;
CREATE POLICY "Users can update their own note revisions"
  ON public.note_revisions FOR UPDATE
  USING (auth.uid() = user_id AND public.is_owner())
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can delete their own note revisions" ON public.note_revisions;
CREATE POLICY "Users can delete their own note revisions"
  ON public.note_revisions FOR DELETE
  USING (auth.uid() = user_id AND public.is_owner());

-- 10.6 User Favorites
DROP POLICY IF EXISTS "Users can view their own favorites" ON public.user_favorites;
CREATE POLICY "Users can view their own favorites"
  ON public.user_favorites FOR SELECT
  USING (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can insert their own favorites" ON public.user_favorites;
CREATE POLICY "Users can insert their own favorites"
  ON public.user_favorites FOR INSERT
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can update their own favorites" ON public.user_favorites;
CREATE POLICY "Users can update their own favorites"
  ON public.user_favorites FOR UPDATE
  USING (auth.uid() = user_id AND public.is_owner())
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can delete their own favorites" ON public.user_favorites;
CREATE POLICY "Users can delete their own favorites"
  ON public.user_favorites FOR DELETE
  USING (auth.uid() = user_id AND public.is_owner());

-- 10.7 User Bookmarks
DROP POLICY IF EXISTS "Users can view their own bookmarks" ON public.user_bookmarks;
CREATE POLICY "Users can view their own bookmarks"
  ON public.user_bookmarks FOR SELECT
  USING (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can insert their own bookmarks" ON public.user_bookmarks;
CREATE POLICY "Users can insert their own bookmarks"
  ON public.user_bookmarks FOR INSERT
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can update their own bookmarks" ON public.user_bookmarks;
CREATE POLICY "Users can update their own bookmarks"
  ON public.user_bookmarks FOR UPDATE
  USING (auth.uid() = user_id AND public.is_owner())
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can delete their own bookmarks" ON public.user_bookmarks;
CREATE POLICY "Users can delete their own bookmarks"
  ON public.user_bookmarks FOR DELETE
  USING (auth.uid() = user_id AND public.is_owner());

-- 10.8 User Recent Views
DROP POLICY IF EXISTS "Users can view their own recent views" ON public.user_recent_views;
CREATE POLICY "Users can view their own recent views"
  ON public.user_recent_views FOR SELECT
  USING (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can insert their own recent views" ON public.user_recent_views;
CREATE POLICY "Users can insert their own recent views"
  ON public.user_recent_views FOR INSERT
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can update their own recent views" ON public.user_recent_views;
CREATE POLICY "Users can update their own recent views"
  ON public.user_recent_views FOR UPDATE
  USING (auth.uid() = user_id AND public.is_owner())
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can delete their own recent views" ON public.user_recent_views;
CREATE POLICY "Users can delete their own recent views"
  ON public.user_recent_views FOR DELETE
  USING (auth.uid() = user_id AND public.is_owner());

-- 10.9 User Reading Progress
DROP POLICY IF EXISTS "Users can view their own reading progress" ON public.user_reading_progress;
CREATE POLICY "Users can view their own reading progress"
  ON public.user_reading_progress FOR SELECT
  USING (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can insert their own reading progress" ON public.user_reading_progress;
CREATE POLICY "Users can insert their own reading progress"
  ON public.user_reading_progress FOR INSERT
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can update their own reading progress" ON public.user_reading_progress;
CREATE POLICY "Users can update their own reading progress"
  ON public.user_reading_progress FOR UPDATE
  USING (auth.uid() = user_id AND public.is_owner())
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can delete their own reading progress" ON public.user_reading_progress;
CREATE POLICY "Users can delete their own reading progress"
  ON public.user_reading_progress FOR DELETE
  USING (auth.uid() = user_id AND public.is_owner());

-- 10.10 User Study Reviews
DROP POLICY IF EXISTS "Users can view their own study reviews" ON public.user_study_reviews;
CREATE POLICY "Users can view their own study reviews"
  ON public.user_study_reviews FOR SELECT
  USING (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can insert their own study reviews" ON public.user_study_reviews;
CREATE POLICY "Users can insert their own study reviews"
  ON public.user_study_reviews FOR INSERT
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can update their own study reviews" ON public.user_study_reviews;
CREATE POLICY "Users can update their own study reviews"
  ON public.user_study_reviews FOR UPDATE
  USING (auth.uid() = user_id AND public.is_owner())
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can delete their own study reviews" ON public.user_study_reviews;
CREATE POLICY "Users can delete their own study reviews"
  ON public.user_study_reviews FOR DELETE
  USING (auth.uid() = user_id AND public.is_owner());

-- 10.11 User Settings
DROP POLICY IF EXISTS "Users can view their own settings" ON public.user_settings;
CREATE POLICY "Users can view their own settings"
  ON public.user_settings FOR SELECT
  USING (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can insert their own settings" ON public.user_settings;
CREATE POLICY "Users can insert their own settings"
  ON public.user_settings FOR INSERT
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can update their own settings" ON public.user_settings;
CREATE POLICY "Users can update their own settings"
  ON public.user_settings FOR UPDATE
  USING (auth.uid() = user_id AND public.is_owner())
  WITH CHECK (auth.uid() = user_id AND public.is_owner());

DROP POLICY IF EXISTS "Users can delete their own settings" ON public.user_settings;
CREATE POLICY "Users can delete their own settings"
  ON public.user_settings FOR DELETE
  USING (auth.uid() = user_id AND public.is_owner());

-- 10.12 Owner Passkeys
DROP POLICY IF EXISTS "Owner can view their own passkeys" ON public.owner_passkeys;
CREATE POLICY "Owner can view their own passkeys"
  ON public.owner_passkeys
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id AND public.is_owner());

-- ------------------------------------------------------------------------------
-- 11. PERMISSIONS
-- ------------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO postgres, service_role;

GRANT ALL ON public.user_notes TO authenticated;
GRANT ALL ON public.user_note_overrides TO authenticated;
GRANT ALL ON public.user_note_tombstones TO authenticated;
GRANT ALL ON public.note_revisions TO authenticated;
GRANT ALL ON public.user_favorites TO authenticated;
GRANT ALL ON public.user_bookmarks TO authenticated;
GRANT ALL ON public.user_recent_views TO authenticated;
GRANT ALL ON public.user_reading_progress TO authenticated;
GRANT ALL ON public.user_study_reviews TO authenticated;
GRANT ALL ON public.user_settings TO authenticated;
GRANT SELECT ON public.owner_passkeys TO authenticated;
