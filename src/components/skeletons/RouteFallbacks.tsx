import { Skeleton } from '@/components/ui/Skeleton';
import { NoteCardSkeleton } from '@/components/skeletons/NoteCardSkeleton';
import { RecentViewSkeleton } from '@/components/skeletons/RecentViewSkeleton';
import { NeuralGoalCardSkeleton } from '@/components/skeletons/NeuralGoalCardSkeleton';
import { CategoryCardSkeleton } from '@/components/skeletons/CategoryCardSkeleton';

/**
 * Lightweight, zero-page-import Suspense fallback for DashboardPage.
 * Preserves max-w-7xl layout, 4-card MasteryHud grid, Today's Focus,
 * and 12-column workstream/rail without fake stats or graph nodes.
 */
export function DashboardRouteFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading dashboard"
      className="relative z-10 mx-auto max-w-7xl pb-16"
    >
      <span className="sr-only">Loading dashboard</span>

      {/* Header */}
      <div aria-hidden="true" className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2.5">
          <Skeleton className="h-3.5 w-44 rounded-md" />
          <Skeleton className="h-9 w-72 max-w-full rounded-lg" />
          <Skeleton className="h-4 w-80 max-w-full rounded-md" />
        </div>
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-10 w-28 rounded-xl" />
          <Skeleton className="h-10 w-32 rounded-xl" />
          <Skeleton className="h-10 w-28 rounded-xl" />
        </div>
      </div>

      {/* MasteryHud (4 KPI cards) */}
      <div aria-hidden="true" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-line bg-surface p-5 shadow-soft"
          >
            <div className="flex items-center justify-between">
              <Skeleton className="h-3.5 w-24 rounded-md" />
              <Skeleton className="h-4 w-4 rounded-md" />
            </div>
            <Skeleton className="mt-3 h-8 w-16 rounded-md" />
            <Skeleton className="mt-3 h-1.5 w-full rounded-full" />
            <Skeleton className="mt-2.5 h-3.5 w-28 rounded-md" />
          </div>
        ))}
      </div>

      {/* Today's Focus */}
      <div
        aria-hidden="true"
        className="mt-8 rounded-3xl border border-line bg-surface p-6 shadow-soft"
      >
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-6 w-36 rounded-md" />
          <Skeleton className="h-8 w-28 rounded-xl" />
        </div>
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          <Skeleton className="h-16 rounded-2xl" />
          <Skeleton className="h-16 rounded-2xl" />
        </div>
      </div>

      {/* 2-Column Command Center */}
      <div aria-hidden="true" className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-8 lg:col-span-8">
          <div className="rounded-3xl border border-line bg-surface p-7 shadow-soft">
            <Skeleton className="h-4 w-32 rounded-md" />
            <Skeleton className="mt-3 h-7 w-2/3 rounded-lg" />
            <Skeleton className="mt-2.5 h-4 w-full max-w-lg rounded-md" />
            <Skeleton className="mt-5 h-9 w-36 rounded-xl" />
          </div>
          <div className="rounded-3xl border border-line bg-surface p-6 shadow-soft">
            <Skeleton className="h-5 w-40 rounded-md" />
            <Skeleton className="mt-4 h-32 rounded-2xl" />
          </div>
        </div>
        <div className="space-y-8 lg:col-span-4">
          <div className="rounded-3xl border border-line bg-surface p-6 shadow-soft">
            <Skeleton className="h-5 w-32 rounded-md" />
            <div className="mt-4 space-y-3">
              <Skeleton className="h-20 rounded-2xl" />
              <Skeleton className="h-20 rounded-2xl" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Suspense fallback for AllNotesPage.
 */
export function AllNotesRouteFallback() {
  return (
    <div className="mx-auto max-w-6xl">
      <div aria-hidden="true" className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-20 rounded-md" />
          <Skeleton className="h-8 w-36 rounded-lg" />
          <Skeleton className="h-4 w-72 max-w-full rounded-md" />
        </div>
        <Skeleton className="h-9 w-28 rounded-xl" />
      </div>

      <div aria-hidden="true" className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center">
        <Skeleton className="h-10 flex-1 rounded-xl" />
        <Skeleton className="h-10 w-36 rounded-xl" />
        <Skeleton className="h-10 w-36 rounded-xl" />
        <Skeleton className="h-10 w-44 rounded-xl" />
      </div>

      <NoteCardSkeleton count={6} label="Loading all notes" showReadingProgress />
    </div>
  );
}

/**
 * Suspense fallback for BookmarksPage.
 */
export function BookmarksRouteFallback() {
  return (
    <div className="mx-auto max-w-6xl">
      <div aria-hidden="true" className="mb-8 space-y-2">
        <Skeleton className="h-3.5 w-24 rounded-md" />
        <Skeleton className="h-8 w-40 rounded-lg" />
        <Skeleton className="h-4 w-80 max-w-full rounded-md" />
      </div>
      <NoteCardSkeleton count={3} label="Loading bookmarks" />
    </div>
  );
}

/**
 * Suspense fallback for FavoritesPage.
 */
export function FavoritesRouteFallback() {
  return (
    <div className="mx-auto max-w-6xl">
      <div aria-hidden="true" className="mb-8 space-y-2">
        <Skeleton className="h-3.5 w-24 rounded-md" />
        <Skeleton className="h-8 w-36 rounded-lg" />
        <Skeleton className="h-4 w-80 max-w-full rounded-md" />
      </div>
      <NoteCardSkeleton count={3} label="Loading favorites" />
    </div>
  );
}

/**
 * Suspense fallback for RecentPage.
 */
