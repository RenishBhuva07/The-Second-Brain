import test from 'node:test';
import assert from 'node:assert/strict';
import {
  categorizeError,
  sanitizeDiagnosticMetadata,
  logDiagnostic,
} from '../src/lib/diagnosticLogger.ts';
import {
  categorizeEdgeError,
  sanitizeEdgeMetadata,
  logEdgeDiagnostic,
} from '../supabase/functions/auth-gate/diagnosticLogger.ts';

test('categorizeError maps known error shapes without leaking raw messages', () => {
  assert.equal(categorizeError({ status: 401, message: 'Bearer secret-jwt-token' }), 'AUTH_UNAUTHORIZED');
  assert.equal(categorizeError({ status: 403, message: 'Forbidden for user@example.com' }), 'AUTH_FORBIDDEN');
  assert.equal(categorizeError({ status: 429 }), 'RATE_LIMITED');
  assert.equal(categorizeError({ code: 'PGRST202' }), 'SCHEMA_MISSING');
  assert.equal(categorizeError({ code: '23505' }), 'CONFLICT_ERROR');
  assert.equal(categorizeError({ name: 'QuotaExceededError' }), 'STORAGE_QUOTA_EXCEEDED');
  assert.equal(categorizeError({ name: 'DOMException' }), 'INDEXEDDB_ERROR');
  assert.equal(categorizeError('arbitrary sensitive string'), 'UNKNOWN_ERROR');
  assert.equal(categorizeError(null), 'UNKNOWN_ERROR');
});

test('categorizeError never throws on hostile objects with throwing getters', () => {
  const hostile = {
    get status() {
      throw new Error('boom');
    },
    toString() {
      throw new Error('boom');
    },
  };
  assert.equal(categorizeError(hostile), 'UNKNOWN_ERROR');
});

test('sanitizeDiagnosticMetadata drops unrecognized keys and invalid values', () => {
  const result = sanitizeDiagnosticMetadata(
    {
      resourceType: 'notes',
      operation: 'fetch',
      statusCode: 503,
      fallbackUsed: true,
      retryQueued: false,
      // Malicious / disallowed properties cast via unknown
      ...({
        slug: 'my-secret-note',
        email: 'owner@example.com',
        userId: '123e4567-e89b-12d3-a456-426614174000',
        url: 'https://example.supabase.co/rest/v1/notes?apikey=secret',
        token: 'eyJhbGciOiJIUzI1NiJ9.payload.sig',
      } as Record<string, unknown>),
    },
    new Error('Database error at https://secret.url/user@example.com')
  );

  assert.deepEqual(result, {
    errorCategory: 'UNKNOWN_ERROR',
    resourceType: 'notes',
    operation: 'fetch',
    statusCode: 503,
    fallbackUsed: true,
    retryQueued: false,
  });

  // Invalid enum or out-of-range statusCode must be omitted
  const invalid = sanitizeDiagnosticMetadata({
    resourceType: 'https://evil.com' as never,
    operation: 'DROP TABLE' as never,
    statusCode: 9999,
  });
  assert.deepEqual(invalid, {});
});

test('logDiagnostic emits fixed message and never leaks synthetic credentials, URLs, emails, UUIDs, or note content', () => {
  const captured: unknown[][] = [];
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    captured.push(args);
  };

  try {
    const sensitiveErr = new Error(
      'Failed for user owner@example.com id=123e4567-e89b-12d3-a456-426614174000 at https://proj.supabase.co?token=eyJabc # My Secret Note'
    );
    (sensitiveErr as unknown as Record<string, unknown>).cause = {
      authorization: 'Bearer super-secret-access-token',
      pin: '123456',
      noteContent: 'Private interview answer',
    };

    logDiagnostic('error', 'NOTE_SAVE_FAILED', 'Failed to save personal note.', {
      err: sensitiveErr,
      meta: {
        resourceType: 'notes',
        operation: 'upsert',
      },
    });
  } finally {
    console.error = origError;
  }

  assert.equal(captured.length, 1);
  const serialized = JSON.stringify(captured[0]);
  assert.ok(serialized.includes('[NOTE_SAVE_FAILED] Failed to save personal note.'));
  assert.ok(!serialized.includes('owner@example.com'));
  assert.ok(!serialized.includes('123e4567-e89b-12d3-a456-426614174000'));
  assert.ok(!serialized.includes('supabase.co'));
  assert.ok(!serialized.includes('super-secret-access-token'));
  assert.ok(!serialized.includes('123456'));
  assert.ok(!serialized.includes('Private interview answer'));
});

test('Edge diagnostic logger strips user_id, session_id, device_label, and raw errors', () => {
  const captured: string[] = [];
  const origInfo = console.info;
  console.info = (msg?: unknown) => {
    captured.push(String(msg));
  };

  try {
    logEdgeDiagnostic(
      'info',
      'auth-gate.webauthn',
      'webauthn.passkey.persisted',
      {
        purpose: 'registration',
        has_device_label: true,
        user_id: '123e4567...',
        session_id: 'abcdef12...',
        device_label: "Renish's MacBook Pro",
        origin: 'https://secondbrain.app',
        rp_id: 'secondbrain.app',
      },
      new Error('raw internal db error with email owner@example.com')
    );
  } finally {
    console.info = origInfo;
  }

  assert.equal(captured.length, 1);
  const parsed = JSON.parse(captured[0]);
  assert.equal(parsed.event, 'webauthn.passkey.persisted');
  assert.equal(parsed.purpose, 'registration');
  assert.equal(parsed.has_device_label, true);
  assert.equal(parsed.error_category, 'UNKNOWN_ERROR');
  assert.equal(parsed.user_id, undefined);
  assert.equal(parsed.session_id, undefined);
  assert.equal(parsed.device_label, undefined);
  assert.ok(!captured[0].includes('owner@example.com'));
  assert.ok(!captured[0].includes('MacBook'));
  assert.equal(categorizeEdgeError({ status: 401 }), 'AUTH_UNAUTHORIZED');
  assert.deepEqual(
    sanitizeEdgeMetadata({ allowed_count: 2, foo: 'bar', error_category: 'https://evil.com/secret' }),
    { allowed_count: 2, error_category: 'UNKNOWN_ERROR' }
  );
});
