-- ==============================================================================
-- The Second Brain - Domain-Scoped WebAuthn Passkeys Migration
-- ==============================================================================
-- 1. Adds `rp_id` (defaulting existing rows to 'localhost') and `origin` columns
--    to `public.owner_passkeys` so localhost and production passkeys coexist
--    safely without deleting existing credentials.
-- 2. Indexes (user_id, rp_id) for fast domain-filtered passkey lookups.
-- ==============================================================================

ALTER TABLE public.owner_passkeys
  ADD COLUMN IF NOT EXISTS rp_id TEXT NOT NULL DEFAULT 'localhost',
  ADD COLUMN IF NOT EXISTS origin TEXT;

CREATE INDEX IF NOT EXISTS idx_owner_passkeys_user_rp_id
  ON public.owner_passkeys (user_id, rp_id);
