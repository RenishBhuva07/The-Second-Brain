import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');
const require = createRequire(import.meta.url);

function readSrc(relativePath: string): string {
  return fs.readFileSync(path.join(SRC_DIR, relativePath), 'utf8');
}

function loadNeuralPulseLoader(): typeof import('../src/components/ui/NeuralPulseLoader').NeuralPulseLoader {
  const esbuildBin = path.join(ROOT, 'node_modules', '.bin', 'esbuild');
  const compiled = execFileSync(
    esbuildBin,
    [
      path.join(SRC_DIR, 'components/ui/NeuralPulseLoader.tsx'),
      '--bundle',
      '--platform=node',
      '--format=cjs',
      '--external:react',
      '--external:react-dom',
      '--jsx=automatic',
      '--alias:@=' + SRC_DIR,
    ],
    { encoding: 'utf8' }
  );

  const mod = { exports: {} as Record<string, unknown> };
  const fn = vm.runInThisContext(`(function(exports, require, module) {\n${compiled}\n})`);
  fn(mod.exports, require, mod);
  return mod.exports.NeuralPulseLoader as typeof import('../src/components/ui/NeuralPulseLoader').NeuralPulseLoader;
}

test('NeuralPulseLoader overlay variant is fully transparent, non-blocking, and text-free', () => {
  const NeuralPulseLoader = loadNeuralPulseLoader();

  const overlayHtml = renderToStaticMarkup(
    React.createElement(NeuralPulseLoader, { variant: 'overlay', label: 'Loading page' })
  );

  assert.match(overlayHtml, /role="status"/);
  assert.match(overlayHtml, /aria-live="polite"/);
  assert.match(overlayHtml, /aria-busy="true"/);
  assert.match(overlayHtml, /class="sr-only">Loading page<\/span>/);
  assert.match(overlayHtml, /pointer-events-none/);
  assert.match(overlayHtml, /fixed/);
  assert.match(overlayHtml, /bg-transparent/);
  assert.doesNotMatch(overlayHtml, /bg-canvas|backdrop-blur|bg-black|bg-white|bg-ink\//);
  assert.match(overlayHtml, /<svg[^>]*aria-hidden="true"[^>]*focusable="false"/);

  const visibleText = overlayHtml
    .replace(/<span class="sr-only">[^<]*<\/span>/g, '')
    .replace(/<[^>]+>/g, '')
    .trim();
  assert.equal(visibleText, '');
});

test('NeuralPulseLoader fullscreen variant uses safe canvas only for pre-auth cold startup', () => {
  const NeuralPulseLoader = loadNeuralPulseLoader();

  const fullscreenHtml = renderToStaticMarkup(
    React.createElement(NeuralPulseLoader, { variant: 'fullscreen', label: 'Verifying session' })
  );

  assert.match(fullscreenHtml, /min-h-screen/);
  assert.match(fullscreenHtml, /bg-canvas/);
});

test('App commits routes directly with destination-specific Suspense fallbacks and reserves NeuralPulseLoader for auth/bootstrap/error routes', () => {
  const appTsx = readSrc('App.tsx');
  assert.doesNotMatch(appTsx, /useTransition/);
  assert.doesNotMatch(appTsx, /displayLocation/);
  assert.match(appTsx, /<Routes>/);
  assert.match(appTsx, /fallback=\{<DashboardRouteFallback \/>\}/);
  assert.match(appTsx, /fallback=\{<AllNotesRouteFallback \/>\}/);
  assert.match(appTsx, /fallback=\{<NoteDetailSkeleton \/>\}/);
  assert.match(appTsx, /fallback=\{<CategoriesRouteFallback \/>\}/);
  assert.match(appTsx, /fallback=\{<CategoryDetailSkeleton \/>\}/);
  assert.match(appTsx, /fallback=\{<NeuralGoalsRouteFallback \/>\}/);
  assert.match(appTsx, /fallback=\{<NeuralGoalDetailSkeleton \/>\}/);
  assert.match(appTsx, /fallback=\{<BookmarksRouteFallback \/>\}/);
  assert.match(appTsx, /fallback=\{<FavoritesRouteFallback \/>\}/);
  assert.match(appTsx, /fallback=\{<RecentRouteFallback \/>\}/);
  assert.match(appTsx, /fallback=\{<SettingsRouteFallback \/>\}/);
  assert.match(appTsx, /<NeuralPulseLoader variant="overlay"/);
  assert.doesNotMatch(appTsx, /animate-spin/);
});

test('ProtectedRoute and WorkspaceBootstrapper use fullscreen NeuralPulseLoader while detail pages use destination skeletons', () => {
  const protectedRoute = readSrc('components/layout/ProtectedRoute.tsx');
  assert.match(protectedRoute, /<NeuralPulseLoader variant="fullscreen"/);
  assert.doesNotMatch(protectedRoute, /animate-spin/);

  const bootstrapper = readSrc('components/layout/WorkspaceBootstrapper.tsx');
  assert.match(bootstrapper, /useState\(true\)/);
  assert.match(bootstrapper, /<NeuralPulseLoader variant="fullscreen"/);
  assert.doesNotMatch(bootstrapper, /The Second Brain/);

  const expectedDetailSkeletons: Array<[string, RegExp]> = [
    ['pages/CategoryDetailPage.tsx', /<CategoryDetailSkeleton/],
    ['pages/NeuralGoalDetailPage.tsx', /<NeuralGoalDetailSkeleton/],
    ['pages/NeuralGoalEditPage.tsx', /<NeuralGoalFormSkeleton/],
    ['pages/TopicPage.tsx', /<NoteDetailSkeleton/],
  ];

  for (const [page, pattern] of expectedDetailSkeletons) {
    const content = readSrc(page);
    assert.match(content, pattern, `${page} should use its destination skeleton`);
    assert.doesNotMatch(content, /animate-spin/, `${page} should not retain generic animate-spin`);
  }
});

test('NeuralPulseLoader overlay portals to document.body in browser and preserves SSR + single sidebar offset', () => {
  const loaderSrc = readSrc('components/ui/NeuralPulseLoader.tsx');
  assert.match(loaderSrc, /createPortal\(content,\s*document\.body\)/);
  assert.match(loaderSrc, /variant === 'overlay' && typeof document !== 'undefined'/);
  assert.match(loaderSrc, /lg:pl-\[76px\]/);
  assert.match(loaderSrc, /lg:pl-\[264px\]/);
  assert.match(loaderSrc, /top-14 bottom-0 z-\[25\]/);
});

test('index.html resets body margin and includes full unified brain SVG circuitry', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /margin:\s*0;/);
  assert.match(html, /padding:\s*0;/);
  assert.match(html, /id="np-boot-aura"/);
  assert.match(html, /id="np-boot-axis"/);
  assert.match(html, /cx="82" cy="32"/);
  assert.match(html, /cx="78" cy="56"/);
});

test('Existing skeletons, functional indicators, and CSS reduced-motion rules are preserved', () => {
  const noteRevisionActions = readSrc('components/notes/hero/NoteRevisionActions.tsx');
  assert.match(noteRevisionActions, /h-9 w-36 animate-pulse items-center rounded-\[10px\] bg-surface-2/);

  const revisionModal = readSrc('components/revision/RevisionHistoryModal.tsx');
  assert.match(revisionModal, /aria-label="Loading learning history"/);

  const indexCss = readSrc('index.css');
  assert.match(indexCss, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.neural-pulse-aura/);
});
