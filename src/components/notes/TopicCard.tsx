import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Bookmark, BookmarkCheck, Clock, Code2, RotateCcw } from 'lucide-react';
import { getCategory } from '@/data/categories';
import { formatDate } from '@/lib/format';
import { useRevision } from '@/context/RevisionContext';
import type { Topic } from '@/types/content';

interface TopicCardProps {
  topic: Topic;
  bookmarked: boolean;
  onToggleBookmark: (slug: string) => void;
  index?: number;
}

export function TopicCard({ topic, bookmarked, onToggleBookmark, index = 0 }: TopicCardProps) {
  const category = getCategory(topic.meta.category);
  const { getTopicRevisions } = useRevision();
  const revisionInfo = getTopicRevisions(topic.meta.slug);
  return (
    <motion.article
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: Math.min(index * 0.04, 0.3), ease: [0.22, 1, 0.36, 1] }}
      className="group relative flex flex-col rounded-2xl border border-line bg-surface p-5 shadow-soft transition-shadow duration-300 hover:shadow-lift"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <Link
          to={`/categories/${topic.meta.category}`}
          className="inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-xs font-semibold transition-opacity hover:opacity-80"
          style={{ backgroundColor: `${category?.accent ?? '#8067F5'}1f`, color: category?.accent }}
        >
          {category?.title ?? topic.meta.category}
        </Link>
        <div className="flex items-center gap-1.5">
          {revisionInfo.revisionCount > 0 && (
            <span
              className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent shadow-xs"
              title={`Revised ${revisionInfo.revisionCount} ${revisionInfo.revisionCount === 1 ? 'time' : 'times'}`}
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>{revisionInfo.revisionCount} {revisionInfo.revisionCount === 1 ? 'rev' : 'revs'}</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => onToggleBookmark(topic.meta.slug)}
            aria-label={bookmarked ? `Remove bookmark from ${topic.meta.title}` : `Bookmark ${topic.meta.title}`}
            aria-pressed={bookmarked}
            className={`rounded-lg p-1.5 transition-colors ${bookmarked ? 'text-accent' : 'text-muted hover:text-ink'}`}
          >
            {bookmarked ? <BookmarkCheck className="h-[18px] w-[18px]" /> : <Bookmark className="h-[18px] w-[18px]" />}
          </button>
        </div>
      </div>

      <Link to={`/notes/${topic.meta.slug}`} className="block">
        <h3 className="text-balance text-lg font-semibold leading-snug text-ink transition-colors group-hover:text-accent">
          {topic.meta.title}
        </h3>
        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">{topic.meta.description}</p>
      </Link>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {topic.meta.tags.slice(0, 3).map((tag) => (
          <span key={tag} className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted">
            {tag}
          </span>
        ))}
      </div>

      <div className="mt-4 flex items-center gap-4 border-t border-line pt-3 text-xs text-muted">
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

export function TopicRow({ topic, bookmarked, onToggleBookmark }: Omit<TopicCardProps, 'index'>) {
  const category = getCategory(topic.meta.category);
  const { getTopicRevisions } = useRevision();
  const revisionInfo = getTopicRevisions(topic.meta.slug);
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
      <span
        className="hidden shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold sm:inline-flex"
        style={{ backgroundColor: `${category?.accent ?? '#8067F5'}1f`, color: category?.accent }}
      >
        {category?.title}
      </span>
      {revisionInfo.revisionCount > 0 && (
        <span
          className="hidden shrink-0 items-center gap-1 rounded-md bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent md:inline-flex"
          title={`Revised ${revisionInfo.revisionCount} times`}
        >
          <RotateCcw className="h-3 w-3" />
          {revisionInfo.revisionCount} {revisionInfo.revisionCount === 1 ? 'rev' : 'revs'}
        </span>
      )}
      <span className="hidden w-20 shrink-0 text-right text-xs text-muted md:inline">{topic.meta.readingTime} min</span>
      <button
        type="button"
        onClick={() => onToggleBookmark(topic.meta.slug)}
        aria-label={bookmarked ? `Remove bookmark from ${topic.meta.title}` : `Bookmark ${topic.meta.title}`}
        aria-pressed={bookmarked}
        className={`shrink-0 rounded-lg p-1.5 transition-colors ${bookmarked ? 'text-accent' : 'text-muted hover:text-ink'}`}
      >
        {bookmarked ? <BookmarkCheck className="h-[18px] w-[18px]" /> : <Bookmark className="h-[18px] w-[18px]" />}
      </button>
    </article>
  );
}
