// ==============================================================================
// The Second Brain - Client Auth-Gate Service
// ==============================================================================
// Strongly typed wrapper communicating with the server-side `auth-gate` Edge Function.
// Gated single-owner authentication for PIN and WebAuthn (Touch ID / Face ID / Passkeys).
// ==============================================================================

import { supabase } from './client.ts';
import { detectCoarseDeviceMetadata, type DeviceClass } from '../device.ts';

export interface OwnerDeviceInfo {
  id: string;
  device_name: string;
  is_archived: boolean;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthorizedSessionInfo {
  session_id: string;
  device_id: string | null;
  auth_method: 'pin' | 'passkey';
  os_family: string | null;
  browser_family: string | null;
  device_class: DeviceClass | null;
  created_at: string;
  last_active_at: string | null;
  is_current: boolean;
}

export interface ListDevicesResult {
  success: boolean;
  current_session_id: string | null;
  devices: OwnerDeviceInfo[];
  sessions: AuthorizedSessionInfo[];
  error?: string;
  code?: string;
}

export interface RegisterDeviceResult {
  success: boolean;
  device_registered: boolean;
  session_assigned: boolean;
  idempotent?: boolean;
  device?: OwnerDeviceInfo;
  session?: AuthorizedSessionInfo;
  error?: string;
  code?: string;
}

export interface DeviceMutationResult {
  success: boolean;
  idempotent?: boolean;
  device?: OwnerDeviceInfo;
  session?: AuthorizedSessionInfo;
  error?: string;
  code?: string;
}

export interface PasskeyInfo {
  id: string;
  credential_id: string;
  device_label: string;
  rp_id: string;
  origin?: string | null;
  created_at: string;
  last_used_at: string | null;
}

export interface AuthStatus {
  has_pin: boolean;
  is_locked: boolean;
  remaining_seconds: number;
  remaining_attempts: number;
  recovery_in_progress: boolean;
  current_rp_id: string | null;
  origin_allowed: boolean;
  origin_error?: string | null;
  compatible_passkeys: PasskeyInfo[];
  passkeys: PasskeyInfo[];
}

export interface SessionTokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  expires_at?: number;
}

export interface VerifyPinResult {
  success: boolean;
  session?: SessionTokens;
  error?: string;
  code?: string;
  remaining_attempts?: number;
  locked_until?: string;
  remaining_seconds?: number;
}

export interface SetupPinResult {
  success: boolean;
  error?: string;
  message?: string;
}

export interface WebAuthnCredentialDescriptor {
  id: string;
  type?: 'public-key';
  transports?: string[];
}

export interface WebAuthnChallengeResult {
  success: boolean;
  challengeId?: string;
  purpose?: 'registration' | 'authentication';
  challenge: string;
  rp: { id: string; name: string };
  rpId?: string;
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams?: PublicKeyCredentialParameters[];
  excludeCredentials?: WebAuthnCredentialDescriptor[];
  allowCredentials?: WebAuthnCredentialDescriptor[];
  authenticatorSelection?: AuthenticatorSelectionCriteria;
  userVerification?: UserVerificationRequirement;
  timeout?: number;
  code?: string;
  error?: string;
}

export interface GenericAuthResult {
  success: boolean;
  error?: string;
  code?: string;
  message?: string;
  server_revoked?: boolean;
}

interface ParsedFunctionError {
  message: string;
  code?: string;
  payload: Record<string, unknown>;
}

