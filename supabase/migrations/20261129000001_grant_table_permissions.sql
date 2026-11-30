-- ==============================================================================
-- The Second Brain - Grant Permissions Migration
-- ==============================================================================
-- Ensures proper schema usage and table privileges for PostgREST Data API roles.
-- 1. canonical_notes: read-only access for anon & authenticated
-- 2. user_* tables: authenticated access (strictly governed by RLS policies)
-- 3. service_role: full administrative privileges (bypasses RLS for migrations/imports)
-- ==============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- 1. Canonical notes: public read access
GRANT SELECT ON public.canonical_notes TO anon, authenticated;

-- Ensure service_role has full administrative access
GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO postgres, service_role;

-- 2. User tables: grant access to authenticated role (RLS policies govern row access)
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
