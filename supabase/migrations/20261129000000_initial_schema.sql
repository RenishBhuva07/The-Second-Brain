-- ==============================================================================
-- The Second Brain - Initial Schema Migration
-- ==============================================================================
-- This migration provisions:
-- 1. canonical_notes (system-provided canonical reference notes)
-- 2. user_notes (user-created custom notes)
-- 3. user_note_overrides (copy-on-write edits to canonical notes per user)
-- 4. user_note_tombstones (per-user soft deletion / hiding of notes)
-- 5. note_revisions (revision history snapshots)
-- 6. user_favorites (per-user favorited notes)
-- 7. user_bookmarks (per-user bookmarked notes)
-- 8. user_recent_views (per-user reading history)
-- 9. user_reading_progress (scroll / completion tracking)
-- 10. user_study_reviews (spaced repetition retention logs)
-- 11. user_settings (per-user appearance and UI layout preferences)
-- ==============================================================================

-- Create extension for UUID generation if not already active
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Helper function: auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = timezone('utc'::text, now());
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ------------------------------------------------------------------------------
-- 1. CANONICAL NOTES
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.canonical_notes (
  id UUID PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  subcategory TEXT,
  description TEXT NOT NULL DEFAULT '',
  tags TEXT[] NOT NULL DEFAULT '{}',
  reading_time INTEGER NOT NULL DEFAULT 0,
  featured BOOLEAN NOT NULL DEFAULT false,
  order_index INTEGER NOT NULL DEFAULT 0,
  related_slugs TEXT[] NOT NULL DEFAULT '{}',
  content_blocks JSONB NOT NULL DEFAULT '[]'::jsonb,
  plain_text TEXT NOT NULL DEFAULT '',
  code_examples INTEGER NOT NULL DEFAULT 0,
  toc JSONB NOT NULL DEFAULT '[]'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_canonical_notes_slug ON public.canonical_notes (slug);
CREATE INDEX IF NOT EXISTS idx_canonical_notes_category ON public.canonical_notes (category);
CREATE INDEX IF NOT EXISTS idx_canonical_notes_updated_at ON public.canonical_notes (updated_at DESC);

DROP TRIGGER IF EXISTS tr_canonical_notes_updated_at ON public.canonical_notes;
CREATE TRIGGER tr_canonical_notes_updated_at
  BEFORE UPDATE ON public.canonical_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 2. USER NOTES
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  subcategory TEXT,
  description TEXT NOT NULL DEFAULT '',
  tags TEXT[] NOT NULL DEFAULT '{}',
  reading_time INTEGER NOT NULL DEFAULT 0,
  featured BOOLEAN NOT NULL DEFAULT false,
  order_index INTEGER,
  related_slugs TEXT[] NOT NULL DEFAULT '{}',
  content_blocks JSONB NOT NULL DEFAULT '[]'::jsonb,
  plain_text TEXT NOT NULL DEFAULT '',
  code_examples INTEGER NOT NULL DEFAULT 0,
  toc JSONB NOT NULL DEFAULT '[]'::jsonb,
  raw_markdown TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  version INTEGER NOT NULL DEFAULT 1,
  client_updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT unique_user_note_slug UNIQUE (user_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_user_notes_user_id ON public.user_notes (user_id);
CREATE INDEX IF NOT EXISTS idx_user_notes_user_slug ON public.user_notes (user_id, slug);
CREATE INDEX IF NOT EXISTS idx_user_notes_user_category ON public.user_notes (user_id, category);
CREATE INDEX IF NOT EXISTS idx_user_notes_user_updated ON public.user_notes (user_id, updated_at DESC);

DROP TRIGGER IF EXISTS tr_user_notes_updated_at ON public.user_notes;
CREATE TRIGGER tr_user_notes_updated_at
  BEFORE UPDATE ON public.user_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 3. USER NOTE OVERRIDES (Copy-On-Write for Canonical Notes)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_note_overrides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  canonical_note_id UUID NOT NULL REFERENCES public.canonical_notes(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  subcategory TEXT,
  description TEXT NOT NULL DEFAULT '',
  tags TEXT[] NOT NULL DEFAULT '{}',
  reading_time INTEGER NOT NULL DEFAULT 0,
  featured BOOLEAN NOT NULL DEFAULT false,
  order_index INTEGER,
  related_slugs TEXT[] NOT NULL DEFAULT '{}',
  content_blocks JSONB NOT NULL DEFAULT '[]'::jsonb,
  plain_text TEXT NOT NULL DEFAULT '',
  code_examples INTEGER NOT NULL DEFAULT 0,
  toc JSONB NOT NULL DEFAULT '[]'::jsonb,
  raw_markdown TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  client_updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT unique_user_canonical_override UNIQUE (user_id, canonical_note_id)
);

CREATE INDEX IF NOT EXISTS idx_user_overrides_user_id ON public.user_note_overrides (user_id);
CREATE INDEX IF NOT EXISTS idx_user_overrides_lookup ON public.user_note_overrides (user_id, canonical_note_id);
CREATE INDEX IF NOT EXISTS idx_user_overrides_slug ON public.user_note_overrides (user_id, slug);

DROP TRIGGER IF EXISTS tr_user_note_overrides_updated_at ON public.user_note_overrides;
CREATE TRIGGER tr_user_note_overrides_updated_at
  BEFORE UPDATE ON public.user_note_overrides
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 4. USER NOTE TOMBSTONES (Deletions / Hiding of Builtin or User Notes)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_note_tombstones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note_id UUID NOT NULL,
  slug TEXT NOT NULL,
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT unique_user_note_tombstone UNIQUE (user_id, note_id)
);

CREATE INDEX IF NOT EXISTS idx_user_tombstones_user_id ON public.user_note_tombstones (user_id);
CREATE INDEX IF NOT EXISTS idx_user_tombstones_slug ON public.user_note_tombstones (user_id, slug);

-- ------------------------------------------------------------------------------
-- 5. NOTE REVISIONS (Historical snapshots of edited notes)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.note_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note_id UUID NOT NULL,
  version INTEGER NOT NULL,
  title TEXT NOT NULL,
  content_blocks JSONB NOT NULL DEFAULT '[]'::jsonb,
  plain_text TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT unique_user_note_revision UNIQUE (user_id, note_id, version)
);

