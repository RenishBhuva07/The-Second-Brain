import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');
const require = createRequire(import.meta.url);

function readSrc(relativePath: string): string {
  return fs.readFileSync(path.join(SRC_DIR, relativePath), 'utf8');
}

function loadComponentModule<T extends Record<string, unknown>>(relativePath: string): T {
  const esbuildBin = path.join(ROOT, 'node_modules', '.bin', 'esbuild');
  const compiled = execFileSync(
    esbuildBin,
    [
      path.join(SRC_DIR, relativePath),
      '--bundle',
      '--platform=node',
      '--format=cjs',
      '--external:react',
      '--external:react-dom',
      '--external:react-router-dom',
      '--external:lucide-react',
      '--external:framer-motion',
      '--external:@supabase/supabase-js',
      '--jsx=automatic',
      '--alias:@=' + SRC_DIR,
    ],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
  );

  const mod = { exports: {} as T };
  const fn = vm.runInThisContext(`(function(exports, require, module) {\n${compiled}\n})`);
  fn(mod.exports, require, mod);
  return mod.exports;
}

test('Skeleton primitive is theme-aware, reduced-motion safe, aria-hidden, and non-interactive', () => {
  const { Skeleton } = loadComponentModule<{
    Skeleton: React.ComponentType<{ className?: string }>;
  }>('components/ui/Skeleton.tsx');

  const html = renderToStaticMarkup(React.createElement(Skeleton, { className: 'h-6 w-32 rounded-md' }));

  assert.match(html, /aria-hidden="true"/);
  assert.match(html, /animate-pulse/);
  assert.match(html, /motion-reduce:animate-none/);
  assert.match(html, /bg-surface-2\/80/);
  assert.match(html, /h-6 w-32 rounded-md/);
  assert.doesNotMatch(html, /<button|<a\s|tabindex/i);
});

test('NoteCardSkeleton renders bounded cards with single status region and optional progress section', () => {
  const { NoteCardSkeleton } = loadComponentModule<{
    NoteCardSkeleton: React.ComponentType<{ count?: number; label?: string; showReadingProgress?: boolean }>;
  }>('components/skeletons/NoteCardSkeleton.tsx');

  const defaultHtml = renderToStaticMarkup(
    React.createElement(NoteCardSkeleton, { count: 3, label: 'Loading bookmarks' })
  );

  assert.match(defaultHtml, /role="status"/);
  assert.match(defaultHtml, /aria-busy="true"/);
  assert.match(defaultHtml, /<span class="sr-only">Loading bookmarks<\/span>/);
  assert.equal((defaultHtml.match(/class="sr-only"/g) ?? []).length, 1);
  assert.equal((defaultHtml.match(/rounded-2xl border border-line bg-surface p-5/g) ?? []).length, 3);
  assert.doesNotMatch(defaultHtml, /<button|<a\s/i);
  assert.doesNotMatch(defaultHtml, /min read|%\s*read/i);

  const withProgressHtml = renderToStaticMarkup(
    React.createElement(NoteCardSkeleton, { count: 2, showReadingProgress: true })
  );
  assert.equal((withProgressHtml.match(/h-1\.5 w-full rounded-full/g) ?? []).length, 2);
});

test('RecentViewSkeleton renders 4 bounded rows with accent strip and progress bar geometry', () => {
  const { RecentViewSkeleton } = loadComponentModule<{
    RecentViewSkeleton: React.ComponentType<{ count?: number; label?: string }>;
  }>('components/skeletons/RecentViewSkeleton.tsx');

  const html = renderToStaticMarkup(
    React.createElement(RecentViewSkeleton, { count: 4, label: 'Loading recently viewed notes' })
  );

  assert.match(html, /role="status"/);
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /<span class="sr-only">Loading recently viewed notes<\/span>/);
  assert.equal((html.match(/<li\b/g) ?? []).length, 4);
  assert.equal((html.match(/h-10 w-1\.5 shrink-0 rounded-full/g) ?? []).length, 4);
  assert.equal((html.match(/h-1 max-w-48 rounded-full/g) ?? []).length, 4);
  assert.doesNotMatch(html, /<button|<a\s/i);
});

test('NeuralGoalCardSkeleton renders 3 bounded p-6 cards without interactive controls', () => {
  const { NeuralGoalCardSkeleton } = loadComponentModule<{
    NeuralGoalCardSkeleton: React.ComponentType<{ count?: number; label?: string }>;
  }>('components/skeletons/NeuralGoalCardSkeleton.tsx');

  const html = renderToStaticMarkup(
    React.createElement(NeuralGoalCardSkeleton, { count: 3, label: 'Loading Neural Goals' })
  );

  assert.match(html, /role="status"/);
  assert.match(html, /aria-busy="true"/);
  assert.match(html, /<span class="sr-only">Loading Neural Goals<\/span>/);
  assert.equal((html.match(/rounded-2xl border border-line bg-surface p-6/g) ?? []).length, 3);
  assert.doesNotMatch(html, /<button|<a\s/i);
});

