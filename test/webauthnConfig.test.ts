import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTrustedWebAuthnAllowlist,
  isLocalSupabaseEnvironment,
  isValidRpIdForHostname,
  parseStoredChallengePayload,
  resolveRequestOriginConfig,
  serializeChallengePayload,
  WebAuthnConfigError,
} from '../supabase/functions/auth-gate/webauthnConfig.ts';
import {
  formatWebAuthnClientError,
  isRpIdCompatibleWithHostname,
} from '../src/lib/supabase/authGate.ts';

test('1. Production environment never silently falls back to localhost when ALLOWED_ORIGIN is missing', () => {
  assert.equal(
    isLocalSupabaseEnvironment({
      supabaseUrl: 'https://epzmchusrrkrzmociyfa.supabase.co',
      denoDeploymentId: undefined,
    }),
    false
  );

  assert.equal(
    isLocalSupabaseEnvironment({
      supabaseUrl: 'http://127.0.0.1:54321',
      denoDeploymentId: 'dep_123',
    }),
    false
  );

  assert.throws(
    () =>
      buildTrustedWebAuthnAllowlist({
        allowedOriginsRaw: '',
        rpIdOverride: 'localhost',
        isLocalSupabaseDev: false,
      }),
    WebAuthnConfigError
  );
});

test('2. Local Supabase CLI environment allows local dev origins only when explicitly local', () => {
  assert.equal(
    isLocalSupabaseEnvironment({
      supabaseUrl: 'http://127.0.0.1:54321',
      denoDeploymentId: undefined,
    }),
    true
  );

  const allowlist = buildTrustedWebAuthnAllowlist({
    allowedOriginsRaw: '',
    isLocalSupabaseDev: true,
  });

  assert.equal(allowlist.get('http://localhost:5173')?.rpId, 'localhost');
  assert.equal(allowlist.get('http://localhost:4173')?.rpId, 'localhost');
});

test('3. Trusted allowlist resolves distinct RP IDs for production Vercel domain and localhost', () => {
  const allowlist = buildTrustedWebAuthnAllowlist({
    allowedOriginsRaw:
      'https://the-second-brain.vercel.app, http://localhost:5173, http://localhost:4173',
    rpIdOverride: 'the-second-brain.vercel.app',
    isLocalSupabaseDev: false,
  });

  assert.deepEqual(allowlist.get('https://the-second-brain.vercel.app'), {
    origin: 'https://the-second-brain.vercel.app',
    rpId: 'the-second-brain.vercel.app',
  });
  assert.deepEqual(allowlist.get('http://localhost:5173'), {
    origin: 'http://localhost:5173',
    rpId: 'localhost',
  });
  assert.deepEqual(allowlist.get('http://localhost:4173'), {
    origin: 'http://localhost:4173',
    rpId: 'localhost',
  });
});

test('4. Stale RP_ID=localhost does not override HTTPS production origin RP ID', () => {
  const allowlist = buildTrustedWebAuthnAllowlist({
    allowedOriginsRaw: 'https://the-second-brain.vercel.app,http://localhost:5173',
    rpIdOverride: 'localhost',
    isLocalSupabaseDev: false,
  });

  assert.equal(
    allowlist.get('https://the-second-brain.vercel.app')?.rpId,
    'the-second-brain.vercel.app'
  );
  assert.equal(allowlist.get('http://localhost:5173')?.rpId, 'localhost');
});

test('5. Custom domain subdomain can map to apex RP ID via RP_ID or WEBAUTHN_RP_ID_MAP', () => {
  const allowlist = buildTrustedWebAuthnAllowlist({
    allowedOriginsRaw: 'https://notes.renishbhuva.com,http://localhost:5173',
    rpIdOverride: 'renishbhuva.com',
    isLocalSupabaseDev: false,
  });

  assert.equal(allowlist.get('https://notes.renishbhuva.com')?.rpId, 'renishbhuva.com');
  assert.equal(allowlist.get('http://localhost:5173')?.rpId, 'localhost');

  const mappedAllowlist = buildTrustedWebAuthnAllowlist({
    allowedOriginsRaw: 'https://notes.renishbhuva.com,https://the-second-brain.vercel.app',
    rpIdMapRaw: 'https://notes.renishbhuva.com=renishbhuva.com',
    isLocalSupabaseDev: false,
  });

  assert.equal(mappedAllowlist.get('https://notes.renishbhuva.com')?.rpId, 'renishbhuva.com');
  assert.equal(
    mappedAllowlist.get('https://the-second-brain.vercel.app')?.rpId,
    'the-second-brain.vercel.app'
  );
});

