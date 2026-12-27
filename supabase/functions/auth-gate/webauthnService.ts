// ==============================================================================
// WebAuthn Challenge, Registration & Authentication Domain Service
// ==============================================================================
// Pure TypeScript service backing `auth-gate` Edge Function and integration tests.
// Uses dedicated `owner_webauthn_challenges` persistence with atomic single-use
// consumption, session binding, domain scoping, and safe diagnostic logging.
// ==============================================================================

import { categorizeEdgeError, logEdgeDiagnostic } from './diagnosticLogger.ts';

export const WEBAUTHN_CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface OriginConfig {
  origin: string;
  rpId: string;
}

export interface StoredPasskeyRow {
  id: string;
  credential_id: string;
  public_key: string;
  counter: number;
  transports: string[];
  rp_id: string;
}

export type ConsumeChallengeResult =
  | {
      found: false;
      consumed: false;
      reason: 'not_found' | 'owner_mismatch';
    }
  | {
      found: true;
      consumed: false;
      reason: 'purpose_mismatch' | 'session_mismatch' | 'already_consumed' | 'expired';
      expected_purpose?: string;
      actual_purpose?: string;
      consumed_at?: string;
      expires_at?: string;
    }
  | {
      found: true;
      consumed: true;
      id: string;
      user_id: string;
      session_id: string | null;
      purpose: 'registration' | 'authentication';
      challenge: string;
      origin: string;
      rp_id: string;
      expires_at: string;
      created_at: string;
    };

export interface WebAuthnRepository {
  isLockedOut(userId: string): Promise<{
    locked: boolean;
    lockedUntil?: string;
    remainingSeconds?: number;
  }>;
  reserveAuthAttempt(): Promise<{
    allowed: boolean;
    error?: string;
    lockedUntil?: string;
    remainingSeconds?: number;
  }>;
  resetAuthAttempts(): Promise<void>;
  listPasskeysForRpId(userId: string, rpId: string): Promise<StoredPasskeyRow[]>;
  findPasskeyByCredentialId(userId: string, credentialId: string): Promise<StoredPasskeyRow | null>;
  insertChallenge(input: {
    userId: string;
    sessionId: string | null;
    purpose: 'registration' | 'authentication';
    challenge: string;
    origin: string;
    rpId: string;
    expiresAt: string;
  }): Promise<{ id: string }>;
  consumeChallenge(input: {
    challengeId: string;
    userId: string;
    purpose: 'registration' | 'authentication';
    sessionId: string | null;
  }): Promise<ConsumeChallengeResult>;
  cleanupExpiredChallenges(): Promise<number>;
  insertPasskey(input: {
    userId: string;
    credentialId: string;
    publicKey: string;
    counter: number;
    deviceLabel: string;
    transports: string[];
    rpId: string;
    origin: string;
  }): Promise<void>;
  verifyAndUpdateCounter(
    credentialId: string,
    newCounter: number
  ): Promise<{ valid: boolean; error?: string }>;
}

export interface GeneratedRegistrationOptions {
  challenge: string;
  rp: { id: string; name: string };
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: Array<{ type: 'public-key'; alg: number }>;
  excludeCredentials?: Array<{ id: string; type?: 'public-key'; transports?: string[] }>;
  authenticatorSelection?: {
    authenticatorAttachment?: 'platform' | 'cross-platform';
    residentKey?: 'required' | 'preferred' | 'discouraged';
    userVerification?: 'required' | 'preferred' | 'discouraged';
  };
  timeout?: number;
}

export interface GeneratedAuthenticationOptions {
  challenge: string;
  rpId: string;
  allowCredentials?: Array<{ id: string; type?: 'public-key'; transports?: string[] }>;
  userVerification?: 'required' | 'preferred' | 'discouraged';
  timeout?: number;
}

