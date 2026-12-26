import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  completePasskeyAuthentication,
  completePasskeyRegistration,
  issueWebAuthnChallenge,
  WEBAUTHN_CHALLENGE_TTL_MS,
  type ConsumeChallengeResult,
  type DiagnosticLogger,
  type StoredPasskeyRow,
  type WebAuthnCryptoAdapter,
  type WebAuthnRepository,
} from '../supabase/functions/auth-gate/webauthnService.ts';
import {
  buildTrustedWebAuthnAllowlist,
  resolveRequestOriginConfig,
} from '../supabase/functions/auth-gate/webauthnConfig.ts';

const OWNER_ID = 'b7260e47-cc13-47bd-8204-69e9bd0d5db3';
const OWNER_EMAIL = 'renish.bhuva.07@gmail.com';
const SESSION_IPHONE = '11111111-1111-4111-8111-111111111111';
const SESSION_MACBOOK = '22222222-2222-4222-8222-222222222222';
const PROD_ORIGIN = 'https://thesecondbraiin.vercel.app';
const PROD_RP_ID = 'thesecondbraiin.vercel.app';
const LOCAL_ORIGIN = 'http://localhost:5173';
const LOCAL_RP_ID = 'localhost';

interface ChallengeRow {
  id: string;
  user_id: string;
  session_id: string | null;
  purpose: 'registration' | 'authentication';
  challenge: string;
  origin: string;
  rp_id: string;
  expires_at: string;
  consumed_at: string | null;
  created_at: string;
}

class InMemoryWebAuthnRepo implements WebAuthnRepository {
  challenges = new Map<string, ChallengeRow>();
  passkeys = new Map<string, StoredPasskeyRow>();
  nowMs = Date.now();
  lockedUntil: string | null = null;
  failedAttempts = 0;
  failNextChallengeInsert = false;
  failNextPasskeyInsert = false;

  async isLockedOut() {
    if (this.lockedUntil && new Date(this.lockedUntil).getTime() > this.nowMs) {
      return {
        locked: true,
        lockedUntil: this.lockedUntil,
        remainingSeconds: Math.ceil((new Date(this.lockedUntil).getTime() - this.nowMs) / 1000),
      };
    }
    return { locked: false };
  }

  async reserveAuthAttempt() {
    const lock = await this.isLockedOut();
    if (lock.locked) {
      return {
        allowed: false,
        error: 'Account is temporarily locked',
        lockedUntil: lock.lockedUntil,
        remainingSeconds: lock.remainingSeconds,
      };
    }
    this.failedAttempts += 1;
    if (this.failedAttempts >= 5) {
      this.lockedUntil = new Date(this.nowMs + 15 * 60 * 1000).toISOString();
    }
    return { allowed: true };
  }

  async resetAuthAttempts() {
    this.failedAttempts = 0;
    this.lockedUntil = null;
  }

  async listPasskeysForRpId(_userId: string, rpId: string) {
    return Array.from(this.passkeys.values()).filter((p) => p.rp_id === rpId);
  }

  async findPasskeyByCredentialId(_userId: string, credentialId: string) {
    return this.passkeys.get(credentialId) ?? null;
  }

  async insertChallenge(input: {
    userId: string;
    sessionId: string | null;
    purpose: 'registration' | 'authentication';
    challenge: string;
    origin: string;
    rpId: string;
    expiresAt: string;
  }) {
    if (this.failNextChallengeInsert) {
      this.failNextChallengeInsert = false;
      throw new Error('Simulated DB error inserting challenge');
    }
    const id = crypto.randomUUID();
    this.challenges.set(id, {
      id,
      user_id: input.userId,
      session_id: input.sessionId,
      purpose: input.purpose,
      challenge: input.challenge,
      origin: input.origin,
      rp_id: input.rpId,
      expires_at: input.expiresAt,
      consumed_at: null,
      created_at: new Date(this.nowMs).toISOString(),
    });
    return { id };
  }

  async consumeChallenge(input: {
    challengeId: string;
    userId: string;
    purpose: 'registration' | 'authentication';
    sessionId: string | null;
  }): Promise<ConsumeChallengeResult> {
    const row = this.challenges.get(input.challengeId);
    if (!row) {
      return { found: false, consumed: false, reason: 'not_found' };
    }
    if (row.user_id !== input.userId) {
      return { found: false, consumed: false, reason: 'owner_mismatch' };
    }
    if (row.purpose !== input.purpose) {
      return {
        found: true,
        consumed: false,
        reason: 'purpose_mismatch',
        expected_purpose: input.purpose,
        actual_purpose: row.purpose,
      };
    }
    if (
      row.purpose === 'registration' &&
      (!input.sessionId || !row.session_id || row.session_id !== input.sessionId)
    ) {
      return { found: true, consumed: false, reason: 'session_mismatch' };
    }
    if (row.consumed_at !== null) {
      return {
        found: true,
        consumed: false,
        reason: 'already_consumed',
        consumed_at: row.consumed_at,
      };
    }
    if (new Date(row.expires_at).getTime() < this.nowMs) {
      return {
        found: true,
        consumed: false,
        reason: 'expired',
        expires_at: row.expires_at,
      };
    }
    row.consumed_at = new Date(this.nowMs).toISOString();
    return {
      found: true,
      consumed: true,
      id: row.id,
      user_id: row.user_id,
      session_id: row.session_id,
      purpose: row.purpose,
      challenge: row.challenge,
      origin: row.origin,
      rp_id: row.rp_id,
      expires_at: row.expires_at,
      created_at: row.created_at,
    };
  }

