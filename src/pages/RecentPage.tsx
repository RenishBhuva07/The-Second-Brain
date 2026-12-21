import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { History, Library } from 'lucide-react';
import { EmptyState, PageHeader } from '@/components/ui/PageHeader';
import { useUserData } from '@/context/UserDataContext';
import { useNotes } from '@/context/NotesContext';
import { formatRelativeTime } from '@/lib/format';
import { getCategory } from '@/data/categories';
import type { Topic } from '@/types/content';
import { LearningStatusFilter } from '@/components/notes/LearningStatusFilter';
import { useLearningStatusFilter } from '@/hooks/useLearningStatusFilter';
import { getLearningStatusEmptyState } from '@/lib/learningStatus';
import { PageWatermarkBackground } from '@/components/layout/PageWatermarkBackground';
import { RecentViewSkeleton } from '@/components/skeletons/RecentViewSkeleton';

export function RecentPage() {
  const { getNoteBySlug, loading: notesLoading, hasAuthoritativeLoad } = useNotes();
  const { recent, readingProgress, isHydrated: isUserDataHydrated } = useUserData();

  useEffect(() => {
    document.title = 'Recently Viewed · The Second Brain';
  }, []);

  const entries = useMemo(
    () =>
      recent
        .map((entry) => {
          const topic = getNoteBySlug(entry.slug);
          if (!topic) return null;
          return { topic, viewedAt: entry.viewedAt, progress: readingProgress[entry.slug] ?? 0 };
        })
        .filter((entry): entry is { topic: Topic; viewedAt: number; progress: number } => entry !== null),
    [recent, readingProgress, getNoteBySlug],
  );

  const recentTopics = useMemo(() => entries.map((e) => e.topic), [entries]);
  const {
    filterValue: learningStatus,
    setFilterValue: setLearningStatus,
    clearFilter: clearLearningStatus,
    options: learningStatusOptions,
    filteredTopics,
  } = useLearningStatusFilter(recentTopics);

  const filteredEntries = useMemo(() => {
    const allowedSlugs = new Set(filteredTopics.map((t) => t.meta.slug));
    return entries.filter((e) => allowedSlugs.has(e.topic.meta.slug));
  }, [entries, filteredTopics]);

  const isInitialLoading =
    (!isUserDataHydrated && entries.length === 0) ||
    (recent.length > 0 && entries.length === 0 && (notesLoading || !hasAuthoritativeLoad));

  return (
    <>
      <PageWatermarkBackground variant="recent" />
      <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow="Pick up where you left off"
        title="Recently Viewed"
        description="Your reading history on this device, newest first."
        actions={
          entries.length > 0 ? (
            <LearningStatusFilter
              value={learningStatus}
              options={learningStatusOptions}
              onChange={setLearningStatus}
            />
          ) : undefined
        }
      />

      {isInitialLoading ? (
        <RecentViewSkeleton
          count={recent.length > 0 ? Math.min(recent.length, 4) : 4}
          label="Loading recently viewed notes"
        />
      ) : entries.length === 0 ? (
        <EmptyState
          icon={History}
          title="Nothing read yet"
          description="Open any note and it will show up here so you can easily return to it."
          action={
            <Link
              to="/notes"
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-canvas transition hover:opacity-90"
            >
              <Library className="h-4 w-4" aria-hidden="true" />
              Start reading
            </Link>
          }
        />
      ) : filteredEntries.length === 0 ? (
        (() => {
          const emptyCopy = getLearningStatusEmptyState(learningStatus, true);
          return (
            <EmptyState
              icon={History}
              title={emptyCopy.title}
              description={emptyCopy.description}
              action={
                <button
                  type="button"
                  onClick={clearLearningStatus}
                  className="rounded-xl bg-accent px-4 py-2 text-sm font-medium text-canvas transition hover:opacity-90"
                >
                  Clear filter
                </button>
              }
            />
          );
        })()
      ) : (
        <ol className="space-y-3">
          {filteredEntries.map(({ topic, viewedAt, progress }) => {
            const category = getCategory(topic.meta.category);
            return (
              <li key={topic.meta.slug}>
                <Link
                  to={`/notes/${topic.meta.slug}`}
                  className="group flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift sm:px-5"
                >
                  <span
                    aria-hidden="true"
                    className="h-10 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: category?.accent ?? '#8067F5' }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink transition-colors group-hover:text-accent">{topic.meta.title}</p>
                    <p className="mt-0.5 text-sm text-muted">
                      {category?.title} · {formatRelativeTime(viewedAt)}
                    </p>
                    <div className="mt-2 h-1 max-w-48 overflow-hidden rounded-full bg-surface-2">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(progress * 100)}%` }} />
                    </div>
                  </div>
                  <span className="shrink-0 text-xs text-muted">{Math.round(progress * 100)}% read</span>
                </Link>
              </li>
            );
          })}
        </ol>
      )}
      </div>
    </>
  );
}