export interface WebAuthnCryptoAdapter {
  generateRegistrationOptions(params: {
    rpName: string;
    rpID: string;
    userName: string;
    userID: Uint8Array;
    userDisplayName: string;
    excludeCredentials: Array<{ id: string; transports: string[] }>;
  }): Promise<GeneratedRegistrationOptions>;
  verifyRegistrationResponse(params: {
    response: Record<string, unknown>;
    expectedChallenge: string;
    expectedOrigin: string;
    expectedRPID: string;
    requireUserVerification: boolean;
  }): Promise<{
    verified: boolean;
    credential?: {
      id: string;
      publicKeyBase64Url: string;
      counter: number;
      transports?: string[];
    };
  }>;
  generateAuthenticationOptions(params: {
    rpID: string;
    allowCredentials: Array<{ id: string; transports: string[] }>;
  }): Promise<GeneratedAuthenticationOptions>;
  verifyAuthenticationResponse(params: {
    response: Record<string, unknown>;
    expectedChallenge: string;
    expectedOrigin: string;
    expectedRPID: string;
    requireUserVerification: boolean;
    storedCredential: {
      id: string;
      publicKeyStored: string;
      counter: number;
      transports?: string[];
    };
  }): Promise<{
    verified: boolean;
    newCounter: number;
  }>;
}

export type DiagnosticLevel = 'info' | 'warn' | 'error';

export type DiagnosticLogger = (
  level: DiagnosticLevel,
  event: string,
  meta: Record<string, unknown>
) => void;

export interface ServiceResult {
  status: number;
  body: Record<string, unknown>;
}

function normalizeTransports(transports?: unknown): string[] {
  if (Array.isArray(transports) && transports.length > 0) {
    return transports.filter((t): t is string => typeof t === 'string' && t.length > 0);
  }
  return ['internal'];
}

export function defaultDiagnosticLogger(
  level: DiagnosticLevel,
  event: string,
  meta: Record<string, unknown>
): void {
  logEdgeDiagnostic(level, 'auth-gate.webauthn', event, meta);
}