  async cleanupExpiredChallenges() {
    let deleted = 0;
    for (const [id, row] of this.challenges.entries()) {
      const expMs = new Date(row.expires_at).getTime();
      if (expMs < this.nowMs - 5 * 60 * 1000) {
        this.challenges.delete(id);
        deleted += 1;
      }
    }
    return deleted;
  }

  async insertPasskey(input: {
    userId: string;
    credentialId: string;
    publicKey: string;
    counter: number;
    deviceLabel: string;
    transports: string[];
    rpId: string;
    origin: string;
  }) {
    if (this.failNextPasskeyInsert) {
      this.failNextPasskeyInsert = false;
      throw new Error('Simulated DB error inserting passkey');
    }
    this.passkeys.set(input.credentialId, {
      id: crypto.randomUUID(),
      credential_id: input.credentialId,
      public_key: input.publicKey,
      counter: input.counter,
      transports: input.transports,
      rp_id: input.rpId,
    });
  }

  async verifyAndUpdateCounter(credentialId: string, newCounter: number) {
    const row = this.passkeys.get(credentialId);
    if (!row) return { valid: false, error: 'Passkey not found' };
    if (row.counter > 0 && newCounter > 0 && newCounter <= row.counter) {
      return {
        valid: false,
        error: 'Potential replay attack: signature counter did not advance',
      };
    }
    row.counter = newCounter;
    return { valid: true };
  }
}

function toBase64Url(buf: Buffer | Uint8Array): string {
  return Buffer.from(buf).toString('base64url');
}

function fromBase64Url(str: string): Buffer {
  return Buffer.from(str, 'base64url');
}

function sha256(data: Buffer | string): Buffer {
  return crypto.createHash('sha256').update(data).digest();
}

function buildAuthData(rpId: string, counter: number, uv = true): Buffer {
  const rpIdHash = sha256(rpId);
  const flags = Buffer.from([0x01 | (uv ? 0x04 : 0x00)]); // UP + UV
  const counterBuf = Buffer.alloc(4);
  counterBuf.writeUInt32BE(counter, 0);
  return Buffer.concat([rpIdHash, flags, counterBuf]);
}

function createSimulatedClientPasskey(params: { rpId: string; origin: string }) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const credentialId = toBase64Url(crypto.randomBytes(32));

  return {
    credentialId,
    publicKeyBase64Url: toBase64Url(Buffer.from(publicKeyPem, 'utf8')),
    buildRegistrationResponse(challenge: string, transports: string[] = ['internal']) {
      const clientData = JSON.stringify({
        type: 'webauthn.create',
        challenge,
        origin: params.origin,
      });
      const authData = buildAuthData(params.rpId, 0, true);
      const attestationPayload = JSON.stringify({
        rpId: params.rpId,
        publicKeyPem,
        authData: toBase64Url(authData),
      });
      return {
        id: credentialId,
        rawId: credentialId,
        type: 'public-key',
        authenticatorAttachment: 'platform',
        response: {
          clientDataJSON: toBase64Url(Buffer.from(clientData, 'utf8')),
          attestationObject: toBase64Url(Buffer.from(attestationPayload, 'utf8')),
          transports,
        },
      };
    },
    buildAuthenticationResponse(challenge: string, counter: number, overrideRpId?: string) {
      const clientData = JSON.stringify({
        type: 'webauthn.get',
        challenge,
        origin: params.origin,
      });
      const clientDataBuf = Buffer.from(clientData, 'utf8');
      const authData = buildAuthData(overrideRpId ?? params.rpId, counter, true);
      const signedBytes = Buffer.concat([authData, sha256(clientDataBuf)]);
      const signature = crypto.sign('sha256', signedBytes, privateKey);
      return {
        id: credentialId,
        rawId: credentialId,
        type: 'public-key',
        authenticatorAttachment: 'platform',
        response: {
          clientDataJSON: toBase64Url(clientDataBuf),
          authenticatorData: toBase64Url(authData),
          signature: toBase64Url(signature),
          userHandle: toBase64Url(Buffer.from(OWNER_ID, 'utf8')),
        },
      };
    },
  };
}