test('MasteryHud renders visible 35% pulsing progress bars while loading and real 0% when hydrated', () => {
  const { MasteryHud } = loadComponentModule<{
    MasteryHud: React.ComponentType<Record<string, unknown>>;
  }>('components/dashboard/MasteryHud.tsx');

  const loadingHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(MasteryHud, {
        readingStats: { overallPercent: 0, completedTopics: 0, totalTopics: 25 },
        retentionMetrics: { streakDays: 0 },
        totalBookmarks: 0,
        totalRevisions: 0,
        isProgressLoading: true,
        progressSyncError: null,
        hasProgressFallback: true,
      })
    )
  );

  assert.match(loadingHtml, /width:35%/);
  assert.match(loadingHtml, /animate-pulse motion-reduce:animate-none opacity-40/);
  assert.match(loadingHtml, /Syncing reading progress…/);

  const errorHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(MasteryHud, {
        readingStats: { overallPercent: 0, completedTopics: 0, totalTopics: 25 },
        retentionMetrics: { streakDays: 0 },
        totalBookmarks: 0,
        totalRevisions: 0,
        isProgressLoading: false,
        progressSyncError: 'Network error',
        hasProgressFallback: false,
      })
    )
  );

  assert.doesNotMatch(errorHtml, /width:35%/);
  assert.match(errorHtml, /Unable to sync progress/);

  const hydratedZeroHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(MasteryHud, {
        readingStats: { overallPercent: 0, completedTopics: 0, totalTopics: 25 },
        retentionMetrics: { streakDays: 0 },
        totalBookmarks: 0,
        totalRevisions: 0,
        isProgressLoading: false,
        progressSyncError: null,
        hasProgressFallback: true,
      })
    )
  );

  assert.doesNotMatch(hydratedZeroHtml, /width:35%/);
  assert.match(hydratedZeroHtml, /0 of 25 notes completed/);
});

test('CategoryMasteryList, CategoriesPage, and CategoryHero use 35% placeholder width instead of 0-width pulse', () => {
  const masteryList = readSrc('components/dashboard/CategoryMasteryList.tsx');
  assert.match(masteryList, /isBusy \? '35%'/);
  assert.match(masteryList, /motion-reduce:animate-none/);

  const categoriesPage = readSrc('pages/CategoriesPage.tsx');
  assert.match(categoriesPage, /isBusy \? '35%'/);
  assert.match(categoriesPage, /motion-reduce:animate-none/);

  const categoryHero = readSrc('components/categories/CategoryHero.tsx');
  assert.match(categoryHero, /isProgressLoading \|\| isEvaluationLoading\s*\?\s*'35%'/);
  assert.doesNotMatch(categoryHero, /aria-valuenow=\{35\}/);
});

test('Consolidated existing skeletons use shared Skeleton primitive and preserve dimensions', () => {
  const revisionActions = readSrc('components/notes/hero/NoteRevisionActions.tsx');
  assert.match(revisionActions, /from '@\/components\/ui\/Skeleton'/);
  assert.match(revisionActions, /h-9 w-36/);

  const historyModal = readSrc('components/revision/RevisionHistoryModal.tsx');
  assert.match(historyModal, /from '@\/components\/ui\/Skeleton'/);
  assert.match(historyModal, /h-20 rounded-2xl/);

  const roadmapView = readSrc('components/roadmap/NeuralRoadmapView.tsx');
  assert.match(roadmapView, /from '@\/components\/ui\/Skeleton'/);
  assert.match(roadmapView, /h-28/);
  assert.match(roadmapView, /h-20/);
  assert.match(roadmapView, /h-44/);

  const learningActivity = readSrc('components/dashboard/LearningActivity.tsx');
  assert.match(learningActivity, /from '@\/components\/ui\/Skeleton'/);
  assert.match(learningActivity, /h-32 rounded-2xl/);

  const todaysFocus = readSrc('components/dashboard/TodaysFocus.tsx');
  assert.match(todaysFocus, /from '@\/components\/ui\/Skeleton'/);
  assert.match(todaysFocus, /h-16 rounded-2xl/);

  const graph = readSrc('components/dashboard/NeuralKnowledgeGraph.tsx');
  assert.match(graph, /from '@\/components\/ui\/Skeleton'/);
});

test('BookmarksPage, FavoritesPage, RecentPage, and NeuralGoalsPage guard empty states behind hydration', () => {
  const bookmarksPage = readSrc('pages/BookmarksPage.tsx');
  assert.match(bookmarksPage, /NoteCardSkeleton/);
  assert.match(bookmarksPage, /!isUserDataHydrated/);
  assert.match(bookmarksPage, /notesLoading \|\| !hasAuthoritativeLoad/);

  const favoritesContext = readSrc('context/FavoritesContext.tsx');
  assert.match(favoritesContext, /isHydrated:\s*boolean/);
  assert.match(favoritesContext, /activeRequestIdRef/);

  const favoritesPage = readSrc('pages/FavoritesPage.tsx');
  assert.match(favoritesPage, /NoteCardSkeleton/);
  assert.match(favoritesPage, /isHydrated:\s*isFavoritesHydrated/);

  const recentPage = readSrc('pages/RecentPage.tsx');
  assert.match(recentPage, /RecentViewSkeleton/);
  assert.match(recentPage, /!isUserDataHydrated/);

  const goalsPage = readSrc('pages/NeuralGoalsPage.tsx');
  assert.match(goalsPage, /NeuralGoalCardSkeleton/);
  assert.match(goalsPage, /isLoading && !isHydrated && filteredList\.length === 0/);
});

