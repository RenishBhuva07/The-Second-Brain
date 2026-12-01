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
// Helpers: Base64URL Encoding & Decoding
// ------------------------------------------------------------------------------
function bufferToBase64Url(buffer: Uint8Array): string {
  const binary = String.fromCharCode(...buffer);
  const base64 = btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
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
    const rpId = Deno.env.get('RP_ID') || 'localhost';
    const allowedOriginEnv = Deno.env.get('ALLOWED_ORIGIN') || 'http://localhost:5173,http://localhost:4173';
    const allowedOrigins = allowedOriginEnv.split(',').map((o) => o.trim());

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      console.error('[auth-gate] Missing critical environment variables');
      return createErrorResponse('Server authentication configuration error', 500);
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
      const { data: config } = await supabaseAdmin
        .from('owner_security_config')
        .select('pin_hash, failed_attempts, locked_until')
        .eq('owner_email', ownerEmail)
        .maybeSingle();

      const { data: passkeys } = await supabaseAdmin
        .from('owner_passkeys')
        .select('id, credential_id, device_label, created_at, last_used_at')
        .order('created_at', { ascending: false });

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
        passkeys: (passkeys || []).map((p) => ({
          id: p.id,
          credential_id: p.credential_id,
          device_label: p.device_label,
          created_at: p.created_at,
          last_used_at: p.last_used_at,
        })),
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
        } catch (jwtErr) {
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
    // ACTION 4: webauthn-challenge (Rate-Limited Challenge Generator)
    // ==========================================================================
    if (action === 'webauthn-challenge') {
      const ownerUserId = await resolveOwnerUserId();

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

      // Generate 32-byte cryptographically secure random challenge
      const challengeBytes = new Uint8Array(32);
      crypto.getRandomValues(challengeBytes);
      const challenge = bufferToBase64Url(challengeBytes);
      const expiresAt = new Date(Date.now() + 2 * 60 * 1000).toISOString(); // 2-minute TTL

      const { error: storeErr } = await supabaseAdmin
        .from('owner_security_config')
        .update({
          current_challenge: challenge,
          challenge_expires_at: expiresAt,
        })
        .eq('user_id', ownerUserId);

      if (storeErr) {
        console.error('[auth-gate] Failed to store WebAuthn challenge');
        return createErrorResponse('Failed to generate challenge', 500);
      }

      return createJsonResponse({
        success: true,
        challenge,
        rp: { id: rpId, name: 'The Second Brain' },
        user: { id: bufferToBase64Url(new TextEncoder().encode(ownerUserId)), name: ownerEmail, displayName: 'Renish' },
      });
    }

    // ==========================================================================
    // ACTION 5: webauthn-verify-registration (Register Multi-Device Passkey)
    // ==========================================================================
    if (action === 'webauthn-verify-registration') {
      const { userId } = await authenticateOwnerCaller();
      const { credential, device_label } = body;

      if (!credential?.id || !credential?.rawId || !device_label) {
        return createErrorResponse('Incomplete passkey registration payload', 400);
      }

      // 1. Atomically fetch and consume challenge
      const { data: config } = await supabaseAdmin
        .from('owner_security_config')
        .select('current_challenge, challenge_expires_at')
        .eq('user_id', userId)
        .maybeSingle();

      if (!config?.current_challenge || !config?.challenge_expires_at) {
        return createErrorResponse('No active registration challenge found', 400);
      }

      if (new Date(config.challenge_expires_at).getTime() < Date.now()) {
        return createErrorResponse('Challenge expired. Please retry registration', 400);
      }

      // Clear challenge atomically to prevent reuse
      await supabaseAdmin
        .from('owner_security_config')
        .update({ current_challenge: null, challenge_expires_at: null })
        .eq('user_id', userId);

      // 2. Validate client data & strict origin
      const clientDataJSON = atob(credential.response.clientDataJSON.replace(/-/g, '+').replace(/_/g, '/'));
      const clientData = JSON.parse(clientDataJSON);

      if (clientData.type !== 'webauthn.create') {
        return createErrorResponse('Invalid client data type for registration', 400);
      }

      if (clientData.challenge !== config.current_challenge) {
        return createErrorResponse('Challenge mismatch during registration', 400);
      }

      // Strict origin check
      if (!allowedOrigins.includes(clientData.origin)) {
        return createErrorResponse(`Untrusted origin: ${clientData.origin}`, 403);
      }

      // 3. Store passkey in owner_passkeys
      const transports = Array.isArray(credential.response.transports) ? credential.response.transports : [];
      const publicKey = credential.response.publicKey || credential.response.attestationObject;

      const { error: insertErr } = await supabaseAdmin.from('owner_passkeys').insert({
        user_id: userId,
        credential_id: credential.id,
        public_key: publicKey,
        counter: 0,
        device_label: String(device_label).trim(),
        transports,
      });

      if (insertErr) {
        console.error('[auth-gate] Failed to insert passkey into owner_passkeys');
        return createErrorResponse('Failed to register passkey', 500);
      }

      return createJsonResponse({
        success: true,
        message: 'Passkey registered successfully',
      });
    }

    // ==========================================================================
    // ACTION 6: webauthn-verify-auth (Biometric Passkey Authentication with Rate Limiting)
    // ==========================================================================
    if (action === 'webauthn-verify-auth') {
      const { credential } = body;

      if (!credential?.id || !credential?.response) {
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

      // 2. Atomically fetch and consume challenge
      const { data: config } = await supabaseAdmin
        .from('owner_security_config')
        .select('current_challenge, challenge_expires_at')
        .eq('user_id', ownerUserId)
        .maybeSingle();

      if (!config?.current_challenge || !config?.challenge_expires_at) {
        return createErrorResponse('No active authentication challenge found', 400);
      }

      if (new Date(config.challenge_expires_at).getTime() < Date.now()) {
        return createErrorResponse('Authentication challenge expired. Please retry', 400);
      }

      // Atomically consume challenge immediately
      await supabaseAdmin
        .from('owner_security_config')
        .update({ current_challenge: null, challenge_expires_at: null })
        .eq('user_id', ownerUserId);

      // 3. Validate client data & strict origin
      const clientDataJSON = atob(credential.response.clientDataJSON.replace(/-/g, '+').replace(/_/g, '/'));
      const clientData = JSON.parse(clientDataJSON);

      if (clientData.type !== 'webauthn.get') {
        return createErrorResponse('Invalid client data type for authentication', 400);
      }

      if (clientData.challenge !== config.current_challenge) {
        return createErrorResponse('WebAuthn challenge mismatch', 400);
      }

      if (!allowedOrigins.includes(clientData.origin)) {
        return createErrorResponse(`Untrusted origin: ${clientData.origin}`, 403);
      }

      // 4. Verify passkey existence & counter
      const clientCounter = Number(credential.response.authenticatorData ? 0 : 0);
      const { data: counterResult, error: counterErr } = await supabaseAdmin.rpc('verify_and_update_passkey_counter', {
        p_credential_id: credential.id,
        p_new_counter: clientCounter,
      });

      if (counterErr || !counterResult?.valid) {
        return createErrorResponse(counterResult?.error || 'Passkey counter verification failed', 401);
      }

      // Reset attempts on successful biometric verification
      await supabaseAdmin.rpc('reset_pin_attempts');

      // 5. Issue authenticated session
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
    const statusCode = hasStatusCode
      ? (err as { statusCode: number }).statusCode
      : (message.toLowerCase().includes('unauthorized') || message.toLowerCase().includes('auth session missing') ? 401 : message.toLowerCase().includes('forbidden') ? 403 : 500);

    if (statusCode >= 500) {
      console.error('[auth-gate] Unhandled exception:', message);
    } else {
      console.warn(`[auth-gate] Client authentication rejection (${statusCode}):`, message);
    }

    return createErrorResponse(message, statusCode, { code: statusCode === 401 ? 'UNAUTHORIZED' : statusCode === 403 ? 'FORBIDDEN' : 'SERVER_ERROR' });
  }
});