/**
 * Cryptographic WebAuthn test adapter performing real ECDSA P-256 signature verification,
 * rpIdHash checks, clientDataJSON origin/challenge/type checks, and UV checks.
 */
const realCryptoAdapter: WebAuthnCryptoAdapter = {
  async generateRegistrationOptions(params) {
    return {
      challenge: toBase64Url(crypto.randomBytes(32)),
      rp: { id: params.rpID, name: params.rpName },
      user: {
        id: toBase64Url(params.userID),
        name: params.userName,
        displayName: params.userDisplayName,
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 },
        { type: 'public-key', alg: -257 },
      ],
      excludeCredentials: params.excludeCredentials.map((c) => ({
        id: c.id,
        type: 'public-key' as const,
        transports: c.transports,
      })),
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'preferred',
        userVerification: 'required',
      },
      timeout: 60000,
    };
  },

  async verifyRegistrationResponse(params) {
    const resp = params.response.response as Record<string, unknown>;
    const clientData = JSON.parse(fromBase64Url(String(resp.clientDataJSON)).toString('utf8'));
    if (clientData.type !== 'webauthn.create') {
      throw new Error('Unexpected clientData.type');
    }
    if (clientData.challenge !== params.expectedChallenge) {
      throw new Error('Registration challenge mismatch');
    }
    if (clientData.origin !== params.expectedOrigin) {
      throw new Error(`Unexpected registration response origin "${clientData.origin}"`);
    }

    const att = JSON.parse(fromBase64Url(String(resp.attestationObject)).toString('utf8'));
    const authData = fromBase64Url(att.authData);
    const rpIdHash = authData.subarray(0, 32);
    if (!rpIdHash.equals(sha256(params.expectedRPID))) {
      throw new Error(`Unexpected registration RP ID hash for "${params.expectedRPID}"`);
    }
    const flags = authData[32];
    if (params.requireUserVerification && (flags & 0x04) === 0) {
      throw new Error('User verification required');
    }
    const counter = authData.readUInt32BE(33);

    return {
      verified: true,
      credential: {
        id: String(params.response.id),
        publicKeyBase64Url: toBase64Url(Buffer.from(att.publicKeyPem, 'utf8')),
        counter,
        transports: Array.isArray(resp.transports) ? (resp.transports as string[]) : ['internal'],
      },
    };
  },

  async generateAuthenticationOptions(params) {
    return {
      challenge: toBase64Url(crypto.randomBytes(32)),
      rpId: params.rpID,
      allowCredentials: params.allowCredentials.map((c) => ({
        id: c.id,
        type: 'public-key' as const,
        transports: c.transports,
      })),
      userVerification: 'required',
      timeout: 60000,
    };
  },

  async verifyAuthenticationResponse(params) {
    const resp = params.response.response as Record<string, unknown>;
    const clientDataBuf = fromBase64Url(String(resp.clientDataJSON));
    const clientData = JSON.parse(clientDataBuf.toString('utf8'));

    if (clientData.type !== 'webauthn.get') {
      throw new Error('Unexpected clientData.type');
    }
    if (clientData.challenge !== params.expectedChallenge) {
      throw new Error('Authentication challenge mismatch');
    }
    if (clientData.origin !== params.expectedOrigin) {
      throw new Error(`Unexpected authentication response origin "${clientData.origin}"`);
    }

    const authData = fromBase64Url(String(resp.authenticatorData));
    if (!authData.subarray(0, 32).equals(sha256(params.expectedRPID))) {
      throw new Error(`Unexpected authentication RP ID hash for "${params.expectedRPID}"`);
    }
    const flags = authData[32];
    if (params.requireUserVerification && (flags & 0x04) === 0) {
      throw new Error('User verification required');
    }
    const newCounter = authData.readUInt32BE(33);

    const publicKeyPem = fromBase64Url(params.storedCredential.publicKeyStored).toString('utf8');
    const signedBytes = Buffer.concat([authData, sha256(clientDataBuf)]);
    const signature = fromBase64Url(String(resp.signature));
    const isValidSig = crypto.verify('sha256', signedBytes, publicKeyPem, signature);

    if (!isValidSig) {
      throw new Error('Invalid passkey assertion signature');
    }

    return { verified: true, newCounter };
  },
};

function createTestAllowlist() {
  return buildTrustedWebAuthnAllowlist({
    allowedOriginsRaw: `${PROD_ORIGIN},${LOCAL_ORIGIN}`,
    rpIdOverride: PROD_RP_ID,
    isLocalSupabaseDev: false,
  });
}

