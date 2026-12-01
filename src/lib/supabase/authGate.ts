// ==============================================================================
// The Second Brain - Client Auth-Gate Service
// ==============================================================================
// Strongly typed wrapper communicating with the server-side `auth-gate` Edge Function.
// Gated single-owner authentication for PIN and WebAuthn (Touch ID / Passkeys).
// ==============================================================================

import { supabase } from './client.ts';

export interface PasskeyInfo {
  id: string;
  credential_id: string;
  device_label: string;
  created_at: string;
  last_used_at: string | null;
}

export interface AuthStatus {
  has_pin: boolean;
  is_locked: boolean;
  remaining_seconds: number;
  remaining_attempts: number;
  recovery_in_progress: boolean;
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
  remaining_attempts?: number;
  locked_until?: string;
  remaining_seconds?: number;
}

export interface SetupPinResult {
  success: boolean;
  error?: string;
  message?: string;
}

export interface WebAuthnChallengeResult {
  success: boolean;
  challenge: string;
  rp: { id: string; name: string };
  user: { id: string; name: string; displayName: string };
  error?: string;
}

export interface GenericAuthResult {
  success: boolean;
  error?: string;
  message?: string;
}

// ------------------------------------------------------------------------------
// Base64URL Conversion Helpers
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
    throw new Error(error?.message || 'Failed to retrieve authentication status');
  }

  return {
    has_pin: Boolean(data.has_pin),
    is_locked: Boolean(data.is_locked),
    remaining_seconds: Number(data.remaining_seconds || 0),
    remaining_attempts: Number(data.remaining_attempts ?? 5),
    recovery_in_progress: Boolean(data.recovery_in_progress),
    passkeys: Array.isArray(data.passkeys) ? data.passkeys : [],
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
    return {
      success: false,
      error: data?.error || error?.message || 'Failed to initiate recovery',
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
    body: { action: 'verify-pin', pin },
  });

  if (error || !data || !data.success) {
    return {
      success: false,
      error: data?.error || error?.message || 'Verification failed',
      remaining_attempts: data?.remaining_attempts,
      locked_until: data?.locked_until,
      remaining_seconds: data?.remaining_seconds,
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
    return {
      success: false,
      error: data?.error || error?.message || 'Failed to setup PIN',
    };
  }

  return {
    success: true,
    message: data.message,
  };
}

/**
 * Requests a single-use WebAuthn challenge from the server.
 */
export async function requestWebAuthnChallenge(): Promise<WebAuthnChallengeResult> {
  const { data, error } = await supabase.functions.invoke('auth-gate', {
    body: { action: 'webauthn-challenge' },
  });

  if (error || !data || !data.success) {
    return {
      success: false,
      challenge: '',
      rp: { id: 'localhost', name: 'The Second Brain' },
      user: { id: '', name: '', displayName: '' },
      error: data?.error || error?.message || 'Failed to generate challenge',
    };
  }

  return {
    success: true,
    challenge: data.challenge,
    rp: data.rp,
    user: data.user,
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

  const challengeRes = await requestWebAuthnChallenge();
  if (!challengeRes.success || !challengeRes.challenge) {
    return { success: false, error: challengeRes.error || 'Failed to get registration challenge' };
  }

  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: base64UrlToBuffer(challengeRes.challenge),
        rp: challengeRes.rp,
        user: {
          id: base64UrlToBuffer(challengeRes.user.id),
          name: challengeRes.user.name,
          displayName: challengeRes.user.displayName,
        },
        pubKeyCredParams: [
          { type: 'public-key', alg: -7 },  // ES256
          { type: 'public-key', alg: -257 }, // RS256
        ],
        authenticatorSelection: {
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!credential) {
      return { success: false, error: 'Passkey creation was canceled' };
    }

    const rawResponse = credential.response as AuthenticatorAttestationResponse;
    const registrationPayload = {
      id: credential.id,
      rawId: bufferToBase64Url(credential.rawId),
      type: credential.type,
      response: {
        clientDataJSON: bufferToBase64Url(rawResponse.clientDataJSON),
        attestationObject: bufferToBase64Url(rawResponse.attestationObject),
      },
    };

    const { data: { session: activeSession } } = await supabase.auth.getSession();
    const token = activeSession?.access_token;

    const { data, error } = await supabase.functions.invoke('auth-gate', {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: {
        action: 'webauthn-verify-registration',
        credential: registrationPayload,
        device_label: deviceLabel,
      },
    });

    if (error || !data || !data.success) {
      return { success: false, error: data?.error || error?.message || 'Passkey registration failed' };
    }

    return { success: true, message: 'Passkey enrolled successfully' };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Passkey registration canceled or failed',
    };
  }
}

/**
 * Authenticates using a registered Touch ID / Face ID passkey.
 * Returns valid Supabase session tokens on success.
 */
export async function authenticateWithPasskey(): Promise<VerifyPinResult> {
  if (typeof window === 'undefined' || !window.navigator.credentials) {
    return { success: false, error: 'WebAuthn is not supported in this browser' };
  }

  const challengeRes = await requestWebAuthnChallenge();
  if (!challengeRes.success || !challengeRes.challenge) {
    return { success: false, error: challengeRes.error || 'Failed to get authentication challenge' };
  }

  try {
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: base64UrlToBuffer(challengeRes.challenge),
        rpId: challengeRes.rp.id,
        userVerification: 'required',
        timeout: 60000,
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
        credential: authPayload,
      },
    });

    if (error || !data || !data.success) {
      return { success: false, error: data?.error || error?.message || 'Biometric authentication failed' };
    }

    return {
      success: true,
      session: data.session,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Biometric authentication failed or canceled',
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
    return {
      success: false,
      error: data?.error || error?.message || 'Failed to remove passkey',
    };
  }

  return { success: true, message: data.message };
}

/**
 * Revokes a session on the server.
 * Scope: 'local' (revokes current session on manual lock) or 'others' (on PIN reset).
 */
export async function revokeSession(scope: 'local' | 'others' | 'global' = 'local'): Promise<GenericAuthResult> {
  const { data: { session: activeSession } } = await supabase.auth.getSession();
  const token = activeSession?.access_token;

  const { data, error } = await supabase.functions.invoke('auth-gate', {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: {
      action: 'revoke-session',
      scope,
    },
  });

  if (error || !data || !data.success) {
    return {
      success: false,
      error: data?.error || error?.message || 'Failed to revoke session',
    };
  }

  return { success: true, message: data.message };
}