export async function issueWebAuthnChallenge(params: {
  repo: WebAuthnRepository;
  crypto: WebAuthnCryptoAdapter;
  logger?: DiagnosticLogger;
  purpose: 'registration' | 'authentication';
  ownerUserId: string;
  ownerEmail: string;
  sessionId: string | null;
  originConfig: OriginConfig;
  nowMs?: number;
}): Promise<ServiceResult> {
  const log = params.logger ?? defaultDiagnosticLogger;
  const { repo, crypto, purpose, ownerUserId, ownerEmail, sessionId, originConfig } = params;
  const nowMs = params.nowMs ?? Date.now();

  if (purpose === 'registration' && (!sessionId || !UUID_REGEX.test(sessionId))) {
    log('warn', 'webauthn.challenge.session_required', {
      purpose,
      rp_id: originConfig.rpId,
      origin: originConfig.origin,
      has_session_id: Boolean(sessionId),
    });
    return {
      status: 401,
      body: {
        success: false,
        code: 'UNAUTHORIZED_SESSION',
        error: 'An active authorized owner session is required to register a passkey.',
      },
    };
  }

  // Opportunistic expired challenge cleanup (non-blocking for ceremony)
  try {
    const cleaned = await repo.cleanupExpiredChallenges();
    if (cleaned > 0) {
      log('info', 'webauthn.challenge.cleanup', { deleted_count: cleaned });
    }
  } catch (cleanupErr) {
    log('warn', 'webauthn.challenge.cleanup_failed', {
      message: cleanupErr instanceof Error ? cleanupErr.message : 'Cleanup error',
    });
  }

  const lockStatus = await repo.isLockedOut(ownerUserId);
  if (lockStatus.locked) {
    log('warn', 'webauthn.challenge.locked_out', {
      purpose,
      rp_id: originConfig.rpId,
      remaining_seconds: lockStatus.remainingSeconds ?? 0,
    });
    return {
      status: 429,
      body: {
        success: false,
        error: 'Account is locked. Cannot issue challenge.',
        locked_until: lockStatus.lockedUntil,
        remaining_seconds: lockStatus.remainingSeconds,
      },
    };
  }

  let domainPasskeys: StoredPasskeyRow[];
  try {
    domainPasskeys = await repo.listPasskeysForRpId(ownerUserId, originConfig.rpId);
  } catch (err) {
    log('error', 'webauthn.passkey.list_failed', {
      purpose,
      rp_id: originConfig.rpId,
      message: err instanceof Error ? err.message : 'Query failed',
    });
    return {
      status: 500,
      body: {
        success: false,
        error: 'Failed to query registered passkeys',
      },
    };
  }

  const expiresAt = new Date(nowMs + WEBAUTHN_CHALLENGE_TTL_MS).toISOString();

  if (purpose === 'registration') {
    const options = await crypto.generateRegistrationOptions({
      rpName: 'The Second Brain',
      rpID: originConfig.rpId,
      userName: ownerEmail,
      userID: new TextEncoder().encode(ownerUserId),
      userDisplayName: 'Renish',
      excludeCredentials: domainPasskeys.map((p) => ({
        id: p.credential_id,
        transports: normalizeTransports(p.transports),
      })),
    });

    log('info', 'webauthn.challenge.generated', {
      purpose,
      has_user_id: Boolean(ownerUserId),
      has_session_id: Boolean(sessionId),
      excluded_count: domainPasskeys.length,
    });

    try {
      const inserted = await repo.insertChallenge({
        userId: ownerUserId,
        sessionId,
        purpose: 'registration',
        challenge: options.challenge,
        origin: originConfig.origin,
        rpId: originConfig.rpId,
        expiresAt,
      });

      if (!inserted?.id) {
        throw new Error('Challenge insert did not return an ID');
      }

      log('info', 'webauthn.challenge.persisted', {
        challenge_id: inserted.id,
        purpose,
        rp_id: originConfig.rpId,
        origin: originConfig.origin,
        expires_at: expiresAt,
      });

      return {
        status: 200,
        body: {
          success: true,
          challenge_id: inserted.id,
          purpose: 'registration',
          challenge: options.challenge,
          rp: { id: originConfig.rpId, name: options.rp.name },
          user: options.user,
          pubKeyCredParams: options.pubKeyCredParams,
          excludeCredentials: options.excludeCredentials ?? [],
          authenticatorSelection: options.authenticatorSelection,
          timeout: options.timeout,
          expires_at: expiresAt,
        },
      };
    } catch (persistErr) {
      log('error', 'webauthn.challenge.persist_failed', {
        purpose,
        rp_id: originConfig.rpId,
        origin: originConfig.origin,
        message: persistErr instanceof Error ? persistErr.message : 'Database insert failed',
      });
      return {
        status: 500,
        body: {
          success: false,
          code: 'CHALLENGE_PERSISTENCE_FAILED',
          error: 'Failed to persist WebAuthn registration challenge. Please retry.',
        },
      };
    }
  }

  // Authentication challenge
  if (domainPasskeys.length === 0) {
    log('warn', 'webauthn.challenge.no_compatible_passkey', {
      purpose: 'authentication',
      rp_id: originConfig.rpId,
      origin: originConfig.origin,
    });
    return {
      status: 400,
      body: {
        success: false,
        code: 'NO_COMPATIBLE_PASSKEY',
        rp_id: originConfig.rpId,
        error: `No passkey is registered for "${originConfig.rpId}". Please unlock with your 6-digit PIN and register a passkey in Settings.`,
      },
    };
  }

  const options = await crypto.generateAuthenticationOptions({
    rpID: originConfig.rpId,
    allowCredentials: domainPasskeys.map((p) => ({
      id: p.credential_id,
      transports: normalizeTransports(p.transports),
    })),
  });

  log('info', 'webauthn.challenge.generated', {
    purpose: 'authentication',
    has_user_id: Boolean(ownerUserId),
    allowed_count: domainPasskeys.length,
  });

  try {
    const inserted = await repo.insertChallenge({
      userId: ownerUserId,
      sessionId: null,
      purpose: 'authentication',
      challenge: options.challenge,
      origin: originConfig.origin,
      rpId: originConfig.rpId,
      expiresAt,
    });

    if (!inserted?.id) {
      throw new Error('Challenge insert did not return an ID');
    }

    log('info', 'webauthn.challenge.persisted', {
      challenge_id: inserted.id,
      purpose: 'authentication',
      rp_id: originConfig.rpId,
      origin: originConfig.origin,
      expires_at: expiresAt,
    });

    return {
      status: 200,
      body: {
        success: true,
        challenge_id: inserted.id,
        purpose: 'authentication',
        challenge: options.challenge,
        rp: { id: originConfig.rpId, name: 'The Second Brain' },
        rpId: originConfig.rpId,
        allowCredentials: options.allowCredentials ?? [],
        userVerification: options.userVerification,
        timeout: options.timeout,
        expires_at: expiresAt,
        user: { id: '', name: ownerEmail, displayName: 'Renish' },
      },
    };
  } catch (persistErr) {
    log('error', 'webauthn.challenge.persist_failed', {
      purpose: 'authentication',
      rp_id: originConfig.rpId,
      origin: originConfig.origin,
      message: persistErr instanceof Error ? persistErr.message : 'Database insert failed',
    });
    return {
      status: 500,
      body: {
        success: false,
        code: 'CHALLENGE_PERSISTENCE_FAILED',
        error: 'Failed to persist WebAuthn authentication challenge. Please retry.',
      },
    };
  }
}