test('1. Successful production iPhone Face ID registration and authentication', async () => {
  const repo = new InMemoryWebAuthnRepo();
  const logs: Array<{ level: string; event: string; meta: Record<string, unknown> }> = [];
  const logger: DiagnosticLogger = (level, event, meta) => logs.push({ level, event, meta });

  const allowlist = createTestAllowlist();
  const originRes = resolveRequestOriginConfig(new Headers({ origin: PROD_ORIGIN }), allowlist);
  assert.equal(originRes.allowed, true);
  if (!originRes.allowed) return;

  const challengeRes = await issueWebAuthnChallenge({
    repo,
    crypto: realCryptoAdapter,
    logger,
    purpose: 'registration',
    ownerUserId: OWNER_ID,
    ownerEmail: OWNER_EMAIL,
    sessionId: SESSION_IPHONE,
    originConfig: originRes,
  });

  assert.equal(challengeRes.status, 200);
  const challengeId = String(challengeRes.body.challenge_id);
  const rawChallenge = String(challengeRes.body.challenge);
  assert.ok(challengeId);
  assert.deepEqual(challengeRes.body.rp, { id: PROD_RP_ID, name: 'The Second Brain' });

  const iphone = createSimulatedClientPasskey({ origin: PROD_ORIGIN, rpId: PROD_RP_ID });
  const regPayload = iphone.buildRegistrationResponse(rawChallenge, ['internal', 'hybrid']);

  const verifyReg = await completePasskeyRegistration({
    repo,
    crypto: realCryptoAdapter,
    logger,
    userId: OWNER_ID,
    sessionId: SESSION_IPHONE,
    originConfig: originRes,
    challengeId,
    credential: regPayload,
    deviceLabel: 'iPhone Face ID',
  });

  assert.equal(verifyReg.status, 200);
  assert.equal(verifyReg.body.rp_id, PROD_RP_ID);
  assert.equal(repo.passkeys.get(iphone.credentialId)?.rp_id, PROD_RP_ID);

  // Now authenticate with iPhone Face ID
  const authChallengeRes = await issueWebAuthnChallenge({
    repo,
    crypto: realCryptoAdapter,
    logger,
    purpose: 'authentication',
    ownerUserId: OWNER_ID,
    ownerEmail: OWNER_EMAIL,
    sessionId: null,
    originConfig: originRes,
  });

  assert.equal(authChallengeRes.status, 200);
  const authChallengeId = String(authChallengeRes.body.challenge_id);
  const authRawChallenge = String(authChallengeRes.body.challenge);
  const allowCreds = authChallengeRes.body.allowCredentials as Array<{ id: string }>;
  assert.equal(allowCreds.length, 1);
  assert.equal(allowCreds[0].id, iphone.credentialId);

  const authPayload = iphone.buildAuthenticationResponse(authRawChallenge, 1);
  const verifyAuth = await completePasskeyAuthentication({
    repo,
    crypto: realCryptoAdapter,
    logger,
    ownerUserId: OWNER_ID,
    originConfig: originRes,
    challengeId: authChallengeId,
    credential: authPayload,
  });

  assert.equal(verifyAuth.status, 200);
  assert.equal(repo.passkeys.get(iphone.credentialId)?.counter, 1);

  // Safe diagnostic logging verification: no raw challenges or signatures logged
  const serializedLogs = JSON.stringify(logs);
  assert.ok(!serializedLogs.includes(rawChallenge));
  assert.ok(!serializedLogs.includes(authRawChallenge));
  assert.ok(logs.some((l) => l.event === 'webauthn.challenge.persisted'));
  assert.ok(logs.some((l) => l.event === 'webauthn.challenge.consumed'));
  assert.ok(logs.some((l) => l.event === 'webauthn.passkey.persisted'));
});

test('2. Concurrent registration from iPhone and MacBook Touch ID succeeds independently', async () => {
  const repo = new InMemoryWebAuthnRepo();
  const originConfig = { origin: PROD_ORIGIN, rpId: PROD_RP_ID };

  const [iphoneChallenge, macChallenge] = await Promise.all([
    issueWebAuthnChallenge({
      repo,
      crypto: realCryptoAdapter,
      purpose: 'registration',
      ownerUserId: OWNER_ID,
      ownerEmail: OWNER_EMAIL,
      sessionId: SESSION_IPHONE,
      originConfig,
    }),
    issueWebAuthnChallenge({
      repo,
      crypto: realCryptoAdapter,
      purpose: 'registration',
      ownerUserId: OWNER_ID,
      ownerEmail: OWNER_EMAIL,
      sessionId: SESSION_MACBOOK,
      originConfig,
    }),
  ]);

  assert.equal(iphoneChallenge.status, 200);
  assert.equal(macChallenge.status, 200);
  assert.notEqual(iphoneChallenge.body.challenge_id, macChallenge.body.challenge_id);

  const iphone = createSimulatedClientPasskey(originConfig);
  const macbook = createSimulatedClientPasskey(originConfig);

  // Verify out-of-order: MacBook finishes first, iPhone finishes second
  const macVerify = await completePasskeyRegistration({
    repo,
    crypto: realCryptoAdapter,
    userId: OWNER_ID,
    sessionId: SESSION_MACBOOK,
    originConfig,
    challengeId: String(macChallenge.body.challenge_id),
    credential: macbook.buildRegistrationResponse(String(macChallenge.body.challenge), ['internal']),
    deviceLabel: 'MacBook Touch ID',
  });
  const iphoneVerify = await completePasskeyRegistration({
    repo,
    crypto: realCryptoAdapter,
    userId: OWNER_ID,
    sessionId: SESSION_IPHONE,
    originConfig,
    challengeId: String(iphoneChallenge.body.challenge_id),
    credential: iphone.buildRegistrationResponse(String(iphoneChallenge.body.challenge), ['internal']),
    deviceLabel: 'iPhone Face ID',
  });

  assert.equal(macVerify.status, 200);
  assert.equal(iphoneVerify.status, 200);
  assert.equal(repo.passkeys.size, 2);
});

