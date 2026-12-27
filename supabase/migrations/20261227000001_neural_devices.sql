-- ==============================================================================
-- The Second Brain - Neural Devices Foundation Migration
-- ==============================================================================
-- 1. Provisions public.owner_devices for logical device identities.
-- 2. Extends public.owner_authorized_sessions with nullable device_id,
--    coarse browser/OS/device_class metadata, and last_active_at timestamp.
-- 3. Enforces owner consistency between owner_authorized_sessions and
--    owner_devices via a composite foreign key (device_id, user_id).
-- 4. Restricts device management strictly to the server-side service_role path.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. OWNER DEVICES TABLE
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.owner_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_name TEXT NOT NULL CHECK (
    device_name = btrim(device_name)
    AND char_length(device_name) BETWEEN 1 AND 60
  ),
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT owner_devices_id_user_unique UNIQUE (id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_owner_devices_user_active
  ON public.owner_devices (user_id, is_archived, last_seen_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_owner_devices_user_active_name_unique
  ON public.owner_devices (user_id, lower(device_name))
  WHERE is_archived = FALSE;

DROP TRIGGER IF EXISTS tr_owner_devices_updated_at ON public.owner_devices;
CREATE TRIGGER tr_owner_devices_updated_at
  BEFORE UPDATE ON public.owner_devices
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.owner_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.owner_devices FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.owner_devices TO service_role, postgres;

-- ------------------------------------------------------------------------------
-- 2. EXTEND OWNER AUTHORIZED SESSIONS
-- ------------------------------------------------------------------------------
ALTER TABLE public.owner_authorized_sessions
  ADD COLUMN IF NOT EXISTS device_id UUID,
  ADD COLUMN IF NOT EXISTS os_family TEXT,
  ADD COLUMN IF NOT EXISTS browser_family TEXT,
  ADD COLUMN IF NOT EXISTS device_class TEXT,
  ADD COLUMN IF NOT EXISTS last_active_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'owner_authorized_sessions_device_class_check'
  ) THEN
    ALTER TABLE public.owner_authorized_sessions
      ADD CONSTRAINT owner_authorized_sessions_device_class_check
      CHECK (device_class IS NULL OR device_class IN ('desktop', 'mobile', 'tablet', 'unknown'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_owner_authorized_sessions_device_owner'
  ) THEN
    ALTER TABLE public.owner_authorized_sessions
      ADD CONSTRAINT fk_owner_authorized_sessions_device_owner
      FOREIGN KEY (device_id, user_id)
      REFERENCES public.owner_devices (id, user_id)
      ON DELETE SET NULL (device_id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_owner_authorized_sessions_user_device
  ON public.owner_authorized_sessions (user_id, device_id);
