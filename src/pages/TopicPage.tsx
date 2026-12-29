import { Link, Navigate, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, RotateCcw } from 'lucide-react';
import { NoteHero } from '@/components/notes/hero/NoteHero';
import { NoteBody } from '@/components/content/NoteBody';
import { NoteEditorModal } from '@/components/notes/NoteEditorModal';
import { DeleteNoteModal } from '@/components/notes/DeleteNoteModal';
import { NeuralConfirmDialog } from '@/components/ui/NeuralConfirmDialog';
import { NoteDetailSkeleton } from '@/components/skeletons/NoteDetailSkeleton';
import { EmptyState } from '@/components/ui/PageHeader';
import { LinkedFromSection } from '@/components/notes/LinkedFromSection';
import { NeuralChallengesSection } from '@/components/notes/NeuralChallengesSection';
import {
  MobileTableOfContents,
  TableOfContents,
  useActiveHeading,
  useTableOfContents,
} from '@/components/notes/TableOfContents';
import { buildContentTocFromBlocks, buildTopicTocItems } from '@/lib/toc';
import { ReadingProgressBar, useReadingProgressState } from '@/hooks/useReadingProgress';
import { useReadingActivityTracker } from '@/hooks/useReadingActivityTracker';
import { getCategory } from '@/data/categories';
import { useNotes } from '@/context/NotesContext';
import { useUserData } from '@/context/UserDataContext';
import { useFavorites } from '@/context/FavoritesContext';
import { useRevision } from '@/context/RevisionContext';
import { useNeuralCelebration } from '@/hooks/useNeuralCelebration';
import { RevisionHistoryModal } from '@/components/revision/RevisionHistoryModal';
import { FloatingEditNoteButton } from '@/components/notes/FloatingEditNoteButton';
import { getVisibleNeuralChallenges } from '@/lib/neuralChallenges';
import { copyTextToClipboard } from '@/lib/clipboard';
import { resolveNoteMarkdownContent } from '@/lib/noteUtils';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export function TopicPage() {
  const { slug } = useParams<{ slug: string }>();
  const { getNoteBySlug, loading: notesLoading, hasAuthoritativeLoad, loadError, refreshNotes } = useNotes();
  const topic = slug ? getNoteBySlug(slug) : undefined;

  if (!topic) {
    if (notesLoading && !hasAuthoritativeLoad) {
      return <NoteDetailSkeleton />;
    }

    if (loadError && !hasAuthoritativeLoad) {
      return (
        <div className="mx-auto max-w-3xl py-8">
          <EmptyState
            icon={RotateCcw}
            title="Unable to load this note"
            description={loadError}
            action={
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void refreshNotes()}
                  className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-canvas transition hover:opacity-90"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Retry
                </button>
                <Link
                  to="/notes"
                  className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink transition hover:bg-surface-2"
                >
                  Browse All Notes
                </Link>
              </div>
            }
          />
        </div>
      );
    }

    return <Navigate to="/404" replace />;
  }

  return <TopicView key={topic.meta.slug} slug={topic.meta.slug} />;
}