test('3. Concurrent authentication and registration do not interfere', async () => {
  const repo = new InMemoryWebAuthnRepo();
  const originConfig = { origin: PROD_ORIGIN, rpId: PROD_RP_ID };

  const existingMac = createSimulatedClientPasskey(originConfig);
  repo.passkeys.set(existingMac.credentialId, {
    id: crypto.randomUUID(),
    credential_id: existingMac.credentialId,
    public_key: existingMac.publicKeyBase64Url,
    counter: 0,
    transports: ['internal'],
    rp_id: PROD_RP_ID,
  });

  const regChallenge = await issueWebAuthnChallenge({
    repo,
    crypto: realCryptoAdapter,
    purpose: 'registration',
    ownerUserId: OWNER_ID,
    ownerEmail: OWNER_EMAIL,
    sessionId: SESSION_MACBOOK,
    originConfig,
  });
  const authChallenge = await issueWebAuthnChallenge({
    repo,
    crypto: realCryptoAdapter,
    purpose: 'authentication',
    ownerUserId: OWNER_ID,
    ownerEmail: OWNER_EMAIL,
    sessionId: null,
    originConfig,
  });

  const iphone = createSimulatedClientPasskey(originConfig);
  const [authResult, regResult] = await Promise.all([
    completePasskeyAuthentication({
      repo,
      crypto: realCryptoAdapter,
      ownerUserId: OWNER_ID,
      originConfig,
      challengeId: String(authChallenge.body.challenge_id),
      credential: existingMac.buildAuthenticationResponse(String(authChallenge.body.challenge), 0),
    }),
    completePasskeyRegistration({
      repo,
      crypto: realCryptoAdapter,
      userId: OWNER_ID,
      sessionId: SESSION_MACBOOK,
      originConfig,
      challengeId: String(regChallenge.body.challenge_id),
      credential: iphone.buildRegistrationResponse(String(regChallenge.body.challenge)),
      deviceLabel: 'iPhone Face ID',
    }),
  ]);

  assert.equal(authResult.status, 200);
  assert.equal(regResult.status, 200);
});

test('4. Expired challenge (beyond 5-minute TTL) is rejected', async () => {
  const repo = new InMemoryWebAuthnRepo();
  const originConfig = { origin: PROD_ORIGIN, rpId: PROD_RP_ID };

  const challengeRes = await issueWebAuthnChallenge({
    repo,
    crypto: realCryptoAdapter,
    purpose: 'registration',
    ownerUserId: OWNER_ID,
    ownerEmail: OWNER_EMAIL,
    sessionId: SESSION_IPHONE,
    originConfig,
    nowMs: repo.nowMs,
  });

  // Advance past 5-minute TTL
  repo.nowMs += WEBAUTHN_CHALLENGE_TTL_MS + 1000;

  const iphone = createSimulatedClientPasskey(originConfig);
  const verify = await completePasskeyRegistration({
    repo,
    crypto: realCryptoAdapter,
    userId: OWNER_ID,
    sessionId: SESSION_IPHONE,
    originConfig,
    challengeId: String(challengeRes.body.challenge_id),
    credential: iphone.buildRegistrationResponse(String(challengeRes.body.challenge)),
    deviceLabel: 'iPhone Face ID',
  });

  assert.equal(verify.status, 400);
  assert.equal(verify.body.code, 'CHALLENGE_EXPIRED');
});

