-- ==============================================================================
-- The Second Brain - Fix reset_pin_attempts() WHERE Clause & Guard
-- ==============================================================================
-- Replaces public.reset_pin_attempts() with an explicit WHERE clause targeting
-- the single authorized owner configuration row and raising an exception if
-- no matching security configuration exists.
-- Preserves function signature, SECURITY DEFINER, search_path, and permissions.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.reset_pin_attempts()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    UPDATE public.owner_security_config
    SET failed_attempts = 0,
        locked_until = NULL,
        updated_at = now()
    WHERE user_id = public.get_owner_user_id();

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Security configuration not found';
    END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.reset_pin_attempts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_pin_attempts() TO service_role;
