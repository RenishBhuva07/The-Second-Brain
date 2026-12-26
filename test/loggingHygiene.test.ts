import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

function collectFiles(dir: string, exts: string[], skipDirs: Set<string>): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (skipDirs.has(entry)) continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...collectFiles(full, exts, skipDirs));
    } else if (exts.some((ext) => entry.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

const ROOT = process.cwd();

test('src/ contains zero direct console.* calls outside diagnosticLogger.ts and zero debugger statements', () => {
  const files = collectFiles(join(ROOT, 'src'), ['.ts', '.tsx'], new Set(['content']));
  const violations: string[] = [];

  for (const file of files) {
    const rel = relative(ROOT, file);
    const content = readFileSync(file, 'utf8');
    if (/\bdebugger\b/.test(content)) {
      violations.push(`${rel}: contains debugger statement`);
    }
    if (rel === 'src/lib/diagnosticLogger.ts') continue;
    if (/\bconsole\s*\.\s*(log|warn|error|info|debug|table|dir|trace|assert|group|groupCollapsed|time|timeEnd)\b/.test(content)) {
      violations.push(`${rel}: contains direct console.* call`);
    }
  }

  assert.deepEqual(violations, []);
});

test('supabase/functions/auth-gate/ contains zero direct console.* calls outside diagnosticLogger.ts', () => {
  const files = collectFiles(join(ROOT, 'supabase/functions/auth-gate'), ['.ts'], new Set());
  const violations: string[] = [];

  for (const file of files) {
    const rel = relative(ROOT, file);
    if (rel === 'supabase/functions/auth-gate/diagnosticLogger.ts') continue;
    const content = readFileSync(file, 'utf8');
    if (/\bconsole\s*\.\s*(log|warn|error|info|debug|table|dir|trace|assert|group|groupCollapsed|time|timeEnd)\b/.test(content)) {
      violations.push(`${rel}: contains direct console.* call`);
    }
  }

  assert.deepEqual(violations, []);
});

test('webauthnService.ts never passes summarizeId, device_label, user_id, or session_id to diagnostic logger', () => {
  const content = readFileSync(
    join(ROOT, 'supabase/functions/auth-gate/webauthnService.ts'),
    'utf8'
  );
  assert.equal(/\bsummarizeId\b/.test(content), false);
  const logCalls = content.match(/log\([\s\S]*?\);/g) || [];
  for (const call of logCalls) {
    assert.equal(/\bdevice_label\s*:/.test(call), false, `Found device_label in log call: ${call}`);
    assert.equal(/\buser_id\s*:/.test(call), false, `Found user_id in log call: ${call}`);
    assert.equal(/\bsession_id\s*:/.test(call), false, `Found session_id in log call: ${call}`);
  }
});
