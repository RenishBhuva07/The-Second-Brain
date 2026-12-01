import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  canNavigateBackInApp,
  resolveBrainHomeTarget,
} from '../src/lib/notFoundNavigation.ts';

test('resolveBrainHomeTarget returns dashboard for authenticated users and /unlock otherwise', () => {
  assert.equal(resolveBrainHomeTarget(true), '/');
  assert.equal(resolveBrainHomeTarget(false), '/unlock');
});

test('canNavigateBackInApp detects valid in-app React Router history entries', () => {
  assert.equal(canNavigateBackInApp({ idx: 1, key: 'abc' }), true);
  assert.equal(canNavigateBackInApp({ idx: 4 }), true);
  assert.equal(canNavigateBackInApp({ idx: 0, key: 'default' }), false);
  assert.equal(canNavigateBackInApp(null), false);
  assert.equal(canNavigateBackInApp(undefined), false);
  assert.equal(canNavigateBackInApp({}), false);
});

test('vercel.json configures SPA fallback rewrites while preserving api and assets', () => {
  const vercelPath = path.resolve(process.cwd(), 'vercel.json');
  assert.equal(fs.existsSync(vercelPath), true, 'vercel.json must exist at project root');

  const config = JSON.parse(fs.readFileSync(vercelPath, 'utf8'));
  assert.ok(Array.isArray(config.rewrites) && config.rewrites.length > 0);

  const spaRewrite = config.rewrites.find((r: { destination?: string }) => r.destination === '/index.html');
  assert.ok(spaRewrite, 'SPA rewrite to /index.html must be present');

  const regex = new RegExp(`^${spaRewrite.source}$`);
  // Application routes must rewrite to /index.html
  assert.equal(regex.test('/'), true);
  assert.equal(regex.test('/unlock'), true);
  assert.equal(regex.test('/settings'), true);
  assert.equal(regex.test('/notes/closures'), true);
  assert.equal(regex.test('/unknown/neural-pathway'), true);

  // API and Vite build assets must NOT be rewritten
  assert.equal(regex.test('/api/health'), false);
  assert.equal(regex.test('/assets/index-abc123.js'), false);
});

test('App.tsx places /404 and wildcard * routes outside ProtectedRoute while keeping protected routes guarded', () => {
  const appPath = path.resolve(process.cwd(), 'src/App.tsx');
  const source = fs.readFileSync(appPath, 'utf8');

  const protectedStart = source.indexOf('<ProtectedRoute>');
  const protectedEnd = source.indexOf('</ProtectedRoute>');
  assert.ok(protectedStart !== -1 && protectedEnd !== -1, 'ProtectedRoute wrapper must exist');

  // The route block closing the ProtectedRoute layout wrapper ends before /404 and *
  const wildcardIdx = source.indexOf('path="*"');
  const explicit404Idx = source.indexOf('path="/404"');
  const unlockIdx = source.indexOf('path="/unlock"');
  const settingsIdx = source.indexOf('path="/settings"');

  assert.ok(unlockIdx !== -1 && unlockIdx < protectedStart, '/unlock must be outside ProtectedRoute');
  assert.ok(settingsIdx > protectedEnd, '/settings must be inside ProtectedRoute layout');
  assert.ok(explicit404Idx > settingsIdx, '/404 must be defined as a top-level route outside ProtectedRoute');
  assert.ok(wildcardIdx > explicit404Idx, 'wildcard * route must be defined as a top-level catch-all route');
});