export async function completePasskeyRegistration(params: {
  repo: WebAuthnRepository;
  crypto: WebAuthnCryptoAdapter;
  logger?: DiagnosticLogger;
  userId: string;
  sessionId: string | null;
  originConfig: OriginConfig;
  challengeId: string | null | undefined;
  credential: Record<string, unknown> | undefined;
  deviceLabel: string | undefined;
}): Promise<ServiceResult> {
  const log = params.logger ?? defaultDiagnosticLogger;
  const { repo, crypto, userId, sessionId, originConfig, challengeId, credential, deviceLabel } =
    params;

  const responseObj =
    credential && typeof credential.response === 'object' && credential.response !== null
      ? (credential.response as Record<string, unknown>)
      : null;

  if (
    !credential?.id ||
    !credential?.rawId ||
    !responseObj?.clientDataJSON ||
    !responseObj?.attestationObject ||
    !deviceLabel?.trim()
  ) {
    log('warn', 'webauthn.registration.invalid_payload', {
      has_id: Boolean(credential?.id),
      has_raw_id: Boolean(credential?.rawId),
      has_client_data: Boolean(responseObj?.clientDataJSON),
      has_attestation: Boolean(responseObj?.attestationObject),
      has_device_label: Boolean(deviceLabel?.trim()),
    });
    return {
      status: 400,
      body: { success: false, error: 'Incomplete passkey registration payload' },
    };
  }

  if (!challengeId || !UUID_REGEX.test(challengeId)) {
    log('warn', 'webauthn.challenge.missing_id', {
      purpose: 'registration',
      rp_id: originConfig.rpId,
      origin: originConfig.origin,
    });
    return {
      status: 400,
      body: {
        success: false,
        code: 'MISSING_CHALLENGE_ID',
        error:
          'Missing registration challenge ID. Please refresh the page to load the latest version and try again.',
      },
    };
  }

  if (!sessionId || !UUID_REGEX.test(sessionId)) {
    return {
      status: 401,
      body: {
        success: false,
        code: 'UNAUTHORIZED_SESSION',
        error: 'An active authorized owner session is required to register a passkey.',
      },
    };
  }

  log('info', 'webauthn.challenge.lookup', {
    purpose: 'registration',
    has_challenge_id: Boolean(challengeId),
    has_session_id: Boolean(sessionId),
  });

  let consumed: ConsumeChallengeResult;
  try {
    consumed = await repo.consumeChallenge({
      challengeId,
      userId,
      purpose: 'registration',
      sessionId,
    });
  } catch (consumeErr) {
    log('error', 'webauthn.challenge.consume_failed', {
      challenge_id: challengeId,
      purpose: 'registration',
      message: consumeErr instanceof Error ? consumeErr.message : 'Consume RPC failed',
    });
    return {
      status: 500,
      body: { success: false, error: 'Failed to retrieve registration challenge' },
    };
  }

  if (!consumed.found) {
    log('warn', 'webauthn.challenge.consume_rejected', {
      challenge_id: challengeId,
      purpose: 'registration',
      reason: consumed.reason,
    });
    return {
      status: 400,
      body: {
        success: false,
        code: 'CHALLENGE_NOT_FOUND',
        error: 'No active registration challenge found',
      },
    };
  }

  if (!consumed.consumed) {
    if (consumed.reason === 'expired') {
      log('warn', 'webauthn.challenge.expired', {
        challenge_id: challengeId,
        purpose: 'registration',
        expires_at: consumed.expires_at,
      });
      return {
        status: 400,
        body: {
          success: false,
          code: 'CHALLENGE_EXPIRED',
          error: 'Registration challenge expired. Please retry registration.',
        },
      };
    }

    if (consumed.reason === 'already_consumed') {
      log('warn', 'webauthn.challenge.consume_rejected', {
        challenge_id: challengeId,
        purpose: 'registration',
        reason: 'already_consumed',
      });
      return {
        status: 400,
        body: {
          success: false,
          code: 'CHALLENGE_ALREADY_USED',
          error: 'Registration challenge has already been used. Please retry registration.',
        },
      };
    }

    if (consumed.reason === 'session_mismatch') {
      log('warn', 'webauthn.challenge.validation_failed', {
        challenge_id: challengeId,
        purpose: 'registration',
        reason: 'session_mismatch',
      });
      return {
        status: 403,
        body: {
          success: false,
          code: 'SESSION_MISMATCH',
          error:
            'Registration challenge was issued for a different session. Please retry passkey enrollment.',
        },
      };
    }

    log('warn', 'webauthn.challenge.validation_failed', {
      challenge_id: challengeId,
      purpose: 'registration',
      reason: consumed.reason,
      actual_purpose: consumed.actual_purpose,
    });
    return {
      status: 400,
      body: {
        success: false,
        code: 'CHALLENGE_PURPOSE_MISMATCH',
        error: 'Invalid challenge purpose for passkey registration.',
      },
    };
  }

  log('info', 'webauthn.challenge.consumed', {
    challenge_id: consumed.id,
    purpose: consumed.purpose,
    expires_at: consumed.expires_at,
  });

  if (consumed.origin !== originConfig.origin || consumed.rp_id !== originConfig.rpId) {
    log('warn', 'webauthn.challenge.validation_failed', {
      challenge_id: consumed.id,
      purpose: 'registration',
      reason: 'origin_or_rp_id_mismatch',
      expected_rp_id: consumed.rp_id,
      actual_rp_id: originConfig.rpId,
      expected_origin: consumed.origin,
      actual_origin: originConfig.origin,
    });
    return {
      status: 403,
      body: {
        success: false,
        code: 'RP_ID_MISMATCH',
        error: `Domain mismatch: registration challenge was issued for "${consumed.rp_id}" (${consumed.origin}) but submitted from "${originConfig.rpId}" (${originConfig.origin}).`,
      },
    };
  }

  log('info', 'webauthn.challenge.validated', {
    challenge_id: consumed.id,
    purpose: 'registration',
    rp_id: originConfig.rpId,
    origin: originConfig.origin,
  });

  let verification: Awaited<ReturnType<WebAuthnCryptoAdapter['verifyRegistrationResponse']>>;
  try {
    verification = await crypto.verifyRegistrationResponse({
      response: credential,
      expectedChallenge: consumed.challenge,
      expectedOrigin: originConfig.origin,
      expectedRPID: originConfig.rpId,
      requireUserVerification: true,
    });
  } catch (verifyErr) {
    const errMsg =
      verifyErr instanceof Error ? verifyErr.message : 'Passkey registration verification failed';
    const isOriginOrRpMismatch =
      errMsg.toLowerCase().includes('origin') || errMsg.toLowerCase().includes('rp id');
    log('warn', 'webauthn.registration.verify_failed', {
      purpose: 'registration',
      reason: isOriginOrRpMismatch ? 'origin_or_rp_id_mismatch' : 'verified_false',
      error_category: categorizeEdgeError(verifyErr),
    });
    return {
      status: isOriginOrRpMismatch ? 403 : 400,
      body: {
        success: false,
        code: isOriginOrRpMismatch ? 'RP_ID_MISMATCH' : 'WEBAUTHN_VERIFICATION_FAILED',
        error: errMsg,
      },
    };
  }

  if (!verification.verified || !verification.credential) {
    log('warn', 'webauthn.registration.verify_failed', {
      challenge_id: consumed.id,
      rp_id: originConfig.rpId,
      reason: 'verified_false',
    });
    return {
      status: 400,
      body: {
        success: false,
        code: 'WEBAUTHN_VERIFICATION_FAILED',
        error: 'Passkey registration could not be verified',
      },
    };
  }

  const verifiedCred = verification.credential;
  const transports = verifiedCred.transports?.length
    ? verifiedCred.transports
    : normalizeTransports(responseObj.transports);

  log('info', 'webauthn.registration.verified', {
    challenge_id: consumed.id,
    rp_id: originConfig.rpId,
    counter: verifiedCred.counter,
    transports,
  });

  try {
    await repo.insertPasskey({
      userId,
      credentialId: verifiedCred.id,
      publicKey: verifiedCred.publicKeyBase64Url,
      counter: verifiedCred.counter,
      deviceLabel: deviceLabel.trim(),
      transports,
      rpId: originConfig.rpId,
      origin: originConfig.origin,
    });

    log('info', 'webauthn.passkey.persisted', {
      purpose: 'registration',
      has_device_label: Boolean(deviceLabel.trim()),
    });
  } catch (insertErr) {
    log('error', 'webauthn.passkey.persist_failed', {
      purpose: 'registration',
      error_category: categorizeEdgeError(insertErr),
    });
    return {
      status: 500,
      body: { success: false, error: 'Failed to register passkey' },
    };
  }

  return {
    status: 200,
    body: {
      success: true,
      rp_id: originConfig.rpId,
      message: 'Passkey registered successfully',
    },
  };
}