CREATE INDEX IF NOT EXISTS idx_note_revisions_lookup ON public.note_revisions (user_id, note_id, version DESC);

-- ------------------------------------------------------------------------------
-- 6. USER FAVORITES
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note_id UUID,
  slug TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT unique_user_favorite_slug UNIQUE (user_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_user_favorites_user_id ON public.user_favorites (user_id);
CREATE INDEX IF NOT EXISTS idx_user_favorites_slug ON public.user_favorites (user_id, slug);

-- ------------------------------------------------------------------------------
-- 7. USER BOOKMARKS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_bookmarks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  note_id UUID,
  slug TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT unique_user_bookmark_slug UNIQUE (user_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_user_bookmarks_user_id ON public.user_bookmarks (user_id);
CREATE INDEX IF NOT EXISTS idx_user_bookmarks_slug ON public.user_bookmarks (user_id, slug);

-- ------------------------------------------------------------------------------
-- 8. USER RECENT VIEWS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_recent_views (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT unique_user_recent_slug UNIQUE (user_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_user_recent_views_user ON public.user_recent_views (user_id, viewed_at DESC);

-- ------------------------------------------------------------------------------
-- 9. USER READING PROGRESS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_reading_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  progress NUMERIC(5, 4) NOT NULL CHECK (progress >= 0.0 AND progress <= 1.0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT unique_user_reading_progress_slug UNIQUE (user_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_user_reading_progress_user ON public.user_reading_progress (user_id, slug);

DROP TRIGGER IF EXISTS tr_user_reading_progress_updated_at ON public.user_reading_progress;
CREATE TRIGGER tr_user_reading_progress_updated_at
  BEFORE UPDATE ON public.user_reading_progress
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ------------------------------------------------------------------------------
-- 10. USER STUDY REVIEWS (Spaced Repetition Logs)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_study_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  topic_slug TEXT NOT NULL,
  revised_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_user_study_reviews_user_slug ON public.user_study_reviews (user_id, topic_slug, revised_at DESC);

-- ------------------------------------------------------------------------------
-- 11. USER SETTINGS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  theme TEXT NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark', 'system')),
  color_scheme TEXT NOT NULL DEFAULT 'classic' CHECK (color_scheme IN ('classic', 'arctic')),
  font_size TEXT NOT NULL DEFAULT 'medium' CHECK (font_size IN ('small', 'medium', 'large')),
  reading_width TEXT NOT NULL DEFAULT 'comfortable' CHECK (reading_width IN ('narrow', 'comfortable', 'wide')),
  code_size TEXT NOT NULL DEFAULT 'medium' CHECK (code_size IN ('small', 'medium', 'large')),
  sidebar_collapsed BOOLEAN NOT NULL DEFAULT false,
  sidebar_expanded_categories TEXT[] NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

DROP TRIGGER IF EXISTS tr_user_settings_updated_at ON public.user_settings;
CREATE TRIGGER tr_user_settings_updated_at
  BEFORE UPDATE ON public.user_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- ==============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ==============================================================================

-- 1. Canonical Notes: public read-only
ALTER TABLE public.canonical_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Canonical notes are readable by everyone" ON public.canonical_notes;
CREATE POLICY "Canonical notes are readable by everyone"
  ON public.canonical_notes
  FOR SELECT
  USING (true);

-- 2. User Notes: private to owner
ALTER TABLE public.user_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own notes" ON public.user_notes;
CREATE POLICY "Users can view their own notes"
  ON public.user_notes
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can create their own notes" ON public.user_notes;
CREATE POLICY "Users can create their own notes"
  ON public.user_notes
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own notes" ON public.user_notes;
CREATE POLICY "Users can update their own notes"
  ON public.user_notes
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own notes" ON public.user_notes;
CREATE POLICY "Users can delete their own notes"
  ON public.user_notes
  FOR DELETE
  USING (auth.uid() = user_id);

-- 3. User Note Overrides: private to owner
ALTER TABLE public.user_note_overrides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own note overrides" ON public.user_note_overrides;
CREATE POLICY "Users can view their own note overrides"
  ON public.user_note_overrides
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can create their own note overrides" ON public.user_note_overrides;
CREATE POLICY "Users can create their own note overrides"
  ON public.user_note_overrides
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own note overrides" ON public.user_note_overrides;
CREATE POLICY "Users can update their own note overrides"
  ON public.user_note_overrides
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own note overrides" ON public.user_note_overrides;
CREATE POLICY "Users can delete their own note overrides"
  ON public.user_note_overrides
  FOR DELETE
  USING (auth.uid() = user_id);

-- 4. User Note Tombstones: private to owner
ALTER TABLE public.user_note_tombstones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own tombstones" ON public.user_note_tombstones;
CREATE POLICY "Users can view their own tombstones"
  ON public.user_note_tombstones
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can create their own tombstones" ON public.user_note_tombstones;
CREATE POLICY "Users can create their own tombstones"
  ON public.user_note_tombstones
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own tombstones" ON public.user_note_tombstones;
CREATE POLICY "Users can delete their own tombstones"
  ON public.user_note_tombstones
  FOR DELETE
  USING (auth.uid() = user_id);

-- 5. Note Revisions: private to owner
ALTER TABLE public.note_revisions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own note revisions" ON public.note_revisions;
CREATE POLICY "Users can view their own note revisions"
  ON public.note_revisions
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can create their own note revisions" ON public.note_revisions;
CREATE POLICY "Users can create their own note revisions"
  ON public.note_revisions
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own note revisions" ON public.note_revisions;
CREATE POLICY "Users can delete their own note revisions"
  ON public.note_revisions
  FOR DELETE
  USING (auth.uid() = user_id);

-- 6. User Favorites: private to owner
ALTER TABLE public.user_favorites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own favorites" ON public.user_favorites;
CREATE POLICY "Users can view their own favorites"
  ON public.user_favorites
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own favorites" ON public.user_favorites;
CREATE POLICY "Users can insert their own favorites"
  ON public.user_favorites
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own favorites" ON public.user_favorites;
CREATE POLICY "Users can delete their own favorites"
  ON public.user_favorites
  FOR DELETE
  USING (auth.uid() = user_id);

-- 7. User Bookmarks: private to owner
ALTER TABLE public.user_bookmarks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own bookmarks" ON public.user_bookmarks;
CREATE POLICY "Users can view their own bookmarks"
  ON public.user_bookmarks
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own bookmarks" ON public.user_bookmarks;
CREATE POLICY "Users can insert their own bookmarks"
  ON public.user_bookmarks
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own bookmarks" ON public.user_bookmarks;
CREATE POLICY "Users can delete their own bookmarks"
  ON public.user_bookmarks
  FOR DELETE
  USING (auth.uid() = user_id);

-- 8. User Recent Views: private to owner
ALTER TABLE public.user_recent_views ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own recent views" ON public.user_recent_views;
CREATE POLICY "Users can view their own recent views"
  ON public.user_recent_views
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own recent views" ON public.user_recent_views;
CREATE POLICY "Users can insert their own recent views"
  ON public.user_recent_views
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own recent views" ON public.user_recent_views;
CREATE POLICY "Users can update their own recent views"
  ON public.user_recent_views
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own recent views" ON public.user_recent_views;
CREATE POLICY "Users can delete their own recent views"
  ON public.user_recent_views
  FOR DELETE
  USING (auth.uid() = user_id);

-- 9. User Reading Progress: private to owner
ALTER TABLE public.user_reading_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own reading progress" ON public.user_reading_progress;
CREATE POLICY "Users can view their own reading progress"
  ON public.user_reading_progress
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own reading progress" ON public.user_reading_progress;
CREATE POLICY "Users can insert their own reading progress"
  ON public.user_reading_progress
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own reading progress" ON public.user_reading_progress;
CREATE POLICY "Users can update their own reading progress"
  ON public.user_reading_progress
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own reading progress" ON public.user_reading_progress;
CREATE POLICY "Users can delete their own reading progress"
  ON public.user_reading_progress
  FOR DELETE
  USING (auth.uid() = user_id);

-- 10. User Study Reviews: private to owner
ALTER TABLE public.user_study_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own study reviews" ON public.user_study_reviews;
CREATE POLICY "Users can view their own study reviews"
  ON public.user_study_reviews
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own study reviews" ON public.user_study_reviews;
CREATE POLICY "Users can insert their own study reviews"
  ON public.user_study_reviews
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own study reviews" ON public.user_study_reviews;
CREATE POLICY "Users can delete their own study reviews"
  ON public.user_study_reviews
  FOR DELETE
  USING (auth.uid() = user_id);

-- 11. User Settings: private to owner
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own settings" ON public.user_settings;
CREATE POLICY "Users can view their own settings"
  ON public.user_settings
  FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own settings" ON public.user_settings;
CREATE POLICY "Users can insert their own settings"
  ON public.user_settings
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own settings" ON public.user_settings;
CREATE POLICY "Users can update their own settings"
  ON public.user_settings
  FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own settings" ON public.user_settings;
CREATE POLICY "Users can delete their own settings"
  ON public.user_settings
  FOR DELETE
  USING (auth.uid() = user_id);
