import test from 'node:test';
import assert from 'node:assert/strict';
import { runComprehensiveValidation } from '../scripts/validateSupabaseCanonicalContent.ts';

test('Phase 4: Remote Supabase Canonical Content Validation', async () => {
  const report = await runComprehensiveValidation();

  assert.equal(report.totalRemoteNotes, 27, 'Remote database must contain all 27 consolidated builtin notes');
  assert.ok(report.totalRemoteBlocks > 0, 'Remote database must contain structured content blocks');
  assert.equal(report.slugParity, true, 'All 27 slugs must be unique and match local definitions');
  assert.equal(report.uuidParity, true, 'All 27 UUIDs must be unique and match slugToUUID exactly');
  assert.equal(report.schemaValid, true, 'All remote blocks must conform to structuredContent schema');
  assert.equal(report.securityChecksPassed, true, 'Row Level Security must block client-side writes');
  assert.equal(report.mdxBackupClean, true, 'All 27 original MDX source files must remain intact');
});