test('5. Missing or unknown challenge IDs are rejected cleanly', async () => {
  const repo = new InMemoryWebAuthnRepo();
  const originConfig = { origin: PROD_ORIGIN, rpId: PROD_RP_ID };
  const iphone = createSimulatedClientPasskey(originConfig);

  const missingId = await completePasskeyRegistration({
    repo,
    crypto: realCryptoAdapter,
    userId: OWNER_ID,
    sessionId: SESSION_IPHONE,
    originConfig,
    challengeId: null,
    credential: iphone.buildRegistrationResponse('dummy'),
    deviceLabel: 'iPhone Face ID',
  });
  assert.equal(missingId.status, 400);
  assert.equal(missingId.body.code, 'MISSING_CHALLENGE_ID');

  const unknownId = await completePasskeyRegistration({
    repo,
    crypto: realCryptoAdapter,
    userId: OWNER_ID,
    sessionId: SESSION_IPHONE,
    originConfig,
    challengeId: crypto.randomUUID(),
    credential: iphone.buildRegistrationResponse('dummy'),
    deviceLabel: 'iPhone Face ID',
  });
  assert.equal(unknownId.status, 400);
  assert.equal(unknownId.body.code, 'CHALLENGE_NOT_FOUND');
});

test('6. Duplicate verification requests and replay attacks are rejected', async () => {
  const repo = new InMemoryWebAuthnRepo();
  const originConfig = { origin: PROD_ORIGIN, rpId: PROD_RP_ID };

  const challengeRes = await issueWebAuthnChallenge({
    repo,
    crypto: realCryptoAdapter,
    purpose: 'registration',
    ownerUserId: OWNER_ID,
    ownerEmail: OWNER_EMAIL,
    sessionId: SESSION_IPHONE,
    originConfig,
  });

  const iphone = createSimulatedClientPasskey(originConfig);
  const regPayload = iphone.buildRegistrationResponse(String(challengeRes.body.challenge));

  const [first, second] = await Promise.all([
    completePasskeyRegistration({
      repo,
      crypto: realCryptoAdapter,
      userId: OWNER_ID,
      sessionId: SESSION_IPHONE,
      originConfig,
      challengeId: String(challengeRes.body.challenge_id),
      credential: regPayload,
      deviceLabel: 'iPhone Face ID',
    }),
    completePasskeyRegistration({
      repo,
      crypto: realCryptoAdapter,
      userId: OWNER_ID,
      sessionId: SESSION_IPHONE,
      originConfig,
      challengeId: String(challengeRes.body.challenge_id),
      credential: regPayload,
      deviceLabel: 'iPhone Face ID',
    }),
  ]);

  const statuses = [first.status, second.status].sort();
  assert.deepEqual(statuses, [200, 400]);

  // Set counter to 5 and test counter-rollback replay rejection during auth
  const passkey = repo.passkeys.get(iphone.credentialId)!;
  passkey.counter = 5;

  const authChallenge = await issueWebAuthnChallenge({
    repo,
    crypto: realCryptoAdapter,
    purpose: 'authentication',
    ownerUserId: OWNER_ID,
    ownerEmail: OWNER_EMAIL,
    sessionId: null,
    originConfig,
  });

  const replayAuth = await completePasskeyAuthentication({
    repo,
    crypto: realCryptoAdapter,
    ownerUserId: OWNER_ID,
    originConfig,
    challengeId: String(authChallenge.body.challenge_id),
    credential: iphone.buildAuthenticationResponse(String(authChallenge.body.challenge), 4),
  });

  assert.equal(replayAuth.status, 401);
  assert.equal(replayAuth.body.code, 'REPLAY_DETECTED');
});

test('7. Origin, RP ID, session, and purpose mismatches are rejected', async () => {
  const repo = new InMemoryWebAuthnRepo();
  const prodConfig = { origin: PROD_ORIGIN, rpId: PROD_RP_ID };
  const localConfig = { origin: LOCAL_ORIGIN, rpId: LOCAL_RP_ID };

  const regChallenge = await issueWebAuthnChallenge({
    repo,
    crypto: realCryptoAdapter,
    purpose: 'registration',
    ownerUserId: OWNER_ID,
    ownerEmail: OWNER_EMAIL,
    sessionId: SESSION_IPHONE,
    originConfig: prodConfig,
  });

  const iphone = createSimulatedClientPasskey(prodConfig);
  const regPayload = iphone.buildRegistrationResponse(String(regChallenge.body.challenge));

  // Different session cannot consume registration challenge
  const wrongSession = await completePasskeyRegistration({
    repo,
    crypto: realCryptoAdapter,
    userId: OWNER_ID,
    sessionId: SESSION_MACBOOK,
    originConfig: prodConfig,
    challengeId: String(regChallenge.body.challenge_id),
    credential: regPayload,
    deviceLabel: 'iPhone Face ID',
  });
  assert.equal(wrongSession.status, 403);
  assert.equal(wrongSession.body.code, 'SESSION_MISMATCH');

  // Wrong purpose cannot consume registration challenge for authentication
  const wrongPurpose = await completePasskeyAuthentication({
    repo,
    crypto: realCryptoAdapter,
    ownerUserId: OWNER_ID,
    originConfig: prodConfig,
    challengeId: String(regChallenge.body.challenge_id),
    credential: iphone.buildAuthenticationResponse(String(regChallenge.body.challenge), 1),
  });
  assert.equal(wrongPurpose.status, 400);
  assert.equal(wrongPurpose.body.code, 'CHALLENGE_PURPOSE_MISMATCH');

  // Challenge issued for production origin cannot be verified from localhost
  const wrongOrigin = await completePasskeyRegistration({
    repo,
    crypto: realCryptoAdapter,
    userId: OWNER_ID,
    sessionId: SESSION_IPHONE,
    originConfig: localConfig,
    challengeId: String(regChallenge.body.challenge_id),
    credential: regPayload,
    deviceLabel: 'iPhone Face ID',
  });
  assert.equal(wrongOrigin.status, 403);
  assert.equal(wrongOrigin.body.code, 'RP_ID_MISMATCH');
});

