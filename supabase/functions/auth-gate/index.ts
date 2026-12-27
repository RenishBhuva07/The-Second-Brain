// ==============================================================================
// The Second Brain - Phase 1.2: Server-Side Edge Function (`auth-gate`)
// ==============================================================================
// Gated single-owner authentication engine:
// 1. PIN verification with atomic attempt reservation & 15-minute lockout
// 2. Strict, fresh single-use email OTP verification for initial setup & recovery
// 3. Multi-device WebAuthn / Passkeys (MacBook Touch ID, iPhone Face ID, etc.)
// 4. Strict RP_ID and ALLOWED_ORIGIN validation
// 5. Session issuance via separate admin and auth clients
// 6. Device-specific manual lock & global session revocation with token epoch checks
// ==============================================================================

import { createClient } from 'npm:@supabase/supabase-js@2.49.1';
import bcrypt from 'npm:bcryptjs@2.4.3';
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
  type AuthenticatorTransportFuture,
} from 'npm:@simplewebauthn/server@13.1.1';
import {
  decodeAttestationObject,
  parseAuthenticatorData,
  isoBase64URL,
} from 'npm:@simplewebauthn/server@13.1.1/helpers';
import { logEdgeDiagnostic } from './diagnosticLogger.ts';
import {
  buildTrustedWebAuthnAllowlist,
  isLocalSupabaseEnvironment,
  resolveRequestOriginConfig,
  WebAuthnConfigError,
} from './webauthnConfig.ts';
import {
  completePasskeyAuthentication,
  completePasskeyRegistration,
  issueWebAuthnChallenge,
  type ConsumeChallengeResult,
  type WebAuthnCryptoAdapter,
  type WebAuthnRepository,
} from './webauthnService.ts';
import {
  cleanupPinChangeSessions,
  executeSessionRevocation,
  extractValidatedJwtClaims,
  verifyPinAndResetAttempts,
  type SessionRevocationRepository,
} from './sessionService.ts';
import {
  DuplicateDeviceNameError,
  executeArchiveDevice,
  executeAssignSessionToDevice,
  executeListDevicesAndSessions,
  executeRegisterDevice,
  executeRenameDevice,
  executeRestoreDevice,
  recordThrottledSessionActivity,
  sanitizeDeviceMetadata,
  type AuthorizedSessionRow,
  type DeviceRepository,
  type OwnerDeviceRow,
} from './deviceService.ts';

// ------------------------------------------------------------------------------
// CORS Configuration
// ------------------------------------------------------------------------------
const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

function createJsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function createErrorResponse(message: string, status = 400, details?: Record<string, unknown>): Response {
  return createJsonResponse({ success: false, error: message, ...details }, status);
}

// ------------------------------------------------------------------------------
// Helpers: Public Key Extraction & Trusted Origin Resolution
// ------------------------------------------------------------------------------
function extractCredentialPublicKeyBytes(storedPublicKey: string): Uint8Array {
  const rawBytes = isoBase64URL.toBuffer(storedPublicKey);

  // Backward compatibility: earlier registrations stored raw attestationObject
  // instead of the extracted COSE publicKey bytes.
  try {
    const decodedAttestation = decodeAttestationObject(rawBytes);
    if (decodedAttestation?.authData) {
      const authData = parseAuthenticatorData(decodedAttestation.authData);
      if (authData.credentialPublicKey && authData.credentialPublicKey.byteLength > 0) {
        return authData.credentialPublicKey;
      }
    }
  } catch {
    // Stored value is already a COSE credentialPublicKey
  }

  return rawBytes;
}