test('TopicPage defers 404 redirect during cold custom-note loading using NoteDetailSkeleton and preserves error recovery', () => {
  const topicPage = readSrc('pages/TopicPage.tsx');
  assert.match(topicPage, /if \(notesLoading && !hasAuthoritativeLoad\)/);
  assert.match(topicPage, /<NoteDetailSkeleton/);
  assert.match(topicPage, /if \(loadError && !hasAuthoritativeLoad\)/);
  assert.match(topicPage, /<Navigate to="\/404" replace \/>/);
});

test('Route-level skeleton compositions render accessible, non-interactive placeholders matching page geometry', () => {
  const { CategoryCardSkeleton } = loadComponentModule<{
    CategoryCardSkeleton: React.ComponentType<{ count?: number }>;
  }>('components/skeletons/CategoryCardSkeleton.tsx');
  const categoryCardHtml = renderToStaticMarkup(React.createElement(CategoryCardSkeleton, { count: 6 }));
  assert.match(categoryCardHtml, /role="status"/);
  assert.match(categoryCardHtml, /aria-busy="true"/);
  assert.equal((categoryCardHtml.match(/rounded-2xl border border-line bg-surface p-6/g) ?? []).length, 6);
  assert.doesNotMatch(categoryCardHtml, /<button|<a\s/i);

  const { NoteDetailSkeleton } = loadComponentModule<{
    NoteDetailSkeleton: React.ComponentType;
  }>('components/skeletons/NoteDetailSkeleton.tsx');
  const noteDetailHtml = renderToStaticMarkup(React.createElement(NoteDetailSkeleton));
  assert.match(noteDetailHtml, /--reading-width/);
  assert.match(noteDetailHtml, /xl:block/);
  assert.doesNotMatch(noteDetailHtml, /<button|<a\s/i);

  const { CategoryDetailSkeleton } = loadComponentModule<{
    CategoryDetailSkeleton: React.ComponentType;
  }>('components/skeletons/CategoryDetailSkeleton.tsx');
  const catDetailHtml = renderToStaticMarkup(React.createElement(CategoryDetailSkeleton));
  assert.match(catDetailHtml, /max-w-6xl/);
  assert.doesNotMatch(catDetailHtml, /<button|<a\s/i);

  const { NeuralGoalDetailSkeleton } = loadComponentModule<{
    NeuralGoalDetailSkeleton: React.ComponentType;
  }>('components/skeletons/NeuralGoalDetailSkeleton.tsx');
  const goalDetailHtml = renderToStaticMarkup(React.createElement(NeuralGoalDetailSkeleton));
  assert.match(goalDetailHtml, /max-w-4xl/);
  assert.doesNotMatch(goalDetailHtml, /<button|<a\s/i);

  const { NeuralGoalFormSkeleton } = loadComponentModule<{
    NeuralGoalFormSkeleton: React.ComponentType;
  }>('components/skeletons/NeuralGoalFormSkeleton.tsx');
  const goalFormHtml = renderToStaticMarkup(React.createElement(NeuralGoalFormSkeleton));
  assert.match(goalFormHtml, /max-w-4xl/);
  assert.doesNotMatch(goalFormHtml, /<button|<a\s|<input/i);

  const fallbacks = loadComponentModule<Record<string, React.ComponentType>>(
    'components/skeletons/RouteFallbacks.tsx'
  );
  for (const name of [
    'DashboardRouteFallback',
    'AllNotesRouteFallback',
    'BookmarksRouteFallback',
    'FavoritesRouteFallback',
    'RecentRouteFallback',
    'CategoriesRouteFallback',
    'NeuralGoalsRouteFallback',
    'SettingsRouteFallback',
  ]) {
    const html = renderToStaticMarkup(React.createElement(fallbacks[name]));
    assert.match(html, /role="status"/, `${name} must expose status role`);
    assert.match(html, /aria-busy="true"/, `${name} must expose aria-busy`);
    assert.doesNotMatch(html, /<button|<a\s/i, `${name} must not render interactive controls`);
  }
});

test('NeuralPulseLoader, NoteReadingProgress, and FlowDiagram remain preserved', () => {
  const neuralPulse = readSrc('components/ui/NeuralPulseLoader.tsx');
  assert.doesNotMatch(neuralPulse, /Skeleton/);

  const readingProgress = readSrc('components/notes/NoteReadingProgress.tsx');
  assert.match(readingProgress, /!isHydrated \? 35 : percentage/);

  const flowDiagram = readSrc('components/content/FlowDiagram.tsx');
  assert.match(flowDiagram, /aria-label="Drawing diagram"/);
});
