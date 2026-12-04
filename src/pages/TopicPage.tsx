import { Navigate, useLocation, useParams, Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, Clock, CalendarDays, Pencil, Star, Tag, Trash2 } from 'lucide-react';
import { Breadcrumbs } from '@/components/ui/PageHeader';
import { NoteBody } from '@/components/content/NoteBody';
import { NoteEditorModal } from '@/components/notes/NoteEditorModal';
import { DeleteNoteModal } from '@/components/notes/DeleteNoteModal';
import { LinkedFromSection } from '@/components/notes/LinkedFromSection';
import { NeuralChallengesSection } from '@/components/notes/NeuralChallengesSection';
import {
  TableOfContents,
  useActiveHeading,
  useTableOfContents,
} from '@/components/notes/TableOfContents';
import { buildTopicTocItems } from '@/lib/toc';
import { ReadingProgressBar, useReadingProgressState } from '@/hooks/useReadingProgress';
import { useReadingActivityTracker } from '@/hooks/useReadingActivityTracker';
import { getCategory } from '@/data/categories';
import { useNotes } from '@/context/NotesContext';
import { useUserData } from '@/context/UserDataContext';
import { useFavorites } from '@/context/FavoritesContext';
import { useRevision } from '@/context/RevisionContext';
import { RevisionAction } from '@/components/revision/RevisionAction';
import { RevisionHistoryModal } from '@/components/revision/RevisionHistoryModal';
import { FloatingEditNoteButton } from '@/components/notes/FloatingEditNoteButton';
import { formatDate } from '@/lib/format';
import { getVisibleNeuralChallenges } from '@/lib/neuralChallenges';
import { RibbonStripBadge } from '@/components/ui/RichBadge';
import { RevisionBadge } from '@/components/ui/RevisionBadge';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export function TopicPage() {
  const { slug } = useParams<{ slug: string }>();
  const { getNoteBySlug } = useNotes();
  const topic = slug ? getNoteBySlug(slug) : undefined;

  if (!topic) return <Navigate to="/404" replace />;

  return <TopicView key={topic.meta.slug} slug={topic.meta.slug} />;
}

function TopicView({ slug }: { slug: string }) {
  const location = useLocation();
  const revealTabId = (location.state as { revealTabId?: string } | null)?.revealTabId;
  const { getNoteBySlug, getAdjacentNotes, getBacklinks } = useNotes();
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
  const { getTopicRevisions, markAsRevised, deleteRevision } = useRevision();
  const noteContentRef = useRef<HTMLDivElement>(null);
  const {
    progress,
    persistableProgress,
    isShortNote,
  } = useReadingProgressState({
    contentRef: noteContentRef,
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

  const content = topic.Content ? <topic.Content /> : null;
  const dynamicToc = useTableOfContents(content);
  const contentToc = topic.toc && topic.toc.length > 0 ? topic.toc : dynamicToc;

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
          <Breadcrumbs
            items={[
              { label: 'Home', to: '/' },
              { label: category?.title ?? 'Notes', to: `/categories/${topic.meta.category}` },
              { label: topic.meta.title },
            ]}
          />

          <header className="mb-10 border-b border-line pb-8">
            <div className="flex flex-wrap items-center gap-3">
              <Link
                to={`/categories/${topic.meta.category}`}
                className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold"
                style={{ backgroundColor: `${category?.accent ?? '#8067F5'}1f`, color: category?.accent }}
              >
                {category?.title ?? topic.meta.category}
                {topic.meta.subcategory ? ` · ${topic.meta.subcategory}` : ''}
              </Link>

              {revisionInfo.revisionCount >= 3 && (
                <RibbonStripBadge
                  label={revisionInfo.revisionCount >= 5 ? 'Mastered Concept' : 'High Retention'}
                  tier={revisionInfo.revisionCount >= 5 ? 'gold' : 'amethyst'}
                  size="sm"
                />
              )}
            </div>

            <h1 className="text-balance mt-4 text-3xl font-bold tracking-tight text-ink sm:text-4xl">{topic.meta.title}</h1>
            <p className="mt-3 text-lg leading-relaxed text-muted">{topic.meta.description}</p>

            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="h-4 w-4" aria-hidden="true" />
                {topic.meta.readingTime} min read
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                Updated {formatDate(topic.meta.updatedAt)}
              </span>

              {revisionInfo.revisionCount > 0 && (
                <RevisionBadge
                  count={revisionInfo.revisionCount}
                  size="sm"
                  onClick={() => setHistoryModalOpen(true)}
                  className="cursor-pointer"
                />
              )}

              <button
                type="button"
                onClick={() => toggleFavorite(slug, topic.id)}
                aria-pressed={favorited}
                aria-label={favorited ? 'Remove from favorites' : 'Add to favorites'}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-medium transition ${
                  favorited ? 'bg-amber-500/10 text-amber-500' : 'text-muted hover:bg-surface-2 hover:text-ink'
                }`}
              >
                <Star className={`h-4 w-4 ${favorited ? 'fill-amber-400 text-amber-500' : ''}`} />
                {favorited ? 'Favorited' : 'Favorite'}
              </button>

              <button
                type="button"
                onClick={() => toggleBookmark(slug, topic.id)}
                aria-pressed={bookmarked}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-medium transition ${
                  bookmarked ? 'bg-accent/10 text-accent' : 'text-muted hover:bg-surface-2 hover:text-ink'
                }`}
              >
                {bookmarked ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                {bookmarked ? 'Bookmarked' : 'Bookmark'}
              </button>

              <button
                type="button"
                onClick={handleOpenEdit}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-medium text-muted hover:bg-surface-2 hover:text-ink transition"
                title="Edit this note"
              >
                <Pencil className="h-4 w-4" />
                Edit
              </button>

              <button
                type="button"
                onClick={() => setDeleteModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-medium text-muted hover:bg-danger/10 hover:text-danger transition"
                title={topic.meta.source === 'builtin' ? 'Hide built-in note' : 'Delete note'}
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </button>

              <div className="sm:ml-auto">
                <RevisionAction
                  topicSlug={slug}
                  topicTitle={topic.meta.title}
                  revisionCount={revisionInfo.revisionCount}
                  onRevise={(slug, remarks) => markAsRevised(slug, remarks, topic.id)}
                  onOpenHistory={() => setHistoryModalOpen(true)}
                />
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {topic.meta.tags.map((tag) => (
                <span key={tag} className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-1 text-xs font-medium text-muted">
                  <Tag className="h-3 w-3" aria-hidden="true" />
                  {tag}
                </span>
              ))}
            </div>
          </header>

          <div
            ref={noteContentRef}
            data-testid="note-content-body"
            className="flow-root [&>.brain-prose>*:last-child]:mb-0 [&_.brain-prose>.brain-prose>*:last-child]:mb-0"
          >
            <NoteBody note={topic} revealTabId={revealTabId} />
          </div>

          <NeuralChallengesSection challenges={topic.practiceProblems} />

          <LinkedFromSection backlinks={backlinks} showDivider={!hasChallenges} />

          <RevisionHistoryModal
            isOpen={historyModalOpen}
            onClose={() => setHistoryModalOpen(false)}
            revisionInfo={revisionInfo}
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