// ------------------------------------------------------------------------------
// Main Request Handler
// ------------------------------------------------------------------------------
Deno.serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const ownerEmail = Deno.env.get('OWNER_EMAIL') || 'renish.bhuva.07@gmail.com';
    const isLocalSupabaseDev = isLocalSupabaseEnvironment({
      supabaseUrl,
      denoDeploymentId: Deno.env.get('DENO_DEPLOYMENT_ID'),
    });

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      logEdgeDiagnostic('error', 'auth-gate', 'auth.config.missing_env');
      return createErrorResponse('Server authentication configuration error', 500);
    }

    function getWebAuthnAllowlist() {
      return buildTrustedWebAuthnAllowlist({
        allowedOriginsRaw: Deno.env.get('ALLOWED_ORIGINS') ?? Deno.env.get('ALLOWED_ORIGIN'),
        rpIdOverride: Deno.env.get('RP_ID'),
        rpIdMapRaw: Deno.env.get('WEBAUTHN_RP_ID_MAP'),
        isLocalSupabaseDev,
      });
    }

    function requireAllowedOrigin(): { origin: string; rpId: string; requestOrigin: string } {
      const allowlist = getWebAuthnAllowlist();
      const originResult = resolveRequestOriginConfig(req.headers, allowlist);
      if (!originResult.allowed) {
        const err = new Error(originResult.reason);
        (err as unknown as { statusCode: number; errorCode: string }).statusCode = 403;
        (err as unknown as { statusCode: number; errorCode: string }).errorCode = 'UNTRUSTED_ORIGIN';
        throw err;
      }
      return originResult;
    }

    // 1. Separate Admin and Auth clients
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const supabaseAuth = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const body = await req.json().catch(() => ({}));
    const action = body.action as string;

    if (!action) {
      return createErrorResponse('Missing required authentication action', 400);
    }

    // Helper: Resolve immutable owner UUID
    async function resolveOwnerUserId(): Promise<string> {
      const { data, error } = await supabaseAdmin.rpc('get_owner_user_id');
      if (error || !data) {
        throw new Error('Owner user account is not initialized in database');
      }
      return data;
    }

    // Helper: Validate caller is authenticated as the immutable owner
    async function authenticateOwnerCaller(options?: {
      requireAuthorizedSession?: boolean;
    }): Promise<{ userId: string; jwt: string; sessionId: string | null }> {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        const err = new Error('Unauthorized: Authentication required');
        (err as unknown as { statusCode: number }).statusCode = 401;
        throw err;
      }
      const jwt = authHeader.replace('Bearer ', '').trim();
      const { data: { user }, error } = await supabaseAdmin.auth.getUser(jwt);

      if (error || !user) {
        const err = new Error(error?.message || 'Unauthorized: Invalid or expired session');
        (err as unknown as { statusCode: number }).statusCode = 401;
        throw err;
      }

      const ownerUserId = await resolveOwnerUserId();
      if (user.id !== ownerUserId || user.email !== ownerEmail) {
        const err = new Error('Forbidden: Unauthorized owner identity');
        (err as unknown as { statusCode: number }).statusCode = 403;
        throw err;
      }

      const claims = extractValidatedJwtClaims(jwt, {
        requireSessionId: Boolean(options?.requireAuthorizedSession),
      });
      if (!claims.ok) {
        const err = new Error(claims.error);
        (err as unknown as { statusCode: number; errorCode: string }).statusCode = claims.status;
        (err as unknown as { statusCode: number; errorCode: string }).errorCode = claims.code;
        throw err;
      }
      const sessionId = claims.sessionId;

      if (options?.requireAuthorizedSession) {
        if (!sessionId) {
          const err = new Error('Unauthorized: Missing workspace session identifier');
          (err as unknown as { statusCode: number }).statusCode = 401;
          throw err;
        }
        const { data: authSess, error: sessErr } = await supabaseAdmin
          .from('owner_authorized_sessions')
          .select('session_id')
          .eq('session_id', sessionId)
          .eq('user_id', user.id)
          .maybeSingle();

        if (sessErr || !authSess?.session_id) {
          const err = new Error('Forbidden: Session is not authorized for passkey enrollment');
          (err as unknown as { statusCode: number }).statusCode = 403;
          throw err;
        }
      }

      return { userId: user.id, jwt, sessionId };
    }

    // Helper: Best-effort Neural Chronicle recording (never blocks auth or device flows)
    async function recordAuthGateChronicleEvent(params: {
      userId: string;
      eventType:
        | 'SIGNED_IN'
        | 'SIGNED_OUT'
        | 'OTHER_SESSIONS_REVOKED'
        | 'ALL_SESSIONS_REVOKED'
        | 'DEVICE_REGISTERED'
        | 'DEVICE_RENAMED';
      resourceType: 'session' | 'device';
      resourceId?: string | null;
      resourceTitle: string;
      sessionId?: string | null;
      deviceId?: string | null;
      deviceNameSnapshot?: string | null;
    }): Promise<void> {
      try {
        const { error: chronicleErr } = await supabaseAdmin.rpc('record_neural_chronicle_event', {
          p_user_id: params.userId,
          p_event_type: params.eventType,
          p_resource_type: params.resourceType,
          p_resource_id: params.resourceId ?? null,
          p_resource_title: params.resourceTitle,
          p_resource_slug: null,
          p_session_id: params.sessionId ?? null,
          p_device_id: params.deviceId ?? null,
          p_device_name_snapshot: params.deviceNameSnapshot ?? null,
        });
        if (chronicleErr) {
          logEdgeDiagnostic('warn', 'auth-gate', 'auth.chronicle.record_failed', { event_type: params.eventType }, chronicleErr);
        }
      } catch (chronicleErr) {
        logEdgeDiagnostic('warn', 'auth-gate', 'auth.chronicle.record_exception', { event_type: params.eventType }, chronicleErr);
      }
    }

    // Helper: Mint genuine Supabase session for owner and register in owner_authorized_sessions
    async function issueOwnerSession(
      authMethod: 'pin' | 'passkey' = 'pin',
      rawDeviceMetadata?: unknown
    ): Promise<{ access_token: string; refresh_token: string; expires_in: number; expires_at?: number }> {
      const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
        type: 'magiclink',
        email: ownerEmail,
      });

      if (linkErr || !linkData?.properties?.hashed_token) {
        logEdgeDiagnostic('error', 'auth-gate', 'auth.magiclink.failed', undefined, linkErr);
        throw new Error('Failed to generate secure authentication link');
      }

      // Verify OTP hash through separate anon auth client to mint valid user session tokens
      const { data: sessionData, error: verifyErr } = await supabaseAuth.auth.verifyOtp({
        token_hash: linkData.properties.hashed_token,
        type: 'email',
      });

      if (verifyErr || !sessionData?.session) {
        logEdgeDiagnostic('error', 'auth-gate', 'auth.session.mint_failed', undefined, verifyErr);
        throw new Error('Failed to establish authenticated session');
      }

      // Register individual session_id into owner_authorized_sessions
      try {
        const claims = extractValidatedJwtClaims(sessionData.session.access_token, {
          requireSessionId: true,
        });
        const sessionId = claims.ok ? claims.sessionId : null;
        if (sessionId) {
          const nowIso = new Date().toISOString();
          const cleanMeta = sanitizeDeviceMetadata(rawDeviceMetadata);
          await supabaseAdmin.from('owner_authorized_sessions').upsert({
            session_id: sessionId,
            user_id: sessionData.session.user.id,
            auth_method: authMethod,
            os_family: cleanMeta.os_family ?? null,
            browser_family: cleanMeta.browser_family ?? null,
            device_class: cleanMeta.device_class ?? null,
            created_at: nowIso,
            last_active_at: nowIso,
          });
          // Opportunistically prune only orphaned/expired sessions no longer valid in auth.sessions
          const { error: cleanupErr } = await supabaseAdmin.rpc('cleanup_orphaned_owner_sessions');
          if (cleanupErr) {
            logEdgeDiagnostic('warn', 'auth-gate', 'auth.session.orphan_cleanup_failed', undefined, cleanupErr);
          }

          await recordAuthGateChronicleEvent({
            userId: sessionData.session.user.id,
            eventType: 'SIGNED_IN',
            resourceType: 'session',
            resourceId: sessionId,
            resourceTitle: authMethod === 'passkey' ? 'Passkey unlock' : 'PIN unlock',
            sessionId,
          });
        }
      } catch (authSessErr) {
        logEdgeDiagnostic('warn', 'auth-gate', 'auth.session.register_failed', undefined, authSessErr);
      }

      return {
        access_token: sessionData.session.access_token,
        refresh_token: sessionData.session.refresh_token,
        expires_in: sessionData.session.expires_in,
        expires_at: sessionData.session.expires_at,
      };
    }

    const deviceRepo: DeviceRepository = {
      async cleanupOrphanedSessions() {
        const { error: cleanupErr } = await supabaseAdmin.rpc('cleanup_orphaned_owner_sessions');
        if (cleanupErr) throw new Error(cleanupErr.message);
      },
      async listDevices(userId) {
        const { data, error: queryErr } = await supabaseAdmin
          .from('owner_devices')
          .select('id, user_id, device_name, is_archived, last_seen_at, created_at, updated_at')
          .eq('user_id', userId)
          .order('is_archived', { ascending: true })
          .order('last_seen_at', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false });
        if (queryErr) throw new Error(queryErr.message);
        return (data || []) as OwnerDeviceRow[];
      },
      async listAuthorizedSessions(userId) {
        const { data, error: queryErr } = await supabaseAdmin
          .from('owner_authorized_sessions')
          .select('session_id, user_id, device_id, auth_method, os_family, browser_family, device_class, created_at, last_active_at')
          .eq('user_id', userId)
          .order('last_active_at', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false });
        if (queryErr) throw new Error(queryErr.message);
        return (data || []) as AuthorizedSessionRow[];
      },
      async findDeviceById(userId, deviceId) {
        const { data, error: queryErr } = await supabaseAdmin
          .from('owner_devices')
          .select('id, user_id, device_name, is_archived, last_seen_at, created_at, updated_at')
          .eq('user_id', userId)
          .eq('id', deviceId)
          .maybeSingle();
        if (queryErr || !data) return null;
        return data as OwnerDeviceRow;
      },
      async findActiveDeviceByName(userId, deviceName) {
        const { data, error: queryErr } = await supabaseAdmin
          .from('owner_devices')
          .select('id, user_id, device_name, is_archived, last_seen_at, created_at, updated_at')
          .eq('user_id', userId)
          .eq('is_archived', false)
          .ilike('device_name', deviceName)
          .limit(1)
          .maybeSingle();
        if (queryErr || !data) return null;
        return data as OwnerDeviceRow;
      },
      async findAuthorizedSession(userId, sessionId) {
        const { data, error: queryErr } = await supabaseAdmin
          .from('owner_authorized_sessions')
          .select('session_id, user_id, device_id, auth_method, os_family, browser_family, device_class, created_at, last_active_at')
          .eq('user_id', userId)
          .eq('session_id', sessionId)
          .maybeSingle();
        if (queryErr || !data) return null;
        return data as AuthorizedSessionRow;
      },
      async insertDevice(input) {
        const { data, error: insertErr } = await supabaseAdmin
          .from('owner_devices')
          .insert({
            user_id: input.userId,
            device_name: input.deviceName,
            is_archived: false,
            last_seen_at: input.lastSeenAt,
          })
          .select('id, user_id, device_name, is_archived, last_seen_at, created_at, updated_at')
          .single();
        if (insertErr || !data) {
          if (insertErr?.code === '23505') {
            throw new DuplicateDeviceNameError();
          }
          throw new Error(insertErr?.message || 'Failed to insert device');
        }
        return data as OwnerDeviceRow;
      },
      async assignSessionToDevice(input) {
        const updatePayload: Record<string, unknown> = {
          device_id: input.deviceId,
          last_active_at: input.lastActiveAt,
        };
        if (input.metadata.os_family) updatePayload.os_family = input.metadata.os_family;
        if (input.metadata.browser_family) updatePayload.browser_family = input.metadata.browser_family;
        if (input.metadata.device_class) updatePayload.device_class = input.metadata.device_class;

        const { data, error: updateErr } = await supabaseAdmin
          .from('owner_authorized_sessions')
          .update(updatePayload)
          .eq('user_id', input.userId)
          .eq('session_id', input.sessionId)
          .select('session_id, user_id, device_id, auth_method, os_family, browser_family, device_class, created_at, last_active_at')
          .maybeSingle();
        if (updateErr) throw new Error(updateErr.message);
        return (data as AuthorizedSessionRow | null) ?? null;
      },
      async clearSessionDevice(userId, sessionId) {
        await supabaseAdmin
          .from('owner_authorized_sessions')
          .update({ device_id: null })
          .eq('user_id', userId)
          .eq('session_id', sessionId);
      },
      async updateDeviceName(input) {
        const { data, error: updateErr } = await supabaseAdmin
          .from('owner_devices')
          .update({
            device_name: input.deviceName,
            updated_at: input.updatedAt,
          })
          .eq('user_id', input.userId)
          .eq('id', input.deviceId)
          .select('id, user_id, device_name, is_archived, last_seen_at, created_at, updated_at')
          .maybeSingle();
        if (updateErr) {
          if (updateErr.code === '23505') {
            throw new DuplicateDeviceNameError();
          }
          throw new Error(updateErr.message);
        }
        return (data as OwnerDeviceRow | null) ?? null;
      },
      async touchDeviceLastSeen(userId, deviceId, lastSeenAt) {
        await supabaseAdmin
          .from('owner_devices')
          .update({ last_seen_at: lastSeenAt })
          .eq('user_id', userId)
          .eq('id', deviceId);
      },
      async countSessionsForDevice(userId, deviceId) {
        const { count, error: countErr } = await supabaseAdmin
          .from('owner_authorized_sessions')
          .select('session_id', { count: 'exact', head: true })
          .eq('user_id', userId)
          .eq('device_id', deviceId);
        if (countErr) throw new Error(countErr.message);
        return count ?? 0;
      },
      async setDeviceArchived(input) {
        const { data, error: updateErr } = await supabaseAdmin
          .from('owner_devices')
          .update({
            is_archived: input.isArchived,
            updated_at: input.updatedAt,
          })
          .eq('user_id', input.userId)
          .eq('id', input.deviceId)
          .select('id, user_id, device_name, is_archived, last_seen_at, created_at, updated_at')
          .maybeSingle();
        if (updateErr) {
          if (updateErr.code === '23505') {
            throw new DuplicateDeviceNameError();
          }
          throw new Error(updateErr.message);
        }
        return (data as OwnerDeviceRow | null) ?? null;
      },
      async touchSessionActivityIfStale(input) {
        const updatePayload: Record<string, unknown> = {
          last_active_at: input.nowIso,
        };
        if (input.metadata.os_family) updatePayload.os_family = input.metadata.os_family;
        if (input.metadata.browser_family) updatePayload.browser_family = input.metadata.browser_family;
        if (input.metadata.device_class) updatePayload.device_class = input.metadata.device_class;

        const { data, error: updateErr } = await supabaseAdmin
          .from('owner_authorized_sessions')
          .update(updatePayload)
          .eq('user_id', input.userId)
          .eq('session_id', input.sessionId)
          .or(`last_active_at.is.null,last_active_at.lt.${input.staleBeforeIso}`)
          .select('device_id')
          .maybeSingle();
        if (updateErr) throw new Error(updateErr.message);
        if (!data) return { updated: false, deviceId: null };
        return { updated: true, deviceId: (data.device_id as string | null) ?? null };
      },
      async touchDeviceLastSeenIfStale(input) {
        const { error: updateErr } = await supabaseAdmin
          .from('owner_devices')
          .update({ last_seen_at: input.nowIso })
          .eq('user_id', input.userId)
          .eq('id', input.deviceId)
          .or(`last_seen_at.is.null,last_seen_at.lt.${input.staleBeforeIso}`);
        if (updateErr) throw new Error(updateErr.message);
      },
    };

    // ==========================================================================
    // ACTION 1: get-auth-status (Public status check with rate-limiting check)
    // ==========================================================================
    if (action === 'get-auth-status') {
      const ownerUserId = await resolveOwnerUserId().catch(() => null);

      const { data: config } = await supabaseAdmin
        .from('owner_security_config')
        .select('pin_hash, failed_attempts, locked_until, recovery_in_progress')
        .eq('owner_email', ownerEmail)
        .maybeSingle();

      const passkeysQuery = supabaseAdmin
        .from('owner_passkeys')
        .select('id, credential_id, device_label, rp_id, origin, created_at, last_used_at')
        .order('created_at', { ascending: false });

      const { data: passkeys } = ownerUserId
        ? await passkeysQuery.eq('user_id', ownerUserId)
        : await passkeysQuery;

      let currentRpId: string | null = null;
      let originAllowed = false;
      let originError: string | null = null;

      try {
        const allowlist = getWebAuthnAllowlist();
        const originResult = resolveRequestOriginConfig(req.headers, allowlist);
        if (originResult.allowed) {
          currentRpId = originResult.rpId;
          originAllowed = true;
        } else {
          originError = originResult.reason;
        }
      } catch (cfgErr) {
        originError = cfgErr instanceof Error ? cfgErr.message : 'WebAuthn configuration error';
      }

      const mappedPasskeys = (passkeys || []).map((p) => ({
        id: p.id,
        credential_id: p.credential_id,
        device_label: p.device_label,
        rp_id: p.rp_id || 'localhost',
        origin: p.origin ?? null,
        created_at: p.created_at,
        last_used_at: p.last_used_at,
      }));

      const compatiblePasskeys = currentRpId
        ? mappedPasskeys.filter((p) => p.rp_id === currentRpId)
        : [];

      const isLocked = Boolean(
        config?.locked_until && new Date(config.locked_until).getTime() > Date.now()
      );

      const remainingSeconds = isLocked && config?.locked_until
        ? Math.ceil((new Date(config.locked_until).getTime() - Date.now()) / 1000)
        : 0;

      return createJsonResponse({
        success: true,
        has_pin: Boolean(config?.pin_hash),
        is_locked: isLocked,
        remaining_seconds: remainingSeconds,
        remaining_attempts: config ? Math.max(0, 5 - config.failed_attempts) : 5,
        recovery_in_progress: Boolean(config?.recovery_in_progress),
        current_rp_id: currentRpId,
        origin_allowed: originAllowed,
        origin_error: originError,
        compatible_passkeys: compatiblePasskeys,
        passkeys: mappedPasskeys,
      });
    }

    // ==========================================================================
    // ACTION 2: request-recovery (Initiate Forgotten PIN Recovery via Magic Link)
    // ==========================================================================
    if (action === 'request-recovery') {
      const ownerUserId = await resolveOwnerUserId();

      // Check lockout status
      const { data: config } = await supabaseAdmin
        .from('owner_security_config')
        .select('locked_until')
        .eq('user_id', ownerUserId)
        .maybeSingle();

      if (config?.locked_until && new Date(config.locked_until).getTime() > Date.now()) {
        const remainingSeconds = Math.ceil((new Date(config.locked_until).getTime() - Date.now()) / 1000);
        return createErrorResponse('Account is locked. Cannot initiate recovery.', 429, {
          locked_until: config.locked_until,
          remaining_seconds: remainingSeconds,
        });
      }

      // Mark recovery in progress atomically with current timestamp
      const nowIso = new Date().toISOString();
      const { error: recoveryErr } = await supabaseAdmin
        .from('owner_security_config')
        .update({
          recovery_in_progress: true,
          recovery_requested_at: nowIso,
        })
        .eq('user_id', ownerUserId);

      if (recoveryErr) {
        logEdgeDiagnostic('error', 'auth-gate', 'auth.recovery.state_failed', undefined, recoveryErr);
        return createErrorResponse('Failed to initiate recovery', 500);
      }

      return createJsonResponse({
        success: true,
        message: 'Recovery state initialized',
        recovery_requested_at: nowIso,
      });
    }

    // ==========================================================================
    // ACTION 3: verify-pin (PIN Authentication)
    // ==========================================================================
    if (action === 'verify-pin') {
      const result = await verifyPinAndResetAttempts({
        pin: String(body.pin || ''),
        verifyPinHash: (candidate, hash) => bcrypt.compareSync(candidate, hash),
        repo: {
          async reservePinAttempt() {
            const { data: reservation, error: rpcErr } = await supabaseAdmin.rpc('reserve_pin_attempt');
            if (rpcErr || !reservation) {
              throw new Error('Failed to reserve PIN attempt');
            }
            return reservation;
          },
          async resetPinAttempts() {
            const { error: resetErr } = await supabaseAdmin.rpc('reset_pin_attempts');
            return { error: resetErr ?? null };
          },
          async issueOwnerSession() {
            return await issueOwnerSession('pin', body.device_metadata);
          },
        },
      });
      return createJsonResponse(result.body, result.status);
    }

    // ==========================================================================
    // ACTION 4: setup-pin (Magic Link Initial Setup, Recovery, or Authenticated Change)
    // ==========================================================================
    if (action === 'setup-pin') {
      const { pin, is_recovery, current_pin } = body;
      const cleanPin = String(pin || '').trim();

      if (!/^\d{6}$/.test(cleanPin)) {
        return createErrorResponse('PIN must be exactly 6 numeric digits', 400);
      }

      const ownerUserId = await resolveOwnerUserId();

      const { data: config } = await supabaseAdmin
        .from('owner_security_config')
        .select('pin_hash, recovery_in_progress, recovery_requested_at')
        .eq('user_id', ownerUserId)
        .maybeSingle();

      const isFirstTimeSetup = !config?.pin_hash;
      let callerJwt: string | null = null;

      if (isFirstTimeSetup) {
        // Disallow initial PIN setup from frontend; must use administrative terminal script
        return createErrorResponse(
          'Initial PIN setup must be configured using the administrative terminal script (npm run init:pin)',
          403
        );
      } else if (is_recovery) {
        // Forgotten PIN recovery requires:
        // 1. Authenticated session
        // 2. Verified immutable owner UUID
        // 3. Active recovery state initialized
        // 4. Fresh Magic Link authentication issued AFTER recovery was requested
        const authResult = await authenticateOwnerCaller();
        if (authResult.userId !== ownerUserId) {
          return createErrorResponse('Unauthorized owner access', 403);
        }

        if (!config?.recovery_in_progress || !config?.recovery_requested_at) {
          return createErrorResponse('No active recovery request found. Please request a new verification link.', 400);
        }

        // Validate caller JWT freshness against recovery_requested_at
        const claims = extractValidatedJwtClaims(authResult.jwt, { requireIat: true });
        if (!claims.ok || claims.iat === null) {
          logEdgeDiagnostic('warn', 'auth-gate', 'auth.jwt.iat_parse_failed', {
            error_category: claims.ok ? 'MISSING_IAT_CLAIM' : claims.code,
          });
          return createErrorResponse(
            claims.ok ? 'Invalid recovery session token' : claims.error,
            401,
            { code: claims.ok ? 'MISSING_IAT_CLAIM' : claims.code }
          );
        }

        const tokenIatMs = claims.iat * 1000;
        const recoveryReqMs = new Date(config.recovery_requested_at).getTime();

        // Allow 10s clock drift; reject any pre-existing or old session
        if (tokenIatMs < recoveryReqMs - 10000) {
          return createErrorResponse(
            'This session was issued before the recovery request. Please click the fresh verification link in your email.',
            401
          );
        }

        callerJwt = authResult.jwt;
      } else {
        // Authenticated PIN change in Settings requires verifying CURRENT PIN first!
        if (!current_pin || !bcrypt.compareSync(String(current_pin).trim(), config.pin_hash)) {
          return createErrorResponse('Current PIN is incorrect', 401);
        }
        const authResult = await authenticateOwnerCaller({ requireAuthorizedSession: true });
        callerJwt = authResult.jwt;
      }

      // Hash PIN using bcrypt (12 rounds)
      const salt = bcrypt.genSaltSync(12);
      const pinHash = bcrypt.hashSync(cleanPin, salt);
      const nowIso = new Date().toISOString();

      const { error: updateErr } = await supabaseAdmin
        .from('owner_security_config')
        .update({
          pin_hash: pinHash,
          failed_attempts: 0,
          locked_until: null,
          recovery_in_progress: false,
          recovery_requested_at: null,
          updated_at: nowIso,
        })
        .eq('user_id', ownerUserId);

      if (updateErr) {
        logEdgeDiagnostic('error', 'auth-gate', 'auth.pin.persist_failed', undefined, updateErr);
        return createErrorResponse('Failed to persist PIN configuration', 500);
      }

      // Revoke all previous sessions on other devices (both Supabase Auth and owner_authorized_sessions)
      let sessionCleanupComplete = true;
      if (callerJwt && (is_recovery || !isFirstTimeSetup)) {
        const sessionRepo: SessionRevocationRepository = {
          async updateSecurityEpoch(uid) {
            const { error: epochErr } = await supabaseAdmin
              .from('owner_security_config')
              .update({ updated_at: new Date().toISOString() })
              .eq('user_id', uid);
            if (epochErr) throw new Error(epochErr.message);
          },
          async adminSignOut(jwt, sc) {
            const { error: signOutErr } = await supabaseAdmin.auth.admin.signOut(jwt, sc);
            if (signOutErr) throw new Error(signOutErr.message);
          },
          async deleteAuthorizedSession(sid) {
            const { error: delErr } = await supabaseAdmin
              .from('owner_authorized_sessions')
              .delete()
              .eq('session_id', sid);
            if (delErr) throw new Error(delErr.message);
          },
          async deleteOtherAuthorizedSessions(uid, keepSid) {
            const { error: delErr } = await supabaseAdmin
              .from('owner_authorized_sessions')
              .delete()
              .eq('user_id', uid)
              .neq('session_id', keepSid);
            if (delErr) throw new Error(delErr.message);
          },
          async deleteAllAuthorizedSessions(uid) {
            const { error: delErr } = await supabaseAdmin
              .from('owner_authorized_sessions')
              .delete()
              .eq('user_id', uid);
            if (delErr) throw new Error(delErr.message);
          },
        };
        const cleanupRes = await cleanupPinChangeSessions({
          repo: sessionRepo,
          userId: ownerUserId,
          callerJwt,
          isRecovery: Boolean(is_recovery),
        });
        sessionCleanupComplete = cleanupRes.complete;
      }

      return createJsonResponse({
        success: true,
        session_cleanup_complete: sessionCleanupComplete,
        message: isFirstTimeSetup ? 'Owner PIN successfully initialized' : 'Owner PIN successfully updated',
      });
    }

    const webAuthnRepo: WebAuthnRepository = {
      async isLockedOut(userId) {
        const { data: config } = await supabaseAdmin
          .from('owner_security_config')
          .select('locked_until')
          .eq('user_id', userId)
          .maybeSingle();

        if (config?.locked_until && new Date(config.locked_until).getTime() > Date.now()) {
          return {
            locked: true,
            lockedUntil: config.locked_until,
            remainingSeconds: Math.ceil(
              (new Date(config.locked_until).getTime() - Date.now()) / 1000
            ),
          };
        }
        return { locked: false };
      },

      async reserveAuthAttempt() {
        const { data: reservation, error: rpcErr } = await supabaseAdmin.rpc('reserve_pin_attempt');
        if (rpcErr || !reservation || !reservation.allowed) {
          return {
            allowed: false,
            error: reservation?.error,
            lockedUntil: reservation?.locked_until,
            remainingSeconds: reservation?.remaining_seconds,
          };
        }
        return { allowed: true };
      },

      async resetAuthAttempts() {
        const { error: resetErr } = await supabaseAdmin.rpc('reset_pin_attempts');
        if (resetErr) {
          throw new Error('Failed to reset authentication attempts');
        }
      },

      async listPasskeysForRpId(userId, rpId) {
        const { data, error: queryErr } = await supabaseAdmin
          .from('owner_passkeys')
          .select('id, credential_id, public_key, counter, transports, rp_id')
          .eq('user_id', userId)
          .eq('rp_id', rpId);

        if (queryErr) {
          throw new Error(queryErr.message);
        }
        return (data || []).map((p) => ({
          id: p.id,
          credential_id: p.credential_id,
          public_key: p.public_key,
          counter: Number(p.counter || 0),
          transports: Array.isArray(p.transports) ? p.transports : [],
          rp_id: p.rp_id || 'localhost',
        }));
      },

      async findPasskeyByCredentialId(userId, credentialId) {
        const { data, error: queryErr } = await supabaseAdmin
          .from('owner_passkeys')
          .select('id, credential_id, public_key, counter, transports, rp_id')
          .eq('user_id', userId)
          .eq('credential_id', credentialId)
          .maybeSingle();

        if (queryErr || !data) return null;
        return {
          id: data.id,
          credential_id: data.credential_id,
          public_key: data.public_key,
          counter: Number(data.counter || 0),
          transports: Array.isArray(data.transports) ? data.transports : [],
          rp_id: data.rp_id || 'localhost',
        };
      },

      async insertChallenge(input) {
        const { data, error: insertErr } = await supabaseAdmin
          .from('owner_webauthn_challenges')
          .insert({
            user_id: input.userId,
            session_id: input.sessionId,
            purpose: input.purpose,
            challenge: input.challenge,
            origin: input.origin,
            rp_id: input.rpId,
            expires_at: input.expiresAt,
          })
          .select('id')
          .single();

        if (insertErr || !data?.id) {
          throw new Error(insertErr?.message || 'Failed to insert WebAuthn challenge');
        }
        return { id: data.id };
      },

      async consumeChallenge(input) {
        const { data, error: consumeErr } = await supabaseAdmin.rpc(
          'consume_webauthn_challenge',
          {
            p_challenge_id: input.challengeId,
            p_user_id: input.userId,
            p_purpose: input.purpose,
            p_session_id: input.sessionId,
          }
        );

        if (consumeErr || !data) {
          throw new Error(consumeErr?.message || 'Failed to consume WebAuthn challenge');
        }
        return data as ConsumeChallengeResult;
      },

      async cleanupExpiredChallenges() {
        const { data, error: cleanupErr } = await supabaseAdmin.rpc(
          'cleanup_expired_webauthn_challenges'
        );
        if (cleanupErr) {
          throw new Error(cleanupErr.message);
        }
        return typeof data === 'number' ? data : 0;
      },

      async insertPasskey(input) {
        const { error: insertErr } = await supabaseAdmin.from('owner_passkeys').insert({
          user_id: input.userId,
          credential_id: input.credentialId,
          public_key: input.publicKey,
          counter: input.counter,
          device_label: input.deviceLabel,
          transports: input.transports,
          rp_id: input.rpId,
          origin: input.origin,
        });

        if (insertErr) {
          throw new Error(insertErr.message);
        }
      },

      async verifyAndUpdateCounter(credentialId, newCounter) {
        const { data, error: counterErr } = await supabaseAdmin.rpc(
          'verify_and_update_passkey_counter',
          {
            p_credential_id: credentialId,
            p_new_counter: newCounter,
          }
        );
        if (counterErr || !data?.valid) {
          return {
            valid: false,
            error: data?.error || counterErr?.message || 'Passkey counter verification failed',
          };
        }
        return { valid: true };
      },
    };

    const webAuthnCrypto: WebAuthnCryptoAdapter = {
      async generateRegistrationOptions(params) {
        const options = await generateRegistrationOptions({
          rpName: params.rpName,
          rpID: params.rpID,
          userName: params.userName,
          userID: params.userID,
          userDisplayName: params.userDisplayName,
          attestationType: 'none',
          excludeCredentials: params.excludeCredentials.map((c) => ({
            id: c.id,
            transports: c.transports as AuthenticatorTransportFuture[],
          })),
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            residentKey: 'preferred',
            userVerification: 'required',
          },
          supportedAlgorithmIDs: [-7, -257],
          timeout: 60000,
        });
        return {
          challenge: options.challenge,
          rp: { id: params.rpID, name: options.rp.name },
          user: options.user,
          pubKeyCredParams: options.pubKeyCredParams,
          excludeCredentials: options.excludeCredentials,
          authenticatorSelection: options.authenticatorSelection,
          timeout: options.timeout,
        };
      },

      async verifyRegistrationResponse(params) {
        const verification = await verifyRegistrationResponse({
          response: params.response as Parameters<typeof verifyRegistrationResponse>[0]['response'],
          expectedChallenge: params.expectedChallenge,
          expectedOrigin: params.expectedOrigin,
          expectedRPID: params.expectedRPID,
          requireUserVerification: params.requireUserVerification,
        });

        if (!verification.verified || !verification.registrationInfo) {
          return { verified: false };
        }

        const { credential } = verification.registrationInfo;
        return {
          verified: true,
          credential: {
            id: credential.id,
            publicKeyBase64Url: isoBase64URL.fromBuffer(credential.publicKey),
            counter: credential.counter,
            transports: credential.transports,
          },
        };
      },

      async generateAuthenticationOptions(params) {
        const options = await generateAuthenticationOptions({
          rpID: params.rpID,
          allowCredentials: params.allowCredentials.map((c) => ({
            id: c.id,
            transports: c.transports as AuthenticatorTransportFuture[],
          })),
          userVerification: 'required',
          timeout: 60000,
        });
        return {
          challenge: options.challenge,
          rpId: params.rpID,
          allowCredentials: options.allowCredentials,
          userVerification: options.userVerification,
          timeout: options.timeout,
        };
      },

      async verifyAuthenticationResponse(params) {
        const publicKeyBytes = extractCredentialPublicKeyBytes(params.storedCredential.publicKeyStored);
        const verification = await verifyAuthenticationResponse({
          response: params.response as Parameters<typeof verifyAuthenticationResponse>[0]['response'],
          expectedChallenge: params.expectedChallenge,
          expectedOrigin: params.expectedOrigin,
          expectedRPID: params.expectedRPID,
          requireUserVerification: params.requireUserVerification,
          credential: {
            id: params.storedCredential.id,
            publicKey: publicKeyBytes,
            counter: params.storedCredential.counter,
            transports: (params.storedCredential.transports?.length
              ? params.storedCredential.transports
              : undefined) as AuthenticatorTransportFuture[] | undefined,
          },
        });
        return {
          verified: verification.verified,
          newCounter: verification.authenticationInfo.newCounter,
        };
      },
    };

    // ==========================================================================
    // ACTION 4: webauthn-challenge (Dedicated Session-Bound Challenge Generator)
    // ==========================================================================
    if (action === 'webauthn-challenge') {
      const originConfig = requireAllowedOrigin();
      const purpose = body.purpose === 'registration' ? 'registration' : 'authentication';
      let ownerUserId: string;
      let sessionId: string | null = null;

      if (purpose === 'registration') {
        const caller = await authenticateOwnerCaller({ requireAuthorizedSession: true });
        ownerUserId = caller.userId;
        sessionId = caller.sessionId;
      } else {
        ownerUserId = await resolveOwnerUserId();
      }

      const result = await issueWebAuthnChallenge({
        repo: webAuthnRepo,
        crypto: webAuthnCrypto,
        purpose,
        ownerUserId,
        ownerEmail,
        sessionId,
        originConfig,
      });

      return createJsonResponse(result.body, result.status);
    }

    // ==========================================================================
    // ACTION 5: webauthn-verify-registration (Register Multi-Device Passkey)
    // ==========================================================================
    if (action === 'webauthn-verify-registration') {
      const caller = await authenticateOwnerCaller({ requireAuthorizedSession: true });
      const originConfig = requireAllowedOrigin();

      const result = await completePasskeyRegistration({
        repo: webAuthnRepo,
        crypto: webAuthnCrypto,
        userId: caller.userId,
        sessionId: caller.sessionId,
        originConfig,
        challengeId: typeof body.challenge_id === 'string' ? body.challenge_id : null,
        credential: body.credential,
        deviceLabel: typeof body.device_label === 'string' ? body.device_label : undefined,
      });

      return createJsonResponse(result.body, result.status);
    }

    // ==========================================================================
    // ACTION 6: webauthn-verify-auth (Biometric Passkey Authentication with Rate Limiting)
    // ==========================================================================
    if (action === 'webauthn-verify-auth') {
      const originConfig = requireAllowedOrigin();
      const ownerUserId = await resolveOwnerUserId();

      const result = await completePasskeyAuthentication({
        repo: webAuthnRepo,
        crypto: webAuthnCrypto,
        ownerUserId,
        originConfig,
        challengeId: typeof body.challenge_id === 'string' ? body.challenge_id : null,
        credential: body.credential,
      });

      if (result.status !== 200) {
        return createJsonResponse(result.body, result.status);
      }

      // Issue authenticated session after cryptographic passkey verification
      const session = await issueOwnerSession('passkey', body.device_metadata);
      return createJsonResponse({ success: true, session });
    }

    // ==========================================================================
    // ACTION 7: remove-passkey (Passkey Removal by Owner)
    // ==========================================================================
    if (action === 'remove-passkey') {
      const { userId } = await authenticateOwnerCaller();
      const credentialId = String(body.credential_id || '').trim();

      if (!credentialId) {
        return createErrorResponse('Missing credential_id', 400);
      }

      const { error: delErr } = await supabaseAdmin
        .from('owner_passkeys')
        .delete()
        .eq('user_id', userId)
        .eq('credential_id', credentialId);

      if (delErr) {
        logEdgeDiagnostic('error', 'auth-gate', 'auth.passkey.delete_failed', undefined, delErr);
        return createErrorResponse('Failed to remove passkey', 500);
      }

      return createJsonResponse({ success: true, message: 'Passkey removed successfully' });
    }

    // ==========================================================================
    // ACTION 8: revoke-session (Manual Lock / Sign Out with Timestamp Epoch)
    // ==========================================================================
    if (action === 'revoke-session') {
      const { userId, jwt, sessionId } = await authenticateOwnerCaller();

      // Capture device attribution BEFORE session cleanup removes owner_authorized_sessions row
      let preRevokeDeviceId: string | null = null;
      let preRevokeDeviceName = 'Unknown device';
      if (sessionId) {
        try {
          const { data: attrRows } = await supabaseAdmin.rpc('resolve_chronicle_device_attribution', {
            p_user_id: userId,
            p_session_id: sessionId,
          });
          const firstRow = Array.isArray(attrRows) ? attrRows[0] : attrRows;
          if (firstRow && typeof firstRow === 'object') {
            preRevokeDeviceId = (firstRow as { resolved_device_id?: string | null }).resolved_device_id ?? null;
            preRevokeDeviceName =
              (firstRow as { resolved_device_name?: string | null }).resolved_device_name || 'Unknown device';
          }
        } catch {
          // Best-effort attribution; fallback remains 'Unknown device'
        }
      }

      const sessionRepo: SessionRevocationRepository = {
        async updateSecurityEpoch(uid) {
          const { error: epochErr } = await supabaseAdmin
            .from('owner_security_config')
            .update({ updated_at: new Date().toISOString() })
            .eq('user_id', uid);
          if (epochErr) throw new Error(epochErr.message);
        },
        async adminSignOut(token, sc) {
          const { error: signOutErr } = await supabaseAdmin.auth.admin.signOut(token, sc);
          if (signOutErr) throw new Error(signOutErr.message);
        },
        async deleteAuthorizedSession(sid) {
          const { error: delErr } = await supabaseAdmin
            .from('owner_authorized_sessions')
            .delete()
            .eq('session_id', sid);
          if (delErr) throw new Error(delErr.message);
        },
        async deleteOtherAuthorizedSessions(uid, keepSid) {
          const { error: delErr } = await supabaseAdmin
            .from('owner_authorized_sessions')
            .delete()
            .eq('user_id', uid)
            .neq('session_id', keepSid);
          if (delErr) throw new Error(delErr.message);
        },
        async deleteAllAuthorizedSessions(uid) {
          const { error: delErr } = await supabaseAdmin
            .from('owner_authorized_sessions')
            .delete()
            .eq('user_id', uid);
          if (delErr) throw new Error(delErr.message);
        },
      };

      const result = await executeSessionRevocation({
        repo: sessionRepo,
        userId,
        jwt,
        scope: body.scope,
      });

      if (result.status === 200) {
        const revScope = result.body.scope;
        const eventType =
          revScope === 'global'
            ? 'ALL_SESSIONS_REVOKED'
            : revScope === 'others'
              ? 'OTHER_SESSIONS_REVOKED'
              : 'SIGNED_OUT';
        const resourceTitle =
          revScope === 'global'
            ? 'All workspace sessions'
            : revScope === 'others'
              ? 'Other workspace sessions'
              : 'Current session';

        await recordAuthGateChronicleEvent({
          userId,
          eventType,
          resourceType: 'session',
          resourceId: sessionId,
          resourceTitle,
          sessionId,
          deviceId: preRevokeDeviceId,
          deviceNameSnapshot: preRevokeDeviceName,
        });
      }

      return createJsonResponse(result.body, result.status);
    }

    // ==========================================================================
    // ACTION 9: verify-session (Read-Only Server-Side Session & Owner Verification)
    // ==========================================================================
    if (action === 'verify-session') {
      const authHeader = req.headers.get('Authorization');
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return createErrorResponse('Unauthorized: Authentication required', 401, {
          valid: false,
          status: 'unauthenticated',
          code: 'UNAUTHORIZED',
        });
      }

      const jwt = authHeader.replace('Bearer ', '').trim();
      const { data: { user }, error: userErr } = await supabaseAdmin.auth.getUser(jwt);

      if (userErr || !user) {
        const msg = (userErr?.message || '').toLowerCase();
        const isExpired = msg.includes('expired') || msg.includes('jwt expired');
        const isRevoked =
          msg.includes('session') ||
          msg.includes('does not exist') ||
          msg.includes('revoked');

        return createErrorResponse(
          isRevoked
            ? 'Session has been revoked'
            : isExpired
            ? 'Access token expired'
            : 'Unauthorized: Invalid or expired session',
          401,
          {
            valid: false,
            status: isRevoked ? 'revoked' : isExpired ? 'expired' : 'invalid',
            code: isRevoked ? 'SESSION_REVOKED' : isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
          }
        );
      }

      const ownerUserId = await resolveOwnerUserId();
      if (user.id !== ownerUserId || user.email !== ownerEmail) {
        return createErrorResponse('Forbidden: Unauthorized owner identity', 403, {
          valid: false,
          status: 'unauthorized_owner',
          code: 'OWNER_AUTH_FAILED',
        });
      }

      const claims = extractValidatedJwtClaims(jwt, { requireSessionId: true });
      const sessionId = claims.ok ? claims.sessionId : null;

      if (!sessionId) {
        return createErrorResponse('Unauthorized: Missing workspace session identifier', 401, {
          valid: false,
          status: 'revoked',
          code: 'SESSION_REVOKED',
        });
      }

      const { data: config, error: cfgErr } = await supabaseAdmin
        .from('owner_security_config')
        .select('pin_hash, recovery_in_progress')
        .eq('user_id', ownerUserId)
        .maybeSingle();

      if (cfgErr) {
        return createErrorResponse('Temporary verification error', 503, {
          valid: false,
          status: 'unavailable',
          code: 'VERIFICATION_UNAVAILABLE',
        });
      }

      if (!config?.pin_hash) {
        return createErrorResponse('Owner PIN is not configured', 403, {
          valid: false,
          status: 'recovery_required',
          code: 'PIN_NOT_CONFIGURED',
        });
      }

      if (config.recovery_in_progress) {
        return createErrorResponse('Account recovery is in progress', 403, {
          valid: false,
          status: 'recovery_required',
          code: 'RECOVERY_IN_PROGRESS',
        });
      }

      const { data: authSess, error: sessErr } = await supabaseAdmin
        .from('owner_authorized_sessions')
        .select('session_id')
        .eq('session_id', sessionId)
        .eq('user_id', ownerUserId)
        .maybeSingle();

      if (sessErr) {
        return createErrorResponse('Temporary verification error', 503, {
          valid: false,
          status: 'unavailable',
          code: 'VERIFICATION_UNAVAILABLE',
        });
      }

      if (!authSess?.session_id) {
        return createErrorResponse(
          'Your session has ended. Please sign in again.',
          401,
          {
            valid: false,
            status: 'revoked',
            code: 'SESSION_REVOKED',
          }
        );
      }

      // Best-effort throttled last_active_at / last_seen_at update (never invalidates session)
      await recordThrottledSessionActivity({
        repo: deviceRepo,
        userId: ownerUserId,
        sessionId,
        metadata: body.device_metadata,
      });

      return createJsonResponse({
        success: true,
        valid: true,
        status: 'authorized',
        session_id: sessionId,
      });
    }

    // ==========================================================================
    // ACTION 10: list-devices (List Registered Devices & Authorized Sessions)
    // ==========================================================================
    if (action === 'list-devices') {
      const caller = await authenticateOwnerCaller({ requireAuthorizedSession: true });
      const result = await executeListDevicesAndSessions({
        repo: deviceRepo,
        userId: caller.userId,
        currentSessionId: caller.sessionId,
      });
      return createJsonResponse(result.body, result.status);
    }

    // ==========================================================================
    // ACTION 11: register-device (Register New Device & Associate Current Session)
    // ==========================================================================
    if (action === 'register-device') {
      const caller = await authenticateOwnerCaller({ requireAuthorizedSession: true });
      const result = await executeRegisterDevice({
        repo: deviceRepo,
        userId: caller.userId,
        sessionId: caller.sessionId,
        deviceName: body.device_name,
        metadata: body.device_metadata,
      });
      if (
        result.status === 200 &&
        result.body.device_registered &&
        !result.body.idempotent &&
        result.body.device &&
        typeof result.body.device === 'object'
      ) {
        const dev = result.body.device as { id: string; device_name: string };
        await recordAuthGateChronicleEvent({
          userId: caller.userId,
          eventType: 'DEVICE_REGISTERED',
          resourceType: 'device',
          resourceId: dev.id,
          resourceTitle: dev.device_name,
          sessionId: caller.sessionId,
          deviceId: dev.id,
          deviceNameSnapshot: dev.device_name,
        });
      }
      return createJsonResponse(result.body, result.status);
    }

    // ==========================================================================
    // ACTION 12: assign-device-session (Assign Current Session to Existing Device)
    // ==========================================================================
    if (action === 'assign-device-session') {
      const caller = await authenticateOwnerCaller({ requireAuthorizedSession: true });
      const result = await executeAssignSessionToDevice({
        repo: deviceRepo,
        userId: caller.userId,
        sessionId: caller.sessionId,
        deviceId: body.device_id,
        metadata: body.device_metadata,
      });
      return createJsonResponse(result.body, result.status);
    }

    // ==========================================================================
    // ACTION 13: rename-device (Rename Registered Device)
    // ==========================================================================
    if (action === 'rename-device') {
      const caller = await authenticateOwnerCaller({ requireAuthorizedSession: true });
      const previousDevice =
        typeof body.device_id === 'string'
          ? await deviceRepo.findDeviceById(caller.userId, body.device_id)
          : null;
      const result = await executeRenameDevice({
        repo: deviceRepo,
        userId: caller.userId,
        deviceId: body.device_id,
        deviceName: body.device_name,
      });
      if (
        result.status === 200 &&
        result.body.device &&
        typeof result.body.device === 'object'
      ) {
        const dev = result.body.device as { id: string; device_name: string };
        if (!previousDevice || previousDevice.device_name !== dev.device_name) {
          await recordAuthGateChronicleEvent({
            userId: caller.userId,
            eventType: 'DEVICE_RENAMED',
            resourceType: 'device',
            resourceId: dev.id,
            resourceTitle: dev.device_name,
            sessionId: caller.sessionId,
          });
        }
      }
      return createJsonResponse(result.body, result.status);
    }

    // ==========================================================================
    // ACTION 14: archive-device (Archive Device with No Remaining Sessions)
    // ==========================================================================
    if (action === 'archive-device') {
      const caller = await authenticateOwnerCaller({ requireAuthorizedSession: true });
      const result = await executeArchiveDevice({
        repo: deviceRepo,
        userId: caller.userId,
        deviceId: body.device_id,
      });
      return createJsonResponse(result.body, result.status);
    }

    // ==========================================================================
    // ACTION 15: restore-device (Restore Archived Device)
    // ==========================================================================
    if (action === 'restore-device') {
      const caller = await authenticateOwnerCaller({ requireAuthorizedSession: true });
      const result = await executeRestoreDevice({
        repo: deviceRepo,
        userId: caller.userId,
        deviceId: body.device_id,
      });
      return createJsonResponse(result.body, result.status);
    }

    return createErrorResponse(`Unknown authentication action: ${action}`, 404);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Authentication processing error';
    const hasStatusCode = err && typeof err === 'object' && 'statusCode' in err && typeof (err as { statusCode: number }).statusCode === 'number';
    const hasErrorCode = err && typeof err === 'object' && 'errorCode' in err && typeof (err as { errorCode: string }).errorCode === 'string';
    const statusCode = hasStatusCode
      ? (err as { statusCode: number }).statusCode
      : (message.toLowerCase().includes('unauthorized') || message.toLowerCase().includes('auth session missing') ? 401 : message.toLowerCase().includes('forbidden') ? 403 : 500);
    const code = hasErrorCode
      ? (err as { errorCode: string }).errorCode
      : err instanceof WebAuthnConfigError
      ? 'WEBAUTHN_CONFIG_ERROR'
      : statusCode === 401
      ? 'UNAUTHORIZED'
      : statusCode === 403
      ? 'FORBIDDEN'
      : 'SERVER_ERROR';

    if (statusCode >= 500) {
      logEdgeDiagnostic('error', 'auth-gate', 'auth.request.unhandled_exception', { status_code: statusCode, error_category: code }, err);
    } else {
      logEdgeDiagnostic('warn', 'auth-gate', 'auth.request.client_rejected', { status_code: statusCode, error_category: code });
    }

    return createErrorResponse(message, statusCode, { code });
  }
});