test('8. Database persistence failures fail closed before returning options or success', async () => {
  const repo = new InMemoryWebAuthnRepo();
  const originConfig = { origin: PROD_ORIGIN, rpId: PROD_RP_ID };

  repo.failNextChallengeInsert = true;
  const failedChallenge = await issueWebAuthnChallenge({
    repo,
    crypto: realCryptoAdapter,
    purpose: 'registration',
    ownerUserId: OWNER_ID,
    ownerEmail: OWNER_EMAIL,
    sessionId: SESSION_IPHONE,
    originConfig,
  });
  assert.equal(failedChallenge.status, 500);
  assert.equal(failedChallenge.body.code, 'CHALLENGE_PERSISTENCE_FAILED');
  assert.equal(failedChallenge.body.challenge, undefined);

  // Now issue normally, but fail passkey insert
  const challengeRes = await issueWebAuthnChallenge({
    repo,
    crypto: realCryptoAdapter,
    purpose: 'registration',
    ownerUserId: OWNER_ID,
    ownerEmail: OWNER_EMAIL,
    sessionId: SESSION_IPHONE,
    originConfig,
  });
  assert.equal(challengeRes.status, 200);

  repo.failNextPasskeyInsert = true;
  const iphone = createSimulatedClientPasskey(originConfig);
  const failedPasskeyInsert = await completePasskeyRegistration({
    repo,
    crypto: realCryptoAdapter,
    userId: OWNER_ID,
    sessionId: SESSION_IPHONE,
    originConfig,
    challengeId: String(challengeRes.body.challenge_id),
    credential: iphone.buildRegistrationResponse(String(challengeRes.body.challenge)),
    deviceLabel: 'iPhone Face ID',
  });
  assert.equal(failedPasskeyInsert.status, 500);
});

test('9. Existing localhost passkeys remain preserved and compatible alongside production passkeys', async () => {
  const repo = new InMemoryWebAuthnRepo();
  const localConfig = { origin: LOCAL_ORIGIN, rpId: LOCAL_RP_ID };
  const prodConfig = { origin: PROD_ORIGIN, rpId: PROD_RP_ID };

  // Pre-existing localhost passkey
  const localPasskey = createSimulatedClientPasskey(localConfig);
  repo.passkeys.set(localPasskey.credentialId, {
    id: crypto.randomUUID(),
    credential_id: localPasskey.credentialId,
    public_key: localPasskey.publicKeyBase64Url,
    counter: 0,
    transports: ['internal'],
    rp_id: LOCAL_RP_ID,
  });

  // Production has no compatible passkey yet -> NO_COMPATIBLE_PASSKEY
  const prodNoPasskey = await issueWebAuthnChallenge({
    repo,
    crypto: realCryptoAdapter,
    purpose: 'authentication',
    ownerUserId: OWNER_ID,
    ownerEmail: OWNER_EMAIL,
    sessionId: null,
    originConfig: prodConfig,
  });
  assert.equal(prodNoPasskey.status, 400);
  assert.equal(prodNoPasskey.body.code, 'NO_COMPATIBLE_PASSKEY');

  // Localhost authentication still works seamlessly
  const localAuthChallenge = await issueWebAuthnChallenge({
    repo,
    crypto: realCryptoAdapter,
    purpose: 'authentication',
    ownerUserId: OWNER_ID,
    ownerEmail: OWNER_EMAIL,
    sessionId: null,
    originConfig: localConfig,
  });
  assert.equal(localAuthChallenge.status, 200);

  const localVerify = await completePasskeyAuthentication({
    repo,
    crypto: realCryptoAdapter,
    ownerUserId: OWNER_ID,
    originConfig: localConfig,
    challengeId: String(localAuthChallenge.body.challenge_id),
    credential: localPasskey.buildAuthenticationResponse(String(localAuthChallenge.body.challenge), 0),
  });
  assert.equal(localVerify.status, 200);

  // Trying to use the localhost credential on production is rejected with RP_ID_MISMATCH
  const prodRegChallenge = await issueWebAuthnChallenge({
    repo,
    crypto: realCryptoAdapter,
    purpose: 'registration',
    ownerUserId: OWNER_ID,
    ownerEmail: OWNER_EMAIL,
    sessionId: SESSION_MACBOOK,
    originConfig: prodConfig,
  });
  const prodMac = createSimulatedClientPasskey(prodConfig);
  await completePasskeyRegistration({
    repo,
    crypto: realCryptoAdapter,
    userId: OWNER_ID,
    sessionId: SESSION_MACBOOK,
    originConfig: prodConfig,
    challengeId: String(prodRegChallenge.body.challenge_id),
    credential: prodMac.buildRegistrationResponse(String(prodRegChallenge.body.challenge)),
    deviceLabel: 'MacBook Touch ID',
  });

  const prodAuthChallenge = await issueWebAuthnChallenge({
    repo,
    crypto: realCryptoAdapter,
    purpose: 'authentication',
    ownerUserId: OWNER_ID,
    ownerEmail: OWNER_EMAIL,
    sessionId: null,
    originConfig: prodConfig,
  });
  const allowCreds = prodAuthChallenge.body.allowCredentials as Array<{ id: string }>;
  assert.deepEqual(allowCreds.map((c) => c.id), [prodMac.credentialId]);

  const crossDomainAttempt = await completePasskeyAuthentication({
    repo,
    crypto: realCryptoAdapter,
    ownerUserId: OWNER_ID,
    originConfig: prodConfig,
    challengeId: String(prodAuthChallenge.body.challenge_id),
    credential: localPasskey.buildAuthenticationResponse(
      String(prodAuthChallenge.body.challenge),
      0,
      LOCAL_RP_ID
    ),
  });
  assert.equal(crossDomainAttempt.status, 403);
  assert.equal(crossDomainAttempt.body.code, 'RP_ID_MISMATCH');
});

