import test from 'node:test';
import assert from 'node:assert/strict';
import { runComprehensiveValidation } from '../scripts/validateSupabaseCanonicalContent.ts';

test('Phase 4: Remote Supabase Canonical Content Validation', async () => {
  const report = await runComprehensiveValidation();

  assert.equal(report.totalRemoteNotes, 27, 'Remote database must contain exactly 27 canonical notes');
  assert.equal(report.totalRemoteBlocks, 377, 'Remote database must contain exactly 377 structured content blocks');
  assert.equal(report.slugParity, true, 'All 27 slugs must be unique and match local definitions');
  assert.equal(report.uuidParity, true, 'All 27 UUIDs must be unique and match slugToUUID exactly');
  assert.equal(report.metadataParity, true, 'All metadata fields must match local source definitions');
  assert.equal(report.contentParity, true, 'All 377 structured blocks must match local MDX conversion');
  assert.equal(report.schemaValid, true, 'All remote blocks must conform to structuredContent schema');
  assert.equal(report.securityChecksPassed, true, 'Row Level Security must block client-side writes');
  assert.equal(report.mdxBackupClean, true, 'All 27 original MDX source files must remain intact');
  assert.equal(report.issues.length, 0, 'There should be 0 validation issues');
});