// ------------------------------------------------------------------------------
// Base64URL Conversion & WebAuthn Helpers
// ------------------------------------------------------------------------------
export function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBuffer(base64url: string): ArrayBuffer {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
  const binary = atob(base64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Verifies on the client that the server-issued RP ID is compatible with the
 * active browser hostname before invoking WebAuthn APIs.
 */
export function isRpIdCompatibleWithHostname(hostname: string, rpId: string): boolean {
  const host = hostname.trim().toLowerCase();
  const rp = rpId.trim().toLowerCase();
  if (!host || !rp) return false;
  if (host === 'localhost') return rp === 'localhost';
  if (rp === 'localhost') return false;
  return host === rp || host.endsWith(`.${rp}`);
}

/**
 * Translates browser WebAuthn DOMExceptions and RP/origin mismatch errors into
 * actionable, user-friendly guidance.
 */
export function formatWebAuthnClientError(
  err: unknown,
  mode: 'registration' | 'authentication',
  context?: { origin?: string; rpId?: string }
): string {
  const name = err instanceof Error ? err.name : '';
  const rawMessage = err instanceof Error ? err.message : '';
  const lower = rawMessage.toLowerCase();

  if (
    name === 'SecurityError' ||
    lower.includes('rp id') ||
    lower.includes('related origins') ||
    lower.includes('relying party')
  ) {
    const originHint = context?.origin ? ` (${context.origin})` : '';
    const rpHint = context?.rpId ? ` "${context.rpId}"` : '';
    return `Domain mismatch: passkey RP ID${rpHint} does not match this site's origin${originHint}. Unlock with your PIN, verify Supabase ALLOWED_ORIGIN/RP_ID settings, and register a passkey for this domain.`;
  }

  if (name === 'InvalidStateError') {
    return mode === 'registration'
      ? 'This device already has a passkey registered for this domain.'
      : 'This passkey cannot be used on the current domain. Unlock with your PIN and register a passkey in Settings.';
  }

  if (name === 'NotSupportedError') {
    return 'Passkeys (Face ID / Touch ID) are not supported on this browser or device.';
  }

  if (name === 'NotAllowedError') {
    return mode === 'registration'
      ? 'Passkey registration was canceled or timed out.'
      : 'Biometric unlock was canceled, or no passkey for this domain is available on this device. You can unlock with your PIN instead.';
  }

  if (rawMessage) {
    return rawMessage;
  }

  return mode === 'registration'
    ? 'Passkey registration canceled or failed'
    : 'Biometric authentication failed or canceled';
}

async function extractEdgeFunctionError(
  error: unknown,
  data: unknown,
  fallback: string
): Promise<ParsedFunctionError> {
  const dataObj = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  if (typeof dataObj.error === 'string' && dataObj.error.trim().length > 0) {
    return {
      message: dataObj.error,
      code: typeof dataObj.code === 'string' ? dataObj.code : undefined,
      payload: dataObj,
    };
  }

  if (error && typeof error === 'object' && 'context' in error) {
    const context = (error as { context?: unknown }).context;
    if (context && typeof (context as Response).clone === 'function') {
      try {
        const parsed = (await (context as Response).clone().json()) as Record<string, unknown>;
        if (parsed && typeof parsed.error === 'string' && parsed.error.trim().length > 0) {
          return {
            message: parsed.error,
            code: typeof parsed.code === 'string' ? parsed.code : undefined,
            payload: parsed,
          };
        }
      } catch {
        // Response body was not JSON
      }
    }
  }

  const errMsg = error instanceof Error ? error.message : '';
  return {
    message: errMsg || fallback,
    payload: dataObj,
  };
}

// ------------------------------------------------------------------------------
// Service Methods
// ------------------------------------------------------------------------------

/**
 * Retrieves the current authentication and security status from the server.
 * Indicates whether a PIN is set, whether the account is locked, and enrolled passkeys.
 */
export async function getAuthStatus(): Promise<AuthStatus> {
  const { data, error } = await supabase.functions.invoke('auth-gate', {
    body: { action: 'get-auth-status' },
  });

  if (error || !data) {
    const parsed = await extractEdgeFunctionError(error, data, 'Failed to retrieve authentication status');
    throw new Error(parsed.message);
  }

  const rawPasskeys: PasskeyInfo[] = Array.isArray(data.passkeys)
    ? data.passkeys.map((p: Partial<PasskeyInfo>) => ({
        id: String(p.id || ''),
        credential_id: String(p.credential_id || ''),
        device_label: String(p.device_label || 'Passkey'),
        rp_id: String(p.rp_id || 'localhost'),
        origin: p.origin ?? null,
        created_at: String(p.created_at || ''),
        last_used_at: p.last_used_at ?? null,
      }))
    : [];

  const currentRpId = typeof data.current_rp_id === 'string' ? data.current_rp_id : null;
  const compatiblePasskeys: PasskeyInfo[] = Array.isArray(data.compatible_passkeys)
    ? data.compatible_passkeys
    : currentRpId
    ? rawPasskeys.filter((p) => p.rp_id === currentRpId)
    : [];

  return {
    has_pin: Boolean(data.has_pin),
    is_locked: Boolean(data.is_locked),
    remaining_seconds: Number(data.remaining_seconds || 0),
    remaining_attempts: Number(data.remaining_attempts ?? 5),
    recovery_in_progress: Boolean(data.recovery_in_progress),
    current_rp_id: currentRpId,
    origin_allowed: data.origin_allowed !== false,
    origin_error: typeof data.origin_error === 'string' ? data.origin_error : null,
    compatible_passkeys: compatiblePasskeys,
    passkeys: rawPasskeys,
  };
}

/**
 * Initiates forgotten PIN recovery state on the server.
 */
export async function requestRecovery(): Promise<GenericAuthResult> {
  const { data, error } = await supabase.functions.invoke('auth-gate', {
    body: { action: 'request-recovery' },
  });

  if (error || !data || !data.success) {
    const parsed = await extractEdgeFunctionError(error, data, 'Failed to initiate recovery');
    return {
      success: false,
      error: parsed.message,
      code: parsed.code,
    };
  }

  return {
    success: true,
    message: data.message,
  };
}

/**
 * Submits a 6-digit PIN for atomic verification.
 * On success, receives valid Supabase session tokens.
 */
export async function verifyPin(pin: string): Promise<VerifyPinResult> {
  const { data, error } = await supabase.functions.invoke('auth-gate', {
    body: {
      action: 'verify-pin',
      pin,
      device_metadata: detectCoarseDeviceMetadata(),
    },
  });

  if (error || !data || !data.success) {
    const parsed = await extractEdgeFunctionError(error, data, 'Verification failed');
    return {
      success: false,
      error: parsed.message,
      code: parsed.code,
      remaining_attempts:
        typeof parsed.payload.remaining_attempts === 'number'
          ? parsed.payload.remaining_attempts
          : undefined,
      locked_until:
        typeof parsed.payload.locked_until === 'string' ? parsed.payload.locked_until : undefined,
      remaining_seconds:
        typeof parsed.payload.remaining_seconds === 'number'
          ? parsed.payload.remaining_seconds
          : undefined,
    };
  }

  return {
    success: true,
    session: data.session,
  };
}

/**
 * Configures or recovers the 6-digit PIN.
 * Requires an authenticated owner session (from Magic Link verification or current PIN).
 */
export async function setupPin(options: {
  pin: string;
  isRecovery?: boolean;
  currentPin?: string;
}): Promise<SetupPinResult> {
  const { data, error } = await supabase.functions.invoke('auth-gate', {
    body: {
      action: 'setup-pin',
      pin: options.pin,
      is_recovery: options.isRecovery,
      current_pin: options.currentPin,
    },
  });

  if (error || !data || !data.success) {
    const parsed = await extractEdgeFunctionError(error, data, 'Failed to setup PIN');
    return {
      success: false,
      error: parsed.message,
    };
  }

  return {
    success: true,
    message: data.message,
  };
}

/**
 * Requests a single-use, domain-scoped WebAuthn challenge from the server.
 */
export async function requestWebAuthnChallenge(
  purpose: 'registration' | 'authentication' = 'authentication'
): Promise<WebAuthnChallengeResult> {
  let headers: Record<string, string> | undefined;
  if (purpose === 'registration') {
    const { data: { session: activeSession } } = await supabase.auth.getSession();
    if (activeSession?.access_token) {
      headers = { Authorization: `Bearer ${activeSession.access_token}` };
    }
  }

  const { data, error } = await supabase.functions.invoke('auth-gate', {
    headers,
    body: { action: 'webauthn-challenge', purpose },
  });

  if (error || !data || !data.success) {
    const parsed = await extractEdgeFunctionError(error, data, 'Failed to generate challenge');
    return {
      success: false,
      challenge: '',
      rp: { id: '', name: 'The Second Brain' },
      user: { id: '', name: '', displayName: '' },
      code: parsed.code,
      error: parsed.message,
    };
  }

  return {
    success: true,
    challengeId: typeof data.challenge_id === 'string' ? data.challenge_id : undefined,
    purpose: data.purpose,
    challenge: data.challenge,
    rp: data.rp,
    rpId: data.rpId || data.rp?.id,
    user: data.user || { id: '', name: '', displayName: '' },
    pubKeyCredParams: Array.isArray(data.pubKeyCredParams) ? data.pubKeyCredParams : undefined,
    excludeCredentials: Array.isArray(data.excludeCredentials) ? data.excludeCredentials : undefined,
    allowCredentials: Array.isArray(data.allowCredentials) ? data.allowCredentials : undefined,
    authenticatorSelection: data.authenticatorSelection,
    userVerification: data.userVerification,
    timeout: typeof data.timeout === 'number' ? data.timeout : 60000,
  };
}

/**
 * Completes passkey registration for Touch ID / Face ID.
 * Must be called while authenticated as the owner.
 */
export async function registerPasskey(deviceLabel: string): Promise<GenericAuthResult> {
  if (typeof window === 'undefined' || !window.navigator.credentials) {
    return { success: false, error: 'WebAuthn is not supported in this browser' };
  }

  const challengeRes = await requestWebAuthnChallenge('registration');
  if (!challengeRes.success || !challengeRes.challenge || !challengeRes.challengeId) {
    return {
      success: false,
      code: challengeRes.code,
      error: challengeRes.error || 'Failed to get registration challenge',
    };
  }

  const serverRpId = challengeRes.rp?.id?.trim();
  if (!serverRpId || !isRpIdCompatibleWithHostname(window.location.hostname, serverRpId)) {
    return {
      success: false,
      code: 'RP_ID_MISMATCH',
      error: `WebAuthn configuration mismatch: server returned RP ID "${serverRpId || 'empty'}" for origin "${window.location.origin}". Ensure ALLOWED_ORIGIN and RP_ID are configured for this domain and redeploy auth-gate.`,
    };
  }

  try {
    const excludeCredentials: PublicKeyCredentialDescriptor[] = (
      challengeRes.excludeCredentials || []
    ).map((cred) => ({
      id: base64UrlToBuffer(cred.id),
      type: 'public-key',
      transports: (cred.transports?.length
        ? cred.transports
        : ['internal']) as AuthenticatorTransport[],
    }));

    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: base64UrlToBuffer(challengeRes.challenge),
        rp: {
          id: serverRpId,
          name: challengeRes.rp.name || 'The Second Brain',
        },
        user: {
          id: base64UrlToBuffer(challengeRes.user.id),
          name: challengeRes.user.name,
          displayName: challengeRes.user.displayName,
        },
        pubKeyCredParams: challengeRes.pubKeyCredParams || [
          { type: 'public-key', alg: -7 }, // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        excludeCredentials,
        authenticatorSelection: challengeRes.authenticatorSelection || {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: challengeRes.timeout || 60000,
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return { success: false, error: 'Passkey creation was canceled' };
    }

    const rawResponse = credential.response as AuthenticatorAttestationResponse;
    const transports =
      typeof rawResponse.getTransports === 'function' ? rawResponse.getTransports() : [];

    const registrationPayload = {
      id: credential.id,
      rawId: bufferToBase64Url(credential.rawId),
      type: credential.type,
      authenticatorAttachment:
        (credential as PublicKeyCredential & { authenticatorAttachment?: string })
          .authenticatorAttachment ?? undefined,
      clientExtensionResults:
        typeof credential.getClientExtensionResults === 'function'
          ? credential.getClientExtensionResults()
          : {},
      response: {
        clientDataJSON: bufferToBase64Url(rawResponse.clientDataJSON),
        attestationObject: bufferToBase64Url(rawResponse.attestationObject),
        transports,
      },
    };

    const { data: { session: activeSession } } = await supabase.auth.getSession();
    const token = activeSession?.access_token;

    const { data, error } = await supabase.functions.invoke('auth-gate', {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: {
        action: 'webauthn-verify-registration',
        challenge_id: challengeRes.challengeId,
        credential: registrationPayload,
        device_label: deviceLabel,
      },
    });

    if (error || !data || !data.success) {
      const parsed = await extractEdgeFunctionError(error, data, 'Passkey registration failed');
      return { success: false, code: parsed.code, error: parsed.message };
    }

    return { success: true, message: 'Passkey enrolled successfully' };
  } catch (err) {
    return {
      success: false,
      error: formatWebAuthnClientError(err, 'registration', {
        origin: window.location.origin,
        rpId: serverRpId,
      }),
    };
  }
}

/**
 * Authenticates using a registered Touch ID / Face ID passkey compatible with the current domain.
 * Returns valid Supabase session tokens on success.
 */
export async function authenticateWithPasskey(): Promise<VerifyPinResult> {
  if (typeof window === 'undefined' || !window.navigator.credentials) {
    return { success: false, error: 'WebAuthn is not supported in this browser' };
  }

  const challengeRes = await requestWebAuthnChallenge('authentication');
  if (!challengeRes.success || !challengeRes.challenge || !challengeRes.challengeId) {
    return {
      success: false,
      code: challengeRes.code,
      error: challengeRes.error || 'Failed to get authentication challenge',
    };
  }

  const serverRpId = (challengeRes.rpId || challengeRes.rp?.id || '').trim();
  if (!serverRpId || !isRpIdCompatibleWithHostname(window.location.hostname, serverRpId)) {
    return {
      success: false,
      code: 'RP_ID_MISMATCH',
      error: `WebAuthn configuration mismatch: server returned RP ID "${serverRpId || 'empty'}" for origin "${window.location.origin}". Ensure ALLOWED_ORIGIN and RP_ID are configured for this domain and redeploy auth-gate.`,
    };
  }

  const allowCredentialsList = challengeRes.allowCredentials || [];
  if (allowCredentialsList.length === 0) {
    return {
      success: false,
      code: 'NO_COMPATIBLE_PASSKEY',
      error: `No passkey is registered for "${serverRpId}". Unlock with your 6-digit PIN and register a passkey in Settings.`,
    };
  }

  try {
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: base64UrlToBuffer(challengeRes.challenge),
        rpId: serverRpId,
        allowCredentials: allowCredentialsList.map((cred) => ({
          id: base64UrlToBuffer(cred.id),
          type: 'public-key',
          transports: (cred.transports?.length
            ? cred.transports
            : ['internal']) as AuthenticatorTransport[],
        })),
        userVerification: challengeRes.userVerification || 'required',
        timeout: challengeRes.timeout || 60000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) {
      return { success: false, error: 'Biometric authentication was canceled' };
    }

    const rawResponse = assertion.response as AuthenticatorAssertionResponse;
    const authPayload = {
      id: assertion.id,
      rawId: bufferToBase64Url(assertion.rawId),
      type: assertion.type,
      authenticatorAttachment:
        (assertion as PublicKeyCredential & { authenticatorAttachment?: string })
          .authenticatorAttachment ?? undefined,
      clientExtensionResults:
        typeof assertion.getClientExtensionResults === 'function'
          ? assertion.getClientExtensionResults()
          : {},
      response: {
        clientDataJSON: bufferToBase64Url(rawResponse.clientDataJSON),
        authenticatorData: bufferToBase64Url(rawResponse.authenticatorData),
        signature: bufferToBase64Url(rawResponse.signature),
        userHandle: rawResponse.userHandle ? bufferToBase64Url(rawResponse.userHandle) : null,
      },
    };

    const { data, error } = await supabase.functions.invoke('auth-gate', {
      body: {
        action: 'webauthn-verify-auth',
        challenge_id: challengeRes.challengeId,
        credential: authPayload,
        device_metadata: detectCoarseDeviceMetadata(),
      },
    });

    if (error || !data || !data.success) {
      const parsed = await extractEdgeFunctionError(error, data, 'Biometric authentication failed');
      return {
        success: false,
        code: parsed.code,
        error: parsed.message,
        locked_until:
          typeof parsed.payload.locked_until === 'string' ? parsed.payload.locked_until : undefined,
        remaining_seconds:
          typeof parsed.payload.remaining_seconds === 'number'
            ? parsed.payload.remaining_seconds
            : undefined,
      };
    }

    return {
      success: true,
      session: data.session,
    };
  } catch (err) {
    return {
      success: false,
      error: formatWebAuthnClientError(err, 'authentication', {
        origin: window.location.origin,
        rpId: serverRpId,
      }),
    };
  }
}

/**
 * Removes a registered passkey by credential ID.
 */
export async function removePasskey(credentialId: string): Promise<GenericAuthResult> {
  const { data: { session: activeSession } } = await supabase.auth.getSession();
  const token = activeSession?.access_token;

  const { data, error } = await supabase.functions.invoke('auth-gate', {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: {
      action: 'remove-passkey',
      credential_id: credentialId,
    },
  });

  if (error || !data || !data.success) {
    const parsed = await extractEdgeFunctionError(error, data, 'Failed to remove passkey');
    return {
      success: false,
      error: parsed.message,
      code: parsed.code,
    };
  }

  return { success: true, message: data.message };
}

/**
 * Revokes a session on the server.
 * Scope: 'local' (revokes current session on manual lock) or 'others' (on PIN reset).
 */
export async function revokeSession(
  scope: 'local' | 'others' | 'global' = 'local',
  accessToken?: string | null
): Promise<GenericAuthResult> {
  let token = accessToken ?? null;
  if (!token) {
    const { data: { session: activeSession } } = await supabase.auth.getSession();
    token = activeSession?.access_token ?? null;
  }

  if (!token) {
    return {
      success: false,
      server_revoked: false,
      code: 'UNAUTHORIZED',
      error: 'No active session token available for server revocation',
    };
  }

  const { data, error } = await supabase.functions.invoke('auth-gate', {
    headers: { Authorization: `Bearer ${token}` },
    body: {
      action: 'revoke-session',
      scope,
    },
  });

  if (error || !data || !data.success || data.server_revoked === false) {
    const parsed = await extractEdgeFunctionError(error, data, 'Failed to revoke session');
    return {
      success: false,
      server_revoked: false,
      error: parsed.message,
      code: parsed.code,
    };
  }

  return { success: true, server_revoked: true, message: data.message };
}

export type ServerSessionVerificationStatus =
  | 'authorized'
  | 'expired'
  | 'revoked'
  | 'unauthorized_owner'
  | 'recovery_required'
  | 'security_locked'
  | 'invalid'
  | 'unauthenticated'
  | 'unavailable';

export interface VerifySessionResult {
  valid: boolean;
  status: ServerSessionVerificationStatus;
  code?: string;
  error?: string;
  globalRevoked?: boolean;
  sessionId?: string;
}

/**
 * Verifies the active session against `auth-gate` (`verify-session` action).
 * Read-only on the server: validates JWT, owner identity, `auth.sessions`,
 * `owner_authorized_sessions`, and `owner_security_config`.
 */
export async function verifySession(accessToken?: string | null): Promise<VerifySessionResult> {
  let token = accessToken ?? null;
  if (!token) {
    const { data: { session: activeSession } } = await supabase.auth.getSession();
    token = activeSession?.access_token ?? null;
  }

  if (!token) {
    return {
      valid: false,
      status: 'unauthenticated',
      code: 'UNAUTHORIZED',
      error: 'No active session token available.',
    };
  }

  try {
    const { data, error } = await supabase.functions.invoke('auth-gate', {
      headers: { Authorization: `Bearer ${token}` },
      body: {
        action: 'verify-session',
        device_metadata: detectCoarseDeviceMetadata(),
      },
    });

    if (!error && data && data.success && data.valid) {
      return {
        valid: true,
        status: 'authorized',
        sessionId: typeof data.session_id === 'string' ? data.session_id : undefined,
      };
    }

    const parsed = await extractEdgeFunctionError(error, data, 'Session verification failed');
    const rawStatus =
      typeof parsed.payload.status === 'string' ? parsed.payload.status : undefined;
    const code = parsed.code;

    if (
      code === 'SESSION_REVOKED' ||
      rawStatus === 'revoked'
    ) {
      return {
        valid: false,
        status: 'revoked',
        code: 'SESSION_REVOKED',
        error: parsed.message,
        globalRevoked: Boolean(parsed.payload.global_revoked),
      };
    }

    if (code === 'TOKEN_EXPIRED' || rawStatus === 'expired') {
      return {
        valid: false,
        status: 'expired',
        code: 'TOKEN_EXPIRED',
        error: parsed.message,
      };
    }

    if (code === 'OWNER_AUTH_FAILED' || rawStatus === 'unauthorized_owner') {
      return {
        valid: false,
        status: 'unauthorized_owner',
        code: 'OWNER_AUTH_FAILED',
        error: parsed.message,
      };
    }

    if (
      code === 'PIN_NOT_CONFIGURED' ||
      code === 'RECOVERY_IN_PROGRESS' ||
      rawStatus === 'recovery_required'
    ) {
      return {
        valid: false,
        status: 'recovery_required',
        code,
        error: parsed.message,
      };
    }

    if (code === 'SECURITY_LOCKED' || rawStatus === 'security_locked') {
      return {
        valid: false,
        status: 'security_locked',
        code: 'SECURITY_LOCKED',
        error: parsed.message,
      };
    }

    if (code === 'INVALID_TOKEN' || code === 'UNAUTHORIZED' || rawStatus === 'invalid') {
      return {
        valid: false,
        status: 'invalid',
        code: code ?? 'INVALID_TOKEN',
        error: parsed.message,
      };
    }

    return {
      valid: false,
      status: 'unavailable',
      code: code ?? 'VERIFICATION_UNAVAILABLE',
      error: parsed.message,
    };
  } catch (err) {
    return {
      valid: false,
      status: 'unavailable',
      code: 'VERIFICATION_UNAVAILABLE',
      error: err instanceof Error ? err.message : 'Network error during session verification',
    };
  }
}

// ------------------------------------------------------------------------------
// Neural Devices Management Methods
// ------------------------------------------------------------------------------

async function getActiveBearerHeaders(): Promise<Record<string, string> | undefined> {
  const { data: { session: activeSession } } = await supabase.auth.getSession();
  return activeSession?.access_token
    ? { Authorization: `Bearer ${activeSession.access_token}` }
    : undefined;
}

export async function listDevicesAndSessions(): Promise<ListDevicesResult> {
  const headers = await getActiveBearerHeaders();
  const { data, error } = await supabase.functions.invoke('auth-gate', {
    headers,
    body: { action: 'list-devices' },
  });

  if (error || !data || !data.success) {
    const parsed = await extractEdgeFunctionError(error, data, 'Failed to load devices and sessions');
    return {
      success: false,
      current_session_id: null,
      devices: [],
      sessions: [],
      error: parsed.message,
      code: parsed.code,
    };
  }

  return {
    success: true,
    current_session_id: typeof data.current_session_id === 'string' ? data.current_session_id : null,
    devices: Array.isArray(data.devices) ? data.devices : [],
    sessions: Array.isArray(data.sessions) ? data.sessions : [],
  };
}

export async function registerDevice(deviceName: string): Promise<RegisterDeviceResult> {
  const headers = await getActiveBearerHeaders();
  const { data, error } = await supabase.functions.invoke('auth-gate', {
    headers,
    body: {
      action: 'register-device',
      device_name: deviceName,
      device_metadata: detectCoarseDeviceMetadata(),
    },
  });

  const dataObj = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  if (error || !data || !dataObj.success) {
    const parsed = await extractEdgeFunctionError(error, data, 'Failed to register device');
    return {
      success: false,
      device_registered: Boolean(parsed.payload.device_registered),
      session_assigned: Boolean(parsed.payload.session_assigned),
      device: parsed.payload.device as OwnerDeviceInfo | undefined,
      error: parsed.message,
      code: parsed.code,
    };
  }

  return {
    success: true,
    device_registered: true,
    session_assigned: Boolean(dataObj.session_assigned),
    idempotent: Boolean(dataObj.idempotent),
    device: dataObj.device as OwnerDeviceInfo | undefined,
    session: dataObj.session as AuthorizedSessionInfo | undefined,
  };
}

export async function assignSessionToDevice(deviceId: string): Promise<DeviceMutationResult> {
  const headers = await getActiveBearerHeaders();
  const { data, error } = await supabase.functions.invoke('auth-gate', {
    headers,
    body: {
      action: 'assign-device-session',
      device_id: deviceId,
      device_metadata: detectCoarseDeviceMetadata(),
    },
  });

  if (error || !data || !data.success) {
    const parsed = await extractEdgeFunctionError(error, data, 'Failed to assign session to device');
    return { success: false, error: parsed.message, code: parsed.code };
  }

  return {
    success: true,
    device: data.device,
    session: data.session,
  };
}

export async function renameDevice(deviceId: string, deviceName: string): Promise<DeviceMutationResult> {
  const headers = await getActiveBearerHeaders();
  const { data, error } = await supabase.functions.invoke('auth-gate', {
    headers,
    body: {
      action: 'rename-device',
      device_id: deviceId,
      device_name: deviceName,
    },
  });

  if (error || !data || !data.success) {
    const parsed = await extractEdgeFunctionError(error, data, 'Failed to rename device');
    return { success: false, error: parsed.message, code: parsed.code };
  }

  return { success: true, device: data.device };
}

export async function archiveDevice(deviceId: string): Promise<DeviceMutationResult> {
  const headers = await getActiveBearerHeaders();
  const { data, error } = await supabase.functions.invoke('auth-gate', {
    headers,
    body: {
      action: 'archive-device',
      device_id: deviceId,
    },
  });

  if (error || !data || !data.success) {
    const parsed = await extractEdgeFunctionError(error, data, 'Failed to archive device');
    return { success: false, error: parsed.message, code: parsed.code };
  }

  return { success: true, idempotent: Boolean(data.idempotent), device: data.device };
}

export async function restoreDevice(deviceId: string): Promise<DeviceMutationResult> {
  const headers = await getActiveBearerHeaders();
  const { data, error } = await supabase.functions.invoke('auth-gate', {
    headers,
    body: {
      action: 'restore-device',
      device_id: deviceId,
    },
  });

  if (error || !data || !data.success) {
    const parsed = await extractEdgeFunctionError(error, data, 'Failed to restore device');
    return { success: false, error: parsed.message, code: parsed.code };
  }

  return { success: true, idempotent: Boolean(data.idempotent), device: data.device };
}
