-- ============================================================================
-- Phase F: Auth Session Lifecycle Cleanup (Prepared Locally, Not Pushed)
-- ============================================================================
-- Removes only owner_authorized_sessions whose underlying auth.sessions row
-- no longer exists or has already expired (not_after < now()).
-- Never revokes valid active sessions or introduces arbitrary TTLs.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.cleanup_orphaned_owner_sessions()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_deleted INTEGER;
BEGIN
  DELETE FROM public.owner_authorized_sessions o
  WHERE NOT EXISTS (
    SELECT 1
    FROM auth.sessions s
    WHERE s.id = o.session_id
      AND s.user_id = o.user_id
      AND (s.not_after IS NULL OR s.not_after >= now())
  );

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_orphaned_owner_sessions() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_orphaned_owner_sessions() TO service_role;