export function RecentRouteFallback() {
  return (
    <div className="mx-auto max-w-4xl">
      <div aria-hidden="true" className="mb-8 space-y-2">
        <Skeleton className="h-3.5 w-36 rounded-md" />
        <Skeleton className="h-8 w-48 rounded-lg" />
        <Skeleton className="h-4 w-64 max-w-full rounded-md" />
      </div>
      <RecentViewSkeleton count={4} label="Loading recently viewed notes" />
    </div>
  );
}

/**
 * Suspense fallback for CategoriesPage.
 */
export function CategoriesRouteFallback() {
  return (
    <div className="mx-auto max-w-6xl">
      <div aria-hidden="true" className="mb-8 space-y-2">
        <Skeleton className="h-3.5 w-16 rounded-md" />
        <Skeleton className="h-8 w-40 rounded-lg" />
        <Skeleton className="h-4 w-80 max-w-full rounded-md" />
      </div>
      <CategoryCardSkeleton count={6} label="Loading categories" />
    </div>
  );
}

/**
 * Suspense fallback for NeuralGoalsPage.
 */
export function NeuralGoalsRouteFallback() {
  return (
    <div className="mx-auto max-w-6xl pb-24">
      {/* Hero */}
      <div
        aria-hidden="true"
        className="mb-8 rounded-3xl border border-line bg-surface p-6 shadow-soft sm:p-8"
      >
        <Skeleton className="h-3.5 w-28 rounded-md" />
        <Skeleton className="mt-2 h-8 w-48 rounded-lg" />
        <Skeleton className="mt-2 h-4 w-80 max-w-full rounded-md" />
      </div>

      {/* 3 Overview Stat Cards */}
      <div aria-hidden="true" className="mb-6 grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((idx) => (
          <div key={idx} className="rounded-2xl border border-line bg-surface p-5 shadow-soft">
            <Skeleton className="h-3.5 w-28 rounded-md" />
            <Skeleton className="mt-3 h-7 w-10 rounded-md" />
          </div>
        ))}
      </div>

      {/* Tabs & Filters */}
      <div aria-hidden="true" className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-10 w-72 rounded-xl" />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-44 rounded-xl" />
          <Skeleton className="h-9 w-28 rounded-xl" />
        </div>
      </div>

      <NeuralGoalCardSkeleton count={3} label="Loading Neural Goals" />
    </div>
  );
}

/**
 * Suspense fallback for SettingsPage.
 * Respects `--reading-width` preference.
 */
export function SettingsRouteFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading settings"
      className="mx-auto pb-20"
      style={{ maxWidth: 'calc(var(--reading-width, 46rem) + 4rem)' }}
    >
      <span className="sr-only">Loading settings</span>

      <div aria-hidden="true" className="mb-8 space-y-2">
        <Skeleton className="h-3.5 w-24 rounded-md" />
        <Skeleton className="h-8 w-32 rounded-lg" />
        <Skeleton className="h-4 w-72 max-w-full rounded-md" />
      </div>

      <div aria-hidden="true" className="space-y-8">
        {[0, 1].map((group) => (
          <div key={group} className="space-y-3">
            <Skeleton className="h-3.5 w-24 rounded-md" />
            <div className="space-y-3 rounded-2xl border border-line bg-surface p-5 shadow-soft">
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-32 rounded-md" />
                  <Skeleton className="h-3.5 w-56 rounded-md" />
                </div>
                <Skeleton className="h-9 w-44 rounded-xl" />
              </div>
              <div className="flex items-center justify-between gap-4 border-t border-line/70 pt-3">
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-28 rounded-md" />
                  <Skeleton className="h-3.5 w-48 rounded-md" />
                </div>
                <Skeleton className="h-9 w-40 rounded-xl" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Suspense fallback for NeuralInterviewPage.
 * Preserves max-w-6xl layout, 3 summary metric cards, mode tabs, and topic cards.
 */
export function NeuralInterviewRouteFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="Loading Neural Interview"
      className="mx-auto max-w-6xl pb-20"
    >
      <span className="sr-only">Loading Neural Interview</span>

      <div aria-hidden="true" className="mb-8 space-y-2.5">
        <Skeleton className="h-9 w-64 max-w-full rounded-lg" />
        <Skeleton className="h-4 w-72 max-w-full rounded-md" />
      </div>

      <div aria-hidden="true" className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-line bg-surface p-5 shadow-soft"
          >
            <Skeleton className="h-4 w-4 rounded-md" />
            <Skeleton className="mt-3 h-8 w-16 rounded-md" />
            <Skeleton className="mt-2 h-3.5 w-24 rounded-md" />
          </div>
        ))}
      </div>

      <div aria-hidden="true" className="mt-6 grid grid-cols-3 gap-2.5">
        <Skeleton className="h-12 rounded-xl" />
        <Skeleton className="h-12 rounded-xl" />
        <Skeleton className="h-12 rounded-xl" />
      </div>

      <div aria-hidden="true" className="mt-6 space-y-3">
        <Skeleton className="h-11 w-full rounded-xl" />
        <div className="flex flex-wrap gap-2.5">
          <Skeleton className="h-9 w-36 rounded-xl" />
          <Skeleton className="h-9 w-36 rounded-xl" />
          <Skeleton className="h-9 w-36 rounded-xl" />
        </div>
      </div>

      <div aria-hidden="true" className="mt-6 space-y-3">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="flex items-center justify-between rounded-2xl border border-line bg-surface p-4 shadow-soft"
          >
            <div className="flex items-center gap-3">
              <Skeleton className="h-10 w-10 rounded-xl" />
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-40 rounded-md" />
                <Skeleton className="h-3.5 w-28 rounded-md" />
              </div>
            </div>
            <Skeleton className="h-6 w-24 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
