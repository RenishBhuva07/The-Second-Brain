import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Clock, Code2 } from 'lucide-react';
import { BookmarkActionButton, FavoriteActionButton } from '@/components/ui/NeuralActionButton';
import { getCategory } from '@/data/categories';
import { formatDate } from '@/lib/format';
import { useRevision } from '@/context/RevisionContext';
import { useFavorites } from '@/context/FavoritesContext';
import { useUserData } from '@/context/UserDataContext';
import { LearningStatusBadges } from '@/components/ui/LearningStatusBadge';
import { CategoryBadge } from '@/components/ui/CategoryBadge';
import { TopicWatermark, type TopicWatermarkVariant } from '@/components/ui/CardWatermark';
import { NoteReadingProgress } from '@/components/notes/NoteReadingProgress';
import type { Topic } from '@/types/content';

interface TopicCardProps {
  topic: Topic;
  bookmarked: boolean;
  onToggleBookmark: (slug: string) => void;
  favorited?: boolean;
  onToggleFavorite?: (slug: string) => void;
  watermark?: TopicWatermarkVariant;
  index?: number;
  showReadingProgress?: boolean;
  /** Scopes Dashboard-specific padding, equal-height alignment, and status-row synchronization. */
  dashboardLayout?: boolean;
  /** Reserves status-row height on multi-column viewports when a sibling card in the same row has status badges. */
  reserveStatusSpace?: boolean;
}

