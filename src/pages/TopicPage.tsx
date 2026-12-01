import { Navigate, useLocation, useParams, Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, Clock, CalendarDays, Pencil, Star, Tag, Trash2 } from 'lucide-react';
import { Breadcrumbs } from '@/components/ui/PageHeader';
import { NoteBody } from '@/components/content/NoteBody';
import { NoteEditorModal } from '@/components/notes/NoteEditorModal';
import { DeleteNoteModal } from '@/components/notes/DeleteNoteModal';
import { LinkedFromSection } from '@/components/notes/LinkedFromSection';
import { TableOfContents, useActiveHeading, useTableOfContents } from '@/components/notes/TableOfContents';
import { ReadingProgressBar, useReadingProgress } from '@/hooks/useReadingProgress';
import { useReadingActivityTracker } from '@/hooks/useReadingActivityTracker';
import { getCategory } from '@/data/categories';
import { useNotes } from '@/context/NotesContext';
import { useUserData } from '@/context/UserDataContext';
import { useFavorites } from '@/context/FavoritesContext';
import { useRevision } from '@/context/RevisionContext';
import { RevisionAction } from '@/components/revision/RevisionAction';
import { RevisionHistoryModal } from '@/components/revision/RevisionHistoryModal';
import { formatDate } from '@/lib/format';
import { RibbonStripBadge } from '@/components/ui/RichBadge';
import { RevisionBadge } from '@/components/ui/RevisionBadge';
import { useEffect, useState } from 'react';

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
  const { isBookmarked, toggleBookmark, recordView, saveProgress, getProgress, isSyncing: isUserDataSyncing } = useUserData();
  const { isFavorited, toggleFavorite } = useFavorites();
  const { getTopicRevisions, markAsRevised, deleteRevision } = useRevision();
  const progress = useReadingProgress();

  useReadingActivityTracker({
    noteId: topic.id,
    slug,
    noteTitle: topic.meta.title,
    progress,
    persistedProgress: getProgress(slug),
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

  const content = topic.Content ? <topic.Content /> : null;
  const dynamicToc = useTableOfContents(content);
  const tocItems = topic.toc && topic.toc.length > 0 ? topic.toc : dynamicToc;
  const activeId = useActiveHeading(tocItems.map((item) => item.id));

  useEffect(() => {
    document.title = `${topic.meta.title} · The Second Brain`;
  }, [topic.meta.title]);

  useEffect(() => {
    recordView(slug, topic.id);
  }, [slug, topic.id, recordView]);

  useEffect(() => {
    const timer = window.setTimeout(() => saveProgress(slug, progress, topic.id), 400);
    return () => window.clearTimeout(timer);
  }, [slug, progress, topic.id, saveProgress]);

  return (
    <>
      <ReadingProgressBar progress={progress} />

      <div className="mx-auto flex w-full justify-center gap-8 xl:gap-12 transition-all duration-300 ease-out">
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
                onClick={() => setEditModalOpen(true)}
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

          <NoteBody note={topic} revealTabId={revealTabId} />

          <LinkedFromSection backlinks={backlinks} />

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

          {topic.meta.related && (
            <nav aria-label="Related topics" className="mt-14">
              <h2 className="mb-4 text-lg font-bold text-ink">Related concepts</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {topic.meta.related
                  .map((relatedSlug) => getNoteBySlug(relatedSlug))
                  .filter((item): item is NonNullable<typeof item> => item !== undefined)
                  .map((related) => (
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

          <nav aria-label="Topic navigation" className="mt-8 grid gap-4 border-t border-line pt-8 sm:grid-cols-2">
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
        </article>

        {tocItems && tocItems.length > 0 && (
          <aside className="sticky top-12 hidden h-fit w-60 shrink-0 py-2 xl:block" aria-label="Reading helpers">
            <TableOfContents items={tocItems} activeId={activeId} />
          </aside>
        )}
      </div>
    </>
  );
}
