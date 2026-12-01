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
import {
  buildTrustedWebAuthnAllowlist,
  isLocalSupabaseEnvironment,
  parseStoredChallengePayload,
  resolveRequestOriginConfig,
  serializeChallengePayload,
  WebAuthnConfigError,
} from './webauthnConfig.ts';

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
      console.error('[auth-gate] Missing critical environment variables');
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
    async function authenticateOwnerCaller(): Promise<{ userId: string; jwt: string }> {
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

      return { userId: user.id, jwt };
    }

    // Helper: Mint genuine Supabase session for owner and register in owner_authorized_sessions
    async function issueOwnerSession(authMethod: 'pin' | 'passkey' = 'pin'): Promise<{ access_token: string; refresh_token: string; expires_in: number; expires_at?: number }> {
      const { data: linkData, error: linkErr } = await supabaseAdmin.auth.admin.generateLink({
        type: 'magiclink',
        email: ownerEmail,
      });

      if (linkErr || !linkData?.properties?.hashed_token) {
        console.error('[auth-gate] Failed to generate magiclink token');
        throw new Error('Failed to generate secure authentication link');
      }

      // Verify OTP hash through separate anon auth client to mint valid user session tokens
      const { data: sessionData, error: verifyErr } = await supabaseAuth.auth.verifyOtp({
        token_hash: linkData.properties.hashed_token,
        type: 'email',
      });

      if (verifyErr || !sessionData?.session) {
        console.error('[auth-gate] Failed to mint session from token hash');
        throw new Error('Failed to establish authenticated session');
      }

      // Register individual session_id into owner_authorized_sessions
      try {
        const parts = sessionData.session.access_token.split('.');
        if (parts.length >= 2) {
          const payload = JSON.parse(atob(parts[1]));
          const sessionId = payload.session_id;
          if (sessionId) {
            await supabaseAdmin.from('owner_authorized_sessions').upsert({
              session_id: sessionId,
              user_id: sessionData.session.user.id,
              auth_method: authMethod,
              created_at: new Date().toISOString(),
            });
          }
        }
      } catch (authSessErr) {
        console.warn('[auth-gate] Notice: failed to register authorized session:', authSessErr);
      }

      return {
        access_token: sessionData.session.access_token,
        refresh_token: sessionData.session.refresh_token,
        expires_in: sessionData.session.expires_in,
        expires_at: sessionData.session.expires_at,
      };
    }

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
        console.error('[auth-gate] Failed to set recovery state');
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
      const pin = String(body.pin || '').trim();

      if (!/^\d{6}$/.test(pin)) {
        return createErrorResponse('PIN must be exactly 6 numeric digits', 400);
      }

      // 1. Atomically reserve attempt and enforce lockout
      const { data: reservation, error: rpcErr } = await supabaseAdmin.rpc('reserve_pin_attempt');
      if (rpcErr || !reservation) {
        console.error('[auth-gate] reserve_pin_attempt RPC failed');
        return createErrorResponse('Failed to process PIN attempt', 500);
      }

      if (!reservation.allowed) {
        return createErrorResponse(
          reservation.error || 'Account is temporarily locked due to failed attempts',
          429,
          {
            locked_until: reservation.locked_until,
            remaining_seconds: reservation.remaining_seconds,
          }
        );
      }

      const pinHash = reservation.pin_hash;
      if (!pinHash) {
        return createErrorResponse('Owner PIN has not been initialized', 400);
      }

      // 2. Validate PIN against bcrypt hash
      const isMatch = bcrypt.compareSync(pin, pinHash);

      if (!isMatch) {
        return createErrorResponse('Incorrect PIN', 401, {
          remaining_attempts: reservation.remaining_attempts,
          locked_until: reservation.locked_until,
        });
      }

      // 3. Reset failed attempts atomically on success
      await supabaseAdmin.rpc('reset_pin_attempts');

      // 4. Issue authenticated session
      const session = await issueOwnerSession('pin');
      return createJsonResponse({ success: true, session });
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
        try {
          const parts = authResult.jwt.split('.');
          if (parts.length >= 2) {
            const payload = JSON.parse(atob(parts[1]));
            const tokenIatMs = (payload.iat || 0) * 1000;
            const recoveryReqMs = new Date(config.recovery_requested_at).getTime();

            // Allow 10s clock drift; reject any pre-existing or old session
            if (tokenIatMs < recoveryReqMs - 10000) {
              return createErrorResponse(
                'This session was issued before the recovery request. Please click the fresh verification link in your email.',
                401
              );
            }
          }
        } catch {
          console.warn('[auth-gate] Failed to parse JWT payload for iat verification');
        }

        callerJwt = authResult.jwt;
      } else {
        // Authenticated PIN change in Settings requires verifying CURRENT PIN first!
        if (!current_pin || !bcrypt.compareSync(String(current_pin).trim(), config.pin_hash)) {
          return createErrorResponse('Current PIN is incorrect', 401);
        }
        const authResult = await authenticateOwnerCaller();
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
        console.error('[auth-gate] Failed to persist PIN configuration');
        return createErrorResponse('Failed to persist PIN configuration', 500);
      }

      // Revoke all previous sessions on other devices after PIN reset or initial setup
      if (callerJwt && (is_recovery || !isFirstTimeSetup)) {
        try {
          await supabaseAdmin.auth.admin.signOut(callerJwt, 'others');
        } catch (revokeErr) {
          console.warn('[auth-gate] Notice: session signout others:', revokeErr);
        }
      }

      return createJsonResponse({
        success: true,
        message: isFirstTimeSetup ? 'Owner PIN successfully initialized' : 'Owner PIN successfully updated',
      });
    }

    // ==========================================================================
    // ACTION 4: webauthn-challenge (Domain-Aware, Rate-Limited Challenge Generator)
    // ==========================================================================
    if (action === 'webauthn-challenge') {
      const originConfig = requireAllowedOrigin();
      const purpose = body.purpose === 'registration' ? 'registration' : 'authentication';
      const ownerUserId = purpose === 'registration'
        ? (await authenticateOwnerCaller()).userId
        : await resolveOwnerUserId();

      // Enforce rate limiting: Reject challenge generation if account is currently locked out
      const { data: config } = await supabaseAdmin
        .from('owner_security_config')
        .select('locked_until')
        .eq('user_id', ownerUserId)
        .maybeSingle();

      if (config?.locked_until && new Date(config.locked_until).getTime() > Date.now()) {
        const remainingSeconds = Math.ceil((new Date(config.locked_until).getTime() - Date.now()) / 1000);
        return createErrorResponse('Account is locked. Cannot issue challenge.', 429, {
          locked_until: config.locked_until,
          remaining_seconds: remainingSeconds,
        });
      }

      const { data: domainPasskeys, error: passkeysErr } = await supabaseAdmin
        .from('owner_passkeys')
        .select('credential_id, transports')
        .eq('user_id', ownerUserId)
        .eq('rp_id', originConfig.rpId);

      if (passkeysErr) {
        console.error('[auth-gate] Failed to query passkeys for RP ID:', originConfig.rpId);
        return createErrorResponse('Failed to query registered passkeys', 500);
      }

      const expiresAt = new Date(Date.now() + 2 * 60 * 1000).toISOString(); // 2-minute TTL

      if (purpose === 'registration') {
        const options = await generateRegistrationOptions({
          rpName: 'The Second Brain',
          rpID: originConfig.rpId,
          userName: ownerEmail,
          userID: new TextEncoder().encode(ownerUserId),
          userDisplayName: 'Renish',
          attestationType: 'none',
          excludeCredentials: (domainPasskeys || []).map((p) => ({
            id: p.credential_id,
            transports: (Array.isArray(p.transports) && p.transports.length > 0
              ? p.transports
              : ['internal']) as AuthenticatorTransportFuture[],
          })),
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            residentKey: 'preferred',
            userVerification: 'required',
          },
          supportedAlgorithmIDs: [-7, -257],
          timeout: 60000,
        });

        const { error: storeErr } = await supabaseAdmin
          .from('owner_security_config')
          .update({
            current_challenge: serializeChallengePayload({
              challenge: options.challenge,
              origin: originConfig.origin,
              rpId: originConfig.rpId,
              purpose: 'registration',
            }),
            challenge_expires_at: expiresAt,
          })
          .eq('user_id', ownerUserId);

        if (storeErr) {
          console.error('[auth-gate] Failed to store WebAuthn registration challenge');
          return createErrorResponse('Failed to generate challenge', 500);
        }

        return createJsonResponse({
          success: true,
          purpose: 'registration',
          challenge: options.challenge,
          rp: { id: originConfig.rpId, name: options.rp.name },
          user: options.user,
          pubKeyCredParams: options.pubKeyCredParams,
          excludeCredentials: options.excludeCredentials ?? [],
          authenticatorSelection: options.authenticatorSelection,
          timeout: options.timeout,
        });
      }

      // Authentication challenge: require at least one passkey registered for this RP ID
      if (!domainPasskeys || domainPasskeys.length === 0) {
        return createErrorResponse(
          `No passkey is registered for "${originConfig.rpId}". Please unlock with your 6-digit PIN and register a passkey in Settings.`,
          400,
          { code: 'NO_COMPATIBLE_PASSKEY', rp_id: originConfig.rpId }
        );
      }

      const options = await generateAuthenticationOptions({
        rpID: originConfig.rpId,
        allowCredentials: domainPasskeys.map((p) => ({
          id: p.credential_id,
          transports: (Array.isArray(p.transports) && p.transports.length > 0
            ? p.transports
            : ['internal']) as AuthenticatorTransportFuture[],
        })),
        userVerification: 'required',
        timeout: 60000,
      });

      const { error: storeErr } = await supabaseAdmin
        .from('owner_security_config')
        .update({
          current_challenge: serializeChallengePayload({
            challenge: options.challenge,
            origin: originConfig.origin,
            rpId: originConfig.rpId,
            purpose: 'authentication',
          }),
          challenge_expires_at: expiresAt,
        })
        .eq('user_id', ownerUserId);

      if (storeErr) {
        console.error('[auth-gate] Failed to store WebAuthn authentication challenge');
        return createErrorResponse('Failed to generate challenge', 500);
      }

      return createJsonResponse({
        success: true,
        purpose: 'authentication',
        challenge: options.challenge,
        rp: { id: originConfig.rpId, name: 'The Second Brain' },
        rpId: originConfig.rpId,
        allowCredentials: options.allowCredentials ?? [],
        userVerification: options.userVerification,
        timeout: options.timeout,
        user: { id: '', name: ownerEmail, displayName: 'Renish' },
      });
    }

    // ==========================================================================
    // ACTION 5: webauthn-verify-registration (Register Multi-Device Passkey)
    // ==========================================================================
    if (action === 'webauthn-verify-registration') {
      const { userId } = await authenticateOwnerCaller();
      const originConfig = requireAllowedOrigin();
      const { credential, device_label } = body;

      if (
        !credential?.id ||
        !credential?.rawId ||
        !credential?.response?.clientDataJSON ||
        !credential?.response?.attestationObject ||
        !device_label
      ) {
        return createErrorResponse('Incomplete passkey registration payload', 400);
      }

      // 1. Atomically consume challenge in a single database update
      const { data: consumedChallengeRow, error: consumeErr } = await supabaseAdmin
        .from('owner_security_config')
        .update({ current_challenge: null, challenge_expires_at: null })
        .eq('user_id', userId)
        .not('current_challenge', 'is', null)
        .select('current_challenge, challenge_expires_at')
        .maybeSingle();

      if (consumeErr || !consumedChallengeRow?.current_challenge || !consumedChallengeRow?.challenge_expires_at) {
        return createErrorResponse('No active registration challenge found', 400);
      }

      if (new Date(consumedChallengeRow.challenge_expires_at).getTime() < Date.now()) {
        return createErrorResponse('Challenge expired. Please retry registration', 400);
      }

      const storedChallenge = parseStoredChallengePayload(consumedChallengeRow.current_challenge);
      if (!storedChallenge || storedChallenge.purpose !== 'registration') {
        return createErrorResponse('Invalid or mismatched registration challenge', 400);
      }

      if (storedChallenge.origin !== originConfig.origin || storedChallenge.rpId !== originConfig.rpId) {
        return createErrorResponse(
          `Domain mismatch: registration challenge was issued for "${storedChallenge.rpId}" (${storedChallenge.origin}) but submitted from "${originConfig.rpId}" (${originConfig.origin}).`,
          403,
          { code: 'RP_ID_MISMATCH' }
        );
      }

      // 2. Cryptographically verify WebAuthn registration response (origin, RP ID, challenge, UV)
      let verification;
      try {
        verification = await verifyRegistrationResponse({
          response: credential,
          expectedChallenge: storedChallenge.challenge,
          expectedOrigin: originConfig.origin,
          expectedRPID: originConfig.rpId,
          requireUserVerification: true,
        });
      } catch (verifyErr) {
        const errMsg = verifyErr instanceof Error ? verifyErr.message : 'Passkey registration verification failed';
        const isOriginOrRpMismatch =
          errMsg.toLowerCase().includes('origin') || errMsg.toLowerCase().includes('rp id');
        return createErrorResponse(errMsg, isOriginOrRpMismatch ? 403 : 400, {
          code: isOriginOrRpMismatch ? 'RP_ID_MISMATCH' : 'WEBAUTHN_VERIFICATION_FAILED',
        });
      }

      if (!verification.verified || !verification.registrationInfo) {
        return createErrorResponse('Passkey registration could not be verified', 400);
      }

      const { credential: verifiedCred } = verification.registrationInfo;
      const transports = verifiedCred.transports?.length
        ? verifiedCred.transports
        : Array.isArray(credential.response.transports) && credential.response.transports.length > 0
        ? credential.response.transports
        : ['internal'];

      // 3. Persist domain-scoped passkey in owner_passkeys
      const { error: insertErr } = await supabaseAdmin.from('owner_passkeys').insert({
        user_id: userId,
        credential_id: verifiedCred.id,
        public_key: isoBase64URL.fromBuffer(verifiedCred.publicKey),
        counter: verifiedCred.counter,
        device_label: String(device_label).trim(),
        transports,
        rp_id: originConfig.rpId,
        origin: originConfig.origin,
      });

      if (insertErr) {
        console.error('[auth-gate] Failed to insert passkey into owner_passkeys');
        return createErrorResponse('Failed to register passkey', 500);
      }

      return createJsonResponse({
        success: true,
        rp_id: originConfig.rpId,
        message: 'Passkey registered successfully',
      });
    }

    // ==========================================================================
    // ACTION 6: webauthn-verify-auth (Biometric Passkey Authentication with Rate Limiting)
    // ==========================================================================
    if (action === 'webauthn-verify-auth') {
      const originConfig = requireAllowedOrigin();
      const { credential } = body;

      if (
        !credential?.id ||
        !credential?.response?.clientDataJSON ||
        !credential?.response?.authenticatorData ||
        !credential?.response?.signature
      ) {
        return createErrorResponse('Incomplete passkey authentication payload', 400);
      }

      const ownerUserId = await resolveOwnerUserId();

      // 1. Rate-limiting check: Reserve attempt atomically
      const { data: reservation, error: rpcErr } = await supabaseAdmin.rpc('reserve_pin_attempt');
      if (rpcErr || !reservation || !reservation.allowed) {
        return createErrorResponse(
          reservation?.error || 'Account is temporarily locked due to too many failed attempts',
          429,
          {
            locked_until: reservation?.locked_until,
            remaining_seconds: reservation?.remaining_seconds,
          }
        );
      }

      // 2. Atomically consume challenge in a single database update
      const { data: consumedChallengeRow, error: consumeErr } = await supabaseAdmin
        .from('owner_security_config')
        .update({ current_challenge: null, challenge_expires_at: null })
        .eq('user_id', ownerUserId)
        .not('current_challenge', 'is', null)
        .select('current_challenge, challenge_expires_at')
        .maybeSingle();

      if (consumeErr || !consumedChallengeRow?.current_challenge || !consumedChallengeRow?.challenge_expires_at) {
        return createErrorResponse('No active authentication challenge found', 400);
      }

      if (new Date(consumedChallengeRow.challenge_expires_at).getTime() < Date.now()) {
        return createErrorResponse('Authentication challenge expired. Please retry', 400);
      }

      const storedChallenge = parseStoredChallengePayload(consumedChallengeRow.current_challenge);
      if (!storedChallenge || storedChallenge.purpose !== 'authentication') {
        return createErrorResponse('Invalid or mismatched authentication challenge', 400);
      }

      if (storedChallenge.origin !== originConfig.origin || storedChallenge.rpId !== originConfig.rpId) {
        return createErrorResponse(
          `Domain mismatch: authentication challenge was issued for "${storedChallenge.rpId}" (${storedChallenge.origin}) but submitted from "${originConfig.rpId}" (${originConfig.origin}).`,
          403,
          { code: 'RP_ID_MISMATCH' }
        );
      }

      // 3. Look up registered passkey and enforce RP ID compatibility
      const { data: passkey, error: passkeyLookupErr } = await supabaseAdmin
        .from('owner_passkeys')
        .select('id, credential_id, public_key, counter, transports, rp_id')
        .eq('user_id', ownerUserId)
        .eq('credential_id', credential.id)
        .maybeSingle();

      if (passkeyLookupErr || !passkey) {
        return createErrorResponse(
          `Passkey not recognized for "${originConfig.rpId}". Please unlock with your 6-digit PIN and register a passkey in Settings.`,
          401,
          { code: 'PASSKEY_NOT_FOUND' }
        );
      }

      if ((passkey.rp_id || 'localhost') !== originConfig.rpId) {
        return createErrorResponse(
          `Incompatible passkey: this credential belongs to "${passkey.rp_id || 'localhost'}" and cannot be used on "${originConfig.rpId}". Please unlock with your PIN and register a passkey in Settings for this domain.`,
          403,
          { code: 'RP_ID_MISMATCH' }
        );
      }

      // 4. Cryptographically verify WebAuthn assertion (signature, origin, RP ID, challenge, UV, counter)
      let verification;
      try {
        const publicKeyBytes = extractCredentialPublicKeyBytes(passkey.public_key);
        verification = await verifyAuthenticationResponse({
          response: credential,
          expectedChallenge: storedChallenge.challenge,
          expectedOrigin: originConfig.origin,
          expectedRPID: originConfig.rpId,
          requireUserVerification: true,
          credential: {
            id: passkey.credential_id,
            publicKey: publicKeyBytes,
            counter: Number(passkey.counter || 0),
            transports: (Array.isArray(passkey.transports) && passkey.transports.length > 0
              ? passkey.transports
              : undefined) as AuthenticatorTransportFuture[] | undefined,
          },
        });
      } catch (verifyErr) {
        const errMsg = verifyErr instanceof Error ? verifyErr.message : 'Passkey signature verification failed';
        const isOriginOrRpMismatch =
          errMsg.toLowerCase().includes('origin') || errMsg.toLowerCase().includes('rp id');
        return createErrorResponse(errMsg, isOriginOrRpMismatch ? 403 : 401, {
          code: isOriginOrRpMismatch ? 'RP_ID_MISMATCH' : 'WEBAUTHN_VERIFICATION_FAILED',
        });
      }

      if (!verification.verified) {
        return createErrorResponse('Passkey signature verification failed', 401);
      }

      // 5. Persist updated signature counter and last_used_at atomically
      const { data: counterResult, error: counterErr } = await supabaseAdmin.rpc('verify_and_update_passkey_counter', {
        p_credential_id: passkey.credential_id,
        p_new_counter: verification.authenticationInfo.newCounter,
      });

      if (counterErr || !counterResult?.valid) {
        return createErrorResponse(counterResult?.error || 'Passkey counter verification failed', 401);
      }

      // Reset attempts on successful biometric verification
      await supabaseAdmin.rpc('reset_pin_attempts');

      // 6. Issue authenticated session
      const session = await issueOwnerSession('passkey');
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
        console.error('[auth-gate] Failed to delete passkey');
        return createErrorResponse('Failed to remove passkey', 500);
      }

      return createJsonResponse({ success: true, message: 'Passkey removed successfully' });
    }

    // ==========================================================================
    // ACTION 8: revoke-session (Manual Lock / Sign Out with Timestamp Epoch)
    // ==========================================================================
    if (action === 'revoke-session') {
      const { userId, jwt } = await authenticateOwnerCaller();
      const scope = (body.scope as 'local' | 'others' | 'global') || 'local';

      // Only advance global updated_at epoch timestamp when revoking globally or others
      if (scope === 'global' || scope === 'others') {
        await supabaseAdmin
          .from('owner_security_config')
          .update({ updated_at: new Date().toISOString() })
          .eq('user_id', userId);
      }

      try {
        await supabaseAdmin.auth.admin.signOut(jwt, scope);
      } catch (err) {
        console.warn('[auth-gate] Session signout notice:', err);
      }

      // Clean up owner_authorized_sessions according to revocation scope
      try {
        const parts = jwt.split('.');
        if (parts.length >= 2) {
          const payload = JSON.parse(atob(parts[1]));
          const sessionId = payload.session_id;
          if (scope === 'local' && sessionId) {
            await supabaseAdmin.from('owner_authorized_sessions').delete().eq('session_id', sessionId);
          } else if (scope === 'others' && sessionId) {
            await supabaseAdmin.from('owner_authorized_sessions').delete().eq('user_id', userId).neq('session_id', sessionId);
          } else if (scope === 'global') {
            await supabaseAdmin.from('owner_authorized_sessions').delete().eq('user_id', userId);
          }
        }
      } catch (authSessErr) {
        console.warn('[auth-gate] Session table cleanup notice:', authSessErr);
      }

      return createJsonResponse({ success: true, message: 'Session revoked successfully' });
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
      console.error('[auth-gate] Unhandled exception:', message);
    } else {
      console.warn(`[auth-gate] Client authentication rejection (${statusCode}):`, message);
    }

    return createErrorResponse(message, statusCode, { code });
  }
});