function TopicView({ slug }: { slug: string }) {
  const location = useLocation();
  const revealTabId = (location.state as { revealTabId?: string } | null)?.revealTabId;
  const {
    getNoteBySlug,
    getAdjacentNotes,
    getBacklinks,
    getPreviousNoteVersion,
    restorePreviousVersion,
  } = useNotes();
  const topic = getNoteBySlug(slug)!;
  const backlinks = getBacklinks(topic.id);
  const {
    isBookmarked,
    toggleBookmark,
    recordView,
    saveProgress,
    getProgress,
    flushPendingProgress,
    isSyncing: isUserDataSyncing,
    isProgressLoading,
  } = useUserData();
  const { isFavorited, toggleFavorite } = useFavorites();
  const {
    getTopicRevisions,
    markAsRevised,
    deleteRevision,
    isNoteLearned,
    isLearningHydrated,
    markAsLearned,
  } = useRevision();
  const {
    beginLearningPresentation,
    cancelLearningPresentation,
    triggerNeuralIgnition,
  } = useNeuralCelebration();
  const [toast, setToast] = useState<{
    message: string;
    variant: 'status' | 'error';
  } | null>(null);
  const [previousVersionInfo, setPreviousVersionInfo] = useState<{
    version: number;
    title: string;
    createdAt: string;
  } | null>(null);
  const [restoreModalOpen, setRestoreModalOpen] = useState(false);
  const [restoringVersion, setRestoringVersion] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let cancelled = false;
    const version = topic.meta.version ?? 1;
    if (version <= 1) {
      setPreviousVersionInfo(null);
      return;
    }
    getPreviousNoteVersion(topic.id || slug)
      .then((info) => {
        if (!cancelled) setPreviousVersionInfo(info);
      })
      .catch(() => {
        if (!cancelled) setPreviousVersionInfo(null);
      });
    return () => {
      cancelled = true;
    };
  }, [topic.id, topic.meta.version, slug, getPreviousNoteVersion]);
  const noteContentRef = useRef<HTMLDivElement>(null);
  const {
    progress,
    persistableProgress,
    isShortNote,
  } = useReadingProgressState({
    contentRef: noteContentRef,
    noteKey: slug,
    plainText: topic.plainText,
    readingTime: topic.meta.readingTime,
    enabled: !isProgressLoading,
  });

  const persistedProgress = getProgress(slug);

  useReadingActivityTracker({
    noteId: topic.id,
    slug,
    noteTitle: topic.meta.title,
    progress,
    persistedProgress,
    isShortNote,
    isUserDataSyncing,
  });
  const category = getCategory(topic.meta.category);
  const { previous, next } = getAdjacentNotes(slug);
  const bookmarked = isBookmarked(slug);
  const favorited = isFavorited(slug);
  const revisionInfo = getTopicRevisions(slug);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const handleOpenEdit = useCallback(() => setEditModalOpen(true), []);
  const handleCopyMarkdown = useCallback(async (): Promise<boolean> => {
    const markdown = resolveNoteMarkdownContent(topic);
    try {
      await copyTextToClipboard(markdown);
      return true;
    } catch {
      setToast({
        message: 'Failed to copy Markdown to clipboard.',
        variant: 'error',
      });
      return false;
    }
  }, [topic]);

  const [activeTabsByGroup, setActiveTabsByGroup] = useState<Record<number, string>>({});

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const syncActiveTabs = () => {
      const groups = document.querySelectorAll('[data-neural-tabs-group]');
      const next: Record<number, string> = {};
      groups.forEach((el, idx) => {
        const activeIdAttr = el.getAttribute('data-active-tab-id');
        if (activeIdAttr) next[idx] = activeIdAttr;
      });
      setActiveTabsByGroup((prev) => {
        const prevKeys = Object.keys(prev);
        const nextKeys = Object.keys(next);
        if (
          prevKeys.length === nextKeys.length &&
          nextKeys.every((k) => prev[Number(k)] === next[Number(k)])
        ) {
          return prev;
        }
        return next;
      });
    };

    syncActiveTabs();
    window.addEventListener('second-brain:tabs-change', syncActiveTabs);
    return () => window.removeEventListener('second-brain:tabs-change', syncActiveTabs);
  }, [slug]);

  const content = topic.Content ? <topic.Content /> : null;
  const dynamicToc = useTableOfContents(content);
  const blockToc = useMemo(
    () =>
      topic.contentBlocks && topic.contentBlocks.length > 0
        ? buildContentTocFromBlocks(topic.contentBlocks, activeTabsByGroup)
        : [],
    [topic.contentBlocks, activeTabsByGroup]
  );
  const contentToc =
    blockToc.length > 0 ? blockToc : topic.toc && topic.toc.length > 0 ? topic.toc : dynamicToc;

  const hasChallenges = useMemo(
    () => getVisibleNeuralChallenges(topic.practiceProblems).length > 0,
    [topic.practiceProblems]
  );
  const hasBacklinks = backlinks.length > 0;

  const tocItems = useMemo(
    () =>
      buildTopicTocItems({
        contentToc,
        hasChallenges,
        hasBacklinks,
      }),
    [contentToc, hasChallenges, hasBacklinks]
  );
  const tocIds = useMemo(() => tocItems.map((item) => item.id), [tocItems]);
  const activeId = useActiveHeading(tocIds);

  const relatedNotes = useMemo(
    () =>
      (topic.meta.related ?? [])
        .map((relatedSlug) => getNoteBySlug(relatedSlug))
        .filter((item): item is NonNullable<typeof item> => item !== undefined),
    [topic.meta.related, getNoteBySlug]
  );
  const hasRelated = relatedNotes.length > 0;
  const hasAdjacentNav = Boolean(previous || next);
  const isNavDirectlyAfterChallenges = hasChallenges && !hasBacklinks && !hasRelated;

  useEffect(() => {
    if (typeof window === 'undefined' || !location.hash) return;
    let targetId = location.hash.slice(1);
    try {
      targetId = decodeURIComponent(targetId);
    } catch {
      // Keep raw hash fragment if decoding fails
    }
    if (!targetId) return;

    const raf = window.requestAnimationFrame(() => {
      const target = document.getElementById(targetId);
      if (target) {
        window.dispatchEvent(
          new CustomEvent('second-brain:reveal-heading', { detail: { id: targetId } })
        );
        target.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [slug, location.hash]);

  useEffect(() => {
    document.title = `${topic.meta.title} · The Second Brain`;
  }, [topic.meta.title]);

  useEffect(() => {
    recordView(slug, topic.id);
  }, [slug, topic.id, recordView]);

  const latestPendingSaveRef = useRef<{ slug: string; noteId: string; progress: number } | null>(
    null
  );

  useEffect(() => {
    if (persistableProgress === null || persistableProgress <= persistedProgress) {
      latestPendingSaveRef.current = null;
      return;
    }

    latestPendingSaveRef.current = {
      slug,
      noteId: topic.id,
      progress: persistableProgress,
    };

    const timer = window.setTimeout(() => {
      const pending = latestPendingSaveRef.current;
      if (pending && pending.slug === slug) {
        saveProgress(pending.slug, pending.progress, pending.noteId);
        latestPendingSaveRef.current = null;
      }
    }, 400);

    return () => {
      window.clearTimeout(timer);
    };
  }, [slug, topic.id, persistableProgress, persistedProgress, saveProgress]);

  // Flush any unsaved progress immediately when switching notes, unmounting, or hiding the tab
  useEffect(() => {
    const flushCurrent = () => {
      const pending = latestPendingSaveRef.current;
      if (pending && pending.slug === slug) {
        saveProgress(pending.slug, pending.progress, pending.noteId);
        latestPendingSaveRef.current = null;
      }
      void flushPendingProgress(slug);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushCurrent();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      flushCurrent();
    };
  }, [slug, saveProgress, flushPendingProgress]);

  return (
    <>
      <ReadingProgressBar progress={progress} />
      <FloatingEditNoteButton onClick={handleOpenEdit} />

      <div className="mx-auto flex w-full justify-center gap-8 transition-all duration-300 ease-out lg:-mb-4 xl:gap-12">
        <article
          className="w-full min-w-0 transition-all duration-300 ease-out"
          style={{ maxWidth: 'var(--reading-width, 46rem)' }}
        >
          <NoteHero
            breadcrumbs={[
              { label: 'Home', to: '/' },
              { label: category?.title ?? 'Notes', to: `/categories/${topic.meta.category}` },
              { label: topic.meta.title },
            ]}
            categorySlug={topic.meta.category}
            categoryTitle={category?.title ?? topic.meta.category}
            subcategory={topic.meta.subcategory}
            categoryAccent={category?.accent}
            title={topic.meta.title}
            description={topic.meta.description}
            readingTime={topic.meta.readingTime}
            updatedAt={topic.meta.updatedAt}
            revisionCount={revisionInfo.revisionCount}
            tags={topic.meta.tags}
            topicSlug={slug}
            favorited={favorited}
            bookmarked={bookmarked}
            deleteTitle={topic.meta.source === 'builtin' ? 'Hide built-in note' : 'Delete note'}
            onToggleFavorite={() => toggleFavorite(slug, topic.id)}
            onToggleBookmark={() => toggleBookmark(slug, topic.id)}
            onCopyMarkdown={handleCopyMarkdown}
            onEdit={handleOpenEdit}
            onDelete={() => setDeleteModalOpen(true)}
            onRestorePreviousVersion={
              previousVersionInfo
                ? () => {
                    setRestoreError(null);
                    setRestoreModalOpen(true);
                  }
                : undefined
            }
            onRevise={(targetSlug, remarks) =>
              markAsRevised(targetSlug, remarks, topic.id, topic.meta.title)
            }
            isLearned={isNoteLearned(topic.id || slug)}
            isLearningHydrated={isLearningHydrated}
            onMarkLearned={async () => {
              const noteKey = topic.id || slug;
              if (isNoteLearned(noteKey)) return;
              const guardId = beginLearningPresentation([noteKey, slug]);
              try {
                const result = await markAsLearned({
                  noteId: noteKey,
                  slug,
                  noteTitle: topic.meta.title,
                  contentVersion: topic.meta.version ?? null,
                });
                if (result.transitioned) {
                  const celebrated = triggerNeuralIgnition({
                    operationId: result.operationId,
                    noteId: noteKey,
                    slug,
                    noteTitle: topic.meta.title,
                    guardId,
                  });
                  if (!celebrated) {
                    setToast({ message: 'Marked as learned', variant: 'status' });
                  }
                } else {
                  cancelLearningPresentation(guardId);
                }
              } catch (err) {
                cancelLearningPresentation(guardId);
                throw err;
              }
            }}
            onOpenRevisionHistory={() => setHistoryModalOpen(true)}
          />

          {toast && (
            <div
              role={toast.variant === 'error' ? 'alert' : 'status'}
              aria-live={toast.variant === 'error' ? 'assertive' : 'polite'}
              className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-xl border bg-surface px-4 py-2.5 text-sm shadow-lg ${
                toast.variant === 'error'
                  ? 'border-danger/40 text-danger'
                  : 'border-line text-ink'
              }`}
            >
              <span>{toast.message}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setToast(null)}
                className="text-muted hover:text-ink focus:outline-none"
              >
                ×
              </button>
            </div>
          )}

          <div
            ref={noteContentRef}
            data-testid="note-content-body"
            className="flow-root [&>.brain-prose>*:last-child]:mb-0 [&_.brain-prose>.brain-prose>*:last-child]:mb-0"
          >
            <MobileTableOfContents items={tocItems} activeId={activeId} />
          <NoteBody note={topic} revealTabId={revealTabId} />
          </div>

          <NeuralChallengesSection challenges={topic.practiceProblems} />

          <LinkedFromSection backlinks={backlinks} showDivider={!hasChallenges} />

          <RevisionHistoryModal
            isOpen={historyModalOpen}
            onClose={() => setHistoryModalOpen(false)}
            revisionInfo={revisionInfo}
            topicSlug={slug}
            topicTitle={topic.meta.title}
            onDeleteRevision={(revId) => deleteRevision(slug, revId)}
          />

          <NoteEditorModal
            open={editModalOpen}
            onClose={() => setEditModalOpen(false)}
            noteToEdit={topic}
          />

          <DeleteNoteModal
            open={deleteModalOpen}
            onClose={() => setDeleteModalOpen(false)}
            note={topic}
          />

          <NeuralConfirmDialog
            open={restoreModalOpen}
            onClose={() => !restoringVersion && setRestoreModalOpen(false)}
            onConfirm={async () => {
              setRestoringVersion(true);
              setRestoreError(null);
              try {
                await restorePreviousVersion(topic.id || slug, topic.meta.version);
                setRestoreModalOpen(false);
              } catch (err) {
                setRestoreError(err instanceof Error ? err.message : 'Failed to restore previous version.');
              } finally {
                setRestoringVersion(false);
              }
            }}
            title="Restore Previous Version"
            subtitle={
              previousVersionInfo
                ? `Snapshot V${previousVersionInfo.version} · ${previousVersionInfo.title}`
                : undefined
            }
            description={
              <p>
                Restore the immediately previous saved version of this note? Your current content will be
                preserved as the new recovery snapshot so you can reverse this restore if needed.
              </p>
            }
            confirmLabel="Restore Version"
            loading={restoringVersion}
            errorMessage={restoreError}
            icon={<RotateCcw className="h-5 w-5" aria-hidden="true" />}
          />

          {hasRelated && (
            <nav
              aria-label="Related topics"
              data-testid="related-concepts-section"
              className={!hasChallenges && !hasBacklinks ? 'mt-4 border-t border-line pt-4' : 'mt-8'}
            >
              <h2 className="mb-4 text-lg font-bold text-ink">Related concepts</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {relatedNotes.map((related) => (
                  <Link
                    key={related.meta.slug}
                    to={`/notes/${related.meta.slug}`}
                    className="group rounded-xl border border-line bg-surface px-4 py-3 shadow-soft transition hover:border-accent/40"
                  >
                    <p className="truncate text-sm font-semibold text-ink transition-colors group-hover:text-accent">
                      {related.meta.title}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted">{related.meta.description}</p>
                  </Link>
                ))}
              </div>
            </nav>
          )}

          {hasAdjacentNav && (
            <nav
              aria-label="Topic navigation"
              data-testid="topic-navigation-section"
              className={`grid gap-4 sm:grid-cols-2 ${
                isNavDirectlyAfterChallenges ? 'mt-8' : 'mt-4 border-t border-line pt-4'
              }`}
            >
              {previous ? (
                <Link
                  to={`/notes/${previous.meta.slug}`}
                  className="group rounded-2xl border border-line bg-surface p-4 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift"
                >
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-muted">
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Previous
                  </span>
                  <span className="mt-1 block font-semibold text-ink transition-colors group-hover:text-accent">{previous.meta.title}</span>
                </Link>
              ) : (
                <span />
              )}
              {next && (
                <Link
                  to={`/notes/${next.meta.slug}`}
                  className="group rounded-2xl border border-line bg-surface p-4 text-right shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift"
                >
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-muted">
                    Next
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <span className="mt-1 block font-semibold text-ink transition-colors group-hover:text-accent">{next.meta.title}</span>
                </Link>
              )}
            </nav>
          )}
        </article>

        {tocItems && tocItems.length > 0 && (
          <aside
            className="sticky top-12 hidden max-h-[calc(100vh-9rem)] w-60 shrink-0 overflow-y-auto pb-4 pl-1 pr-1 pt-2 scrollbar-thin xl:block"
            aria-label="Reading helpers"
          >
            <TableOfContents items={tocItems} activeId={activeId} />
          </aside>
        )}
      </div>
    </>
  );
}