export async function completePasskeyAuthentication(params: {
  repo: WebAuthnRepository;
  crypto: WebAuthnCryptoAdapter;
  logger?: DiagnosticLogger;
  ownerUserId: string;
  originConfig: OriginConfig;
  challengeId: string | null | undefined;
  credential: Record<string, unknown> | undefined;
}): Promise<ServiceResult> {
  const log = params.logger ?? defaultDiagnosticLogger;
  const { repo, crypto, ownerUserId, originConfig, challengeId, credential } = params;

  const responseObj =
    credential && typeof credential.response === 'object' && credential.response !== null
      ? (credential.response as Record<string, unknown>)
      : null;

  if (
    !credential?.id ||
    typeof credential.id !== 'string' ||
    !responseObj?.clientDataJSON ||
    !responseObj?.authenticatorData ||
    !responseObj?.signature
  ) {
    return {
      status: 400,
      body: { success: false, error: 'Incomplete passkey authentication payload' },
    };
  }

  if (!challengeId || !UUID_REGEX.test(challengeId)) {
    log('warn', 'webauthn.challenge.missing_id', {
      purpose: 'authentication',
      rp_id: originConfig.rpId,
      origin: originConfig.origin,
    });
    return {
      status: 400,
      body: {
        success: false,
        code: 'MISSING_CHALLENGE_ID',
        error:
          'Missing authentication challenge ID. Please refresh the page to load the latest version and try again.',
      },
    };
  }

  // Check lockout status first without consuming an attempt on non-credential errors
  const lockStatus = await repo.isLockedOut(ownerUserId);
  if (lockStatus.locked) {
    return {
      status: 429,
      body: {
        success: false,
        error: 'Account is temporarily locked due to too many failed attempts',
        locked_until: lockStatus.lockedUntil,
        remaining_seconds: lockStatus.remainingSeconds,
      },
    };
  }

  log('info', 'webauthn.challenge.lookup', {
    challenge_id: challengeId,
    purpose: 'authentication',
    rp_id: originConfig.rpId,
    origin: originConfig.origin,
  });

  let consumed: ConsumeChallengeResult;
  try {
    consumed = await repo.consumeChallenge({
      challengeId,
      userId: ownerUserId,
      purpose: 'authentication',
      sessionId: null,
    });
  } catch (consumeErr) {
    log('error', 'webauthn.challenge.consume_failed', {
      challenge_id: challengeId,
      purpose: 'authentication',
      message: consumeErr instanceof Error ? consumeErr.message : 'Consume RPC failed',
    });
    return {
      status: 500,
      body: { success: false, error: 'Failed to retrieve authentication challenge' },
    };
  }

  if (!consumed.found) {
    log('warn', 'webauthn.challenge.consume_rejected', {
      challenge_id: challengeId,
      purpose: 'authentication',
      reason: consumed.reason,
    });
    return {
      status: 400,
      body: {
        success: false,
        code: 'CHALLENGE_NOT_FOUND',
        error: 'No active authentication challenge found',
      },
    };
  }

  if (!consumed.consumed) {
    if (consumed.reason === 'expired') {
      log('warn', 'webauthn.challenge.expired', {
        challenge_id: challengeId,
        purpose: 'authentication',
        expires_at: consumed.expires_at,
      });
      return {
        status: 400,
        body: {
          success: false,
          code: 'CHALLENGE_EXPIRED',
          error: 'Authentication challenge expired. Please retry.',
        },
      };
    }

    if (consumed.reason === 'already_consumed') {
      log('warn', 'webauthn.challenge.consume_rejected', {
        challenge_id: challengeId,
        purpose: 'authentication',
        reason: 'already_consumed',
      });
      return {
        status: 400,
        body: {
          success: false,
          code: 'CHALLENGE_ALREADY_USED',
          error: 'Authentication challenge has already been used. Please retry.',
        },
      };
    }

    log('warn', 'webauthn.challenge.validation_failed', {
      challenge_id: challengeId,
      purpose: 'authentication',
      reason: consumed.reason,
    });
    return {
      status: 400,
      body: {
        success: false,
        code: 'CHALLENGE_PURPOSE_MISMATCH',
        error: 'Invalid challenge purpose for passkey authentication.',
      },
    };
  }

  log('info', 'webauthn.challenge.consumed', {
    challenge_id: consumed.id,
    purpose: consumed.purpose,
    expires_at: consumed.expires_at,
  });

  if (consumed.origin !== originConfig.origin || consumed.rp_id !== originConfig.rpId) {
    log('warn', 'webauthn.challenge.validation_failed', {
      challenge_id: consumed.id,
      purpose: 'authentication',
      reason: 'origin_or_rp_id_mismatch',
      expected_rp_id: consumed.rp_id,
      actual_rp_id: originConfig.rpId,
      expected_origin: consumed.origin,
      actual_origin: originConfig.origin,
    });
    return {
      status: 403,
      body: {
        success: false,
        code: 'RP_ID_MISMATCH',
        error: `Domain mismatch: authentication challenge was issued for "${consumed.rp_id}" (${consumed.origin}) but submitted from "${originConfig.rpId}" (${originConfig.origin}).`,
      },
    };
  }

  log('info', 'webauthn.challenge.validated', {
    challenge_id: consumed.id,
    purpose: 'authentication',
    rp_id: originConfig.rpId,
    origin: originConfig.origin,
  });

  const passkey = await repo.findPasskeyByCredentialId(ownerUserId, credential.id);
  if (!passkey) {
    log('warn', 'webauthn.auth.passkey_not_found', {
      challenge_id: consumed.id,
      rp_id: originConfig.rpId,
    });
    return {
      status: 401,
      body: {
        success: false,
        code: 'PASSKEY_NOT_FOUND',
        error: `Passkey not recognized for "${originConfig.rpId}". Please unlock with your 6-digit PIN and register a passkey in Settings.`,
      },
    };
  }

  if ((passkey.rp_id || 'localhost') !== originConfig.rpId) {
    log('warn', 'webauthn.auth.rp_id_mismatch', {
      challenge_id: consumed.id,
      passkey_rp_id: passkey.rp_id || 'localhost',
      expected_rp_id: originConfig.rpId,
    });
    return {
      status: 403,
      body: {
        success: false,
        code: 'RP_ID_MISMATCH',
        error: `Incompatible passkey: this credential belongs to "${passkey.rp_id || 'localhost'}" and cannot be used on "${originConfig.rpId}". Please unlock with your PIN and register a passkey in Settings for this domain.`,
      },
    };
  }

  // Reserve an attempt only now that challenge, origin/RP ID, and passkey lookup
  // succeeded; non-credential ceremony errors must never trigger false lockouts.
  const reservation = await repo.reserveAuthAttempt();
  if (!reservation.allowed) {
    return {
      status: 429,
      body: {
        success: false,
        error:
          reservation.error || 'Account is temporarily locked due to too many failed attempts',
        locked_until: reservation.lockedUntil,
        remaining_seconds: reservation.remainingSeconds,
      },
    };
  }

  let verification: Awaited<ReturnType<WebAuthnCryptoAdapter['verifyAuthenticationResponse']>>;
  try {
    verification = await crypto.verifyAuthenticationResponse({
      response: credential,
      expectedChallenge: consumed.challenge,
      expectedOrigin: originConfig.origin,
      expectedRPID: originConfig.rpId,
      requireUserVerification: true,
      storedCredential: {
        id: passkey.credential_id,
        publicKeyStored: passkey.public_key,
        counter: Number(passkey.counter || 0),
        transports: passkey.transports,
      },
    });
  } catch (verifyErr) {
    const errMsg =
      verifyErr instanceof Error ? verifyErr.message : 'Passkey signature verification failed';
    const isOriginOrRpMismatch =
      errMsg.toLowerCase().includes('origin') || errMsg.toLowerCase().includes('rp id');
    log('warn', 'webauthn.auth.verify_failed', {
      purpose: 'authentication',
      reason: isOriginOrRpMismatch ? 'origin_or_rp_id_mismatch' : 'verified_false',
      error_category: categorizeEdgeError(verifyErr),
    });
    return {
      status: isOriginOrRpMismatch ? 403 : 401,
      body: {
        success: false,
        code: isOriginOrRpMismatch ? 'RP_ID_MISMATCH' : 'WEBAUTHN_VERIFICATION_FAILED',
        error: errMsg,
      },
    };
  }

  if (!verification.verified) {
    log('warn', 'webauthn.auth.verify_failed', {
      challenge_id: consumed.id,
      rp_id: originConfig.rpId,
      reason: 'verified_false',
    });
    return {
      status: 401,
      body: {
        success: false,
        code: 'WEBAUTHN_VERIFICATION_FAILED',
        error: 'Passkey signature verification failed',
      },
    };
  }

  const counterResult = await repo.verifyAndUpdateCounter(
    passkey.credential_id,
    verification.newCounter
  );
  if (!counterResult.valid) {
    log('warn', 'webauthn.auth.counter_rejected', {
      challenge_id: consumed.id,
      rp_id: originConfig.rpId,
      reason: counterResult.error,
    });
    return {
      status: 401,
      body: {
        success: false,
        code: 'REPLAY_DETECTED',
        error: counterResult.error || 'Passkey counter verification failed',
      },
    };
  }

  log('info', 'webauthn.auth.verified', {
    challenge_id: consumed.id,
    rp_id: originConfig.rpId,
    origin: originConfig.origin,
    new_counter: verification.newCounter,
  });

  try {
    await repo.resetAuthAttempts();
  } catch {
    log('error', 'webauthn.auth.reset_attempts_failed', {
      error_category: 'DATABASE_ERROR',
    });
    return {
      status: 500,
      body: {
        success: false,
        code: 'RESET_ATTEMPTS_FAILED',
        error: 'Failed to finalize authentication state. Please try again.',
      },
    };
  }

  return {
    status: 200,
    body: {
      success: true,
      rp_id: originConfig.rpId,
    },
  };
}