export function TopicCard({
  topic,
  bookmarked,
  onToggleBookmark,
  favorited,
  onToggleFavorite,
  watermark,
  index = 0,
  showReadingProgress = false,
  dashboardLayout = false,
  reserveStatusSpace = false,
}: TopicCardProps) {
  const { getTopicRevisions, isNoteLearned } = useRevision();
  const favoritesContext = useFavorites();
  const { readingProgress, isHydrated } = useUserData();
  const category = showReadingProgress ? getCategory(topic.meta.category) : undefined;
  const isFav = favorited ?? favoritesContext.isFavorited(topic.meta.slug);
  const handleToggleFavorite = onToggleFavorite ?? favoritesContext.toggleFavorite;
  const revisionInfo = getTopicRevisions(topic.meta.slug);
  const isLearned = isNoteLearned(topic.id || topic.meta.slug);
  const isMastered = revisionInfo.revisionCount >= 3;

  return (
    <motion.article
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.04, 0.3), ease: [0.22, 1, 0.36, 1] }}
      className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-surface shadow-soft transition-all duration-300 hover:shadow-lift ${
        dashboardLayout ? 'h-full p-4 sm:p-5' : 'p-5'
      } ${
        isMastered ? 'border-amber-400/40 hover:border-amber-500/60' : 'border-line hover:border-accent/40'
      }`}
    >
      {watermark && <TopicWatermark variant={watermark} />}

      {/* First Row: Category (left) & Actions (top-right) */}
      <div
        className={`relative z-10 flex items-center justify-between gap-2 ${
          dashboardLayout
            ? isLearned
              ? 'mb-3'
              : reserveStatusSpace
                ? 'mb-4 sm:mb-3'
                : 'mb-4'
            : 'mb-2.5'
        }`}
      >
        <div className="min-w-0">
          <CategoryBadge category={topic.meta.category} asLink />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <FavoriteActionButton
            favorited={isFav}
            presentation="compact"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleToggleFavorite(topic.meta.slug);
            }}
            aria-label={
              isFav
                ? `Remove ${topic.meta.title} from favorites`
                : `Add ${topic.meta.title} to favorites`
            }
            title={isFav ? 'Remove from favorites' : 'Add to favorites'}
          />
          <BookmarkActionButton
            bookmarked={bookmarked}
            presentation="compact"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleBookmark(topic.meta.slug);
            }}
            aria-label={bookmarked ? `Remove bookmark from ${topic.meta.title}` : `Bookmark ${topic.meta.title}`}
            title={bookmarked ? 'Remove bookmark' : 'Bookmark this note'}
          />
        </div>
      </div>

      {/* Second Row: Learning Status Badges */}
      {isLearned ? (
        <div className={`relative z-10 ${dashboardLayout ? 'mb-3' : 'mb-2.5'}`}>
          <LearningStatusBadges
            isLearned={isLearned}
            revisionCount={revisionInfo.revisionCount}
          />
        </div>
      ) : dashboardLayout && reserveStatusSpace ? (
        <div className="relative z-10 mb-3 hidden h-6 sm:block" aria-hidden="true" />
      ) : null}

      <Link to={`/notes/${topic.meta.slug}`} className="relative z-10 block">
        <h3 className="text-balance text-lg font-semibold leading-snug text-ink transition-colors group-hover:text-accent">
          {topic.meta.title}
        </h3>
        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">{topic.meta.description}</p>
      </Link>

      <div className={`relative z-10 mt-3 flex flex-wrap gap-1.5 ${dashboardLayout ? 'mb-4' : ''}`}>
        {topic.meta.tags.slice(0, 3).map((tag) => (
          <span key={tag} className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted">
            {tag}
          </span>
        ))}
      </div>

      {showReadingProgress && (
        <NoteReadingProgress
          progress={readingProgress[topic.meta.slug]}
          accentColor={category?.accent ?? '#8067F5'}
          isHydrated={isHydrated}
          className="relative z-10 mt-4 border-t border-line pt-3"
        />
      )}

      <div className={`relative z-10 flex items-center gap-4 border-t border-line text-xs text-muted ${
        dashboardLayout ? 'mt-auto pt-3.5' : 'mt-4 pt-3'
      }`}>
        <span className="inline-flex items-center gap-1">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          {topic.meta.readingTime} min read
        </span>
        {topic.codeExamples > 0 && (
          <span className="inline-flex items-center gap-1">
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            {topic.codeExamples} {topic.codeExamples === 1 ? 'example' : 'examples'}
          </span>
        )}
        <span className="ml-auto">{formatDate(topic.meta.updatedAt)}</span>
      </div>
    </motion.article>
  );
}

export function TopicRow({
  topic,
  bookmarked,
  onToggleBookmark,
  favorited,
  onToggleFavorite,
}: Omit<TopicCardProps, 'index' | 'watermark'>) {
  const category = getCategory(topic.meta.category);
  const { getTopicRevisions, isNoteLearned } = useRevision();
  const favoritesContext = useFavorites();
  const isFav = favorited ?? favoritesContext.isFavorited(topic.meta.slug);
  const handleToggleFavorite = onToggleFavorite ?? favoritesContext.toggleFavorite;
  const revisionInfo = getTopicRevisions(topic.meta.slug);
  const isLearned = isNoteLearned(topic.id || topic.meta.slug);
  return (
    <article className="group relative flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-soft transition-shadow duration-300 hover:shadow-lift sm:px-5">
      <span
        aria-hidden="true"
        className="h-10 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: category?.accent ?? '#8067F5' }}
      />
      <div className="min-w-0 flex-1">
        <Link to={`/notes/${topic.meta.slug}`} className="block">
          <p className="truncate font-semibold text-ink transition-colors group-hover:text-accent">{topic.meta.title}</p>
          <p className="mt-0.5 truncate text-sm text-muted">{topic.meta.description}</p>
        </Link>
      </div>
      <CategoryBadge
        category={topic.meta.category}
        className="hidden shrink-0 sm:inline-flex"
      />
      <LearningStatusBadges
        isLearned={isLearned}
        revisionCount={revisionInfo.revisionCount}
        className="hidden md:inline-flex shrink-0"
      />
      <span className="hidden w-20 shrink-0 text-right text-xs text-muted md:inline">{topic.meta.readingTime} min</span>
      <FavoriteActionButton
        favorited={isFav}
        presentation="compact"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          handleToggleFavorite(topic.meta.slug);
        }}
        aria-label={
          isFav
            ? `Remove ${topic.meta.title} from favorites`
            : `Add ${topic.meta.title} to favorites`
        }
        title={isFav ? 'Remove from favorites' : 'Add to favorites'}
      />
      <BookmarkActionButton
        bookmarked={bookmarked}
        presentation="compact"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggleBookmark(topic.meta.slug);
        }}
        aria-label={bookmarked ? `Remove bookmark from ${topic.meta.title}` : `Bookmark ${topic.meta.title}`}
        title={bookmarked ? 'Remove bookmark' : 'Bookmark this note'}
      />
    </article>
  );
}