test('10. Non-credential passkey failures do not trigger false lockout, while cryptographic failures still count', async () => {
  const repo = new InMemoryWebAuthnRepo();
  const prodConfig = { origin: PROD_ORIGIN, rpId: PROD_RP_ID };
  const prodPasskey = createSimulatedClientPasskey(prodConfig);

  repo.passkeys.set(prodPasskey.credentialId, {
    id: crypto.randomUUID(),
    credential_id: prodPasskey.credentialId,
    public_key: prodPasskey.publicKeyBase64Url,
    counter: 0,
    transports: ['internal'],
    rp_id: PROD_RP_ID,
  });

  // 6 expired challenges must NOT increment failedAttempts or trigger lockout
  for (let i = 0; i < 6; i++) {
    const ch = await issueWebAuthnChallenge({
      repo,
      crypto: realCryptoAdapter,
      purpose: 'authentication',
      ownerUserId: OWNER_ID,
      ownerEmail: OWNER_EMAIL,
      sessionId: null,
      originConfig: prodConfig,
      nowMs: 1_000_000,
    });
    const row = repo.challenges.get(String(ch.body.challenge_id))!;
    row.expires_at = new Date(Date.now() - 60_000).toISOString();

    const res = await completePasskeyAuthentication({
      repo,
      crypto: realCryptoAdapter,
      ownerUserId: OWNER_ID,
      originConfig: prodConfig,
      challengeId: String(ch.body.challenge_id),
      credential: prodPasskey.buildAuthenticationResponse(String(ch.body.challenge), 0),
    });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'CHALLENGE_EXPIRED');
    assert.equal(repo.failedAttempts, 0);
    assert.equal(repo.lockedUntil, null);
  }

  // 5 genuine cryptographic signature failures MUST still lock out
  for (let i = 0; i < 5; i++) {
    const ch = await issueWebAuthnChallenge({
      repo,
      crypto: realCryptoAdapter,
      purpose: 'authentication',
      ownerUserId: OWNER_ID,
      ownerEmail: OWNER_EMAIL,
      sessionId: null,
      originConfig: prodConfig,
    });
    const badAssertion = prodPasskey.buildAuthenticationResponse('wrong-challenge', 0);
    const res = await completePasskeyAuthentication({
      repo,
      crypto: realCryptoAdapter,
      ownerUserId: OWNER_ID,
      originConfig: prodConfig,
      challengeId: String(ch.body.challenge_id),
      credential: badAssertion,
    });
    assert.equal(res.status, 401);
    assert.equal(res.body.code, 'WEBAUTHN_VERIFICATION_FAILED');
  }

  assert.equal(repo.failedAttempts, 5);
  assert.ok(repo.lockedUntil !== null);

  // 6th attempt is blocked with 429
  const lockedChallenge = await issueWebAuthnChallenge({
    repo,
    crypto: realCryptoAdapter,
    purpose: 'authentication',
    ownerUserId: OWNER_ID,
    ownerEmail: OWNER_EMAIL,
    sessionId: null,
    originConfig: prodConfig,
  });
  assert.equal(lockedChallenge.status, 429);
});