test('6. Allowlist rejects wildcards, trailing paths, insecure HTTP, and public suffixes', () => {
  assert.throws(
    () =>
      buildTrustedWebAuthnAllowlist({
        allowedOriginsRaw: 'https://*.vercel.app',
        isLocalSupabaseDev: false,
      }),
    WebAuthnConfigError
  );

  assert.throws(
    () =>
      buildTrustedWebAuthnAllowlist({
        allowedOriginsRaw: 'https://the-second-brain.vercel.app/',
        isLocalSupabaseDev: false,
      }),
    WebAuthnConfigError
  );

  assert.throws(
    () =>
      buildTrustedWebAuthnAllowlist({
        allowedOriginsRaw: 'http://the-second-brain.vercel.app',
        isLocalSupabaseDev: false,
      }),
    WebAuthnConfigError
  );

  assert.equal(isValidRpIdForHostname('the-second-brain.vercel.app', 'vercel.app'), false);
  assert.equal(isValidRpIdForHostname('the-second-brain.vercel.app', 'localhost'), false);
});

test('7. Request origin resolution rejects unlisted preview URLs and missing headers', () => {
  const allowlist = buildTrustedWebAuthnAllowlist({
    allowedOriginsRaw: 'https://the-second-brain.vercel.app,http://localhost:5173',
    isLocalSupabaseDev: false,
  });

  const missingOrigin = resolveRequestOriginConfig(new Headers(), allowlist);
  assert.equal(missingOrigin.allowed, false);

  const previewOrigin = resolveRequestOriginConfig(
    new Headers({ origin: 'https://the-second-brain-git-preview-123.vercel.app' }),
    allowlist
  );
  assert.equal(previewOrigin.allowed, false);

  const prodOrigin = resolveRequestOriginConfig(
    new Headers({ origin: 'https://the-second-brain.vercel.app' }),
    allowlist
  );
  assert.equal(prodOrigin.allowed, true);
  if (prodOrigin.allowed) {
    assert.equal(prodOrigin.origin, 'https://the-second-brain.vercel.app');
    assert.equal(prodOrigin.rpId, 'the-second-brain.vercel.app');
  }
});

test('8. Challenge serialization binds origin, rpId, and purpose', () => {
  const serialized = serializeChallengePayload({
    challenge: 'abc123challenge',
    origin: 'https://the-second-brain.vercel.app',
    rpId: 'the-second-brain.vercel.app',
    purpose: 'authentication',
  });

  const parsed = parseStoredChallengePayload(serialized);
  assert.deepEqual(parsed, {
    challenge: 'abc123challenge',
    origin: 'https://the-second-brain.vercel.app',
    rpId: 'the-second-brain.vercel.app',
    purpose: 'authentication',
  });

  assert.equal(parseStoredChallengePayload('unbound-raw-challenge'), null);
});

test('9. Client helpers detect RP ID / hostname mismatches and format actionable errors', () => {
  assert.equal(
    isRpIdCompatibleWithHostname('the-second-brain.vercel.app', 'localhost'),
    false
  );
  assert.equal(
    isRpIdCompatibleWithHostname('the-second-brain.vercel.app', 'the-second-brain.vercel.app'),
    true
  );
  assert.equal(isRpIdCompatibleWithHostname('localhost', 'localhost'), true);

  const mismatchMsg = formatWebAuthnClientError(
    new DOMException('The requested RP ID did not match the origin or related origins.', 'SecurityError'),
    'authentication',
    { origin: 'https://the-second-brain.vercel.app', rpId: 'localhost' }
  );
  assert.match(mismatchMsg, /Domain mismatch/i);
  assert.match(mismatchMsg, /the-second-brain\.vercel\.app/);
});
