import { BookmarkActionButton, FavoriteActionButton, NeuralActionButton } from '@/components/ui/NeuralActionButton';
import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Brain,
  Check,
  CheckCircle2,
  Clock,
  Sparkles,
} from 'lucide-react';
import { getCategory } from '@/data/categories';
import { formatRelativeTime } from '@/lib/format';
import { isReadingCompleted } from '@/lib/readingProgress';
import { useRevision } from '@/context/RevisionContext';
import { useFavorites } from '@/context/FavoritesContext';
import { useNeuralCelebration } from '@/hooks/useNeuralCelebration';
import {
  CELEBRATION_EASING,
  CELEBRATION_REVEAL_TIMINGS,
} from '@/lib/celebrations/celebrationConfig';
import type { Topic } from '@/types/content';

interface ResumeHeroCardProps {
  topic: Topic | null;
  progress: number;
  viewedAt?: number;
  bookmarked: boolean;
  onToggleBookmark: (slug: string) => void;
  favorited?: boolean;
  onToggleFavorite?: (slug: string) => void;
  onMarkRevised: (slug: string) => Promise<unknown>;
}

export function ResumeHeroCard({
  topic,
  progress,
  viewedAt,
  bookmarked,
  onToggleBookmark,
  favorited,
  onToggleFavorite,
  onMarkRevised,
}: ResumeHeroCardProps) {
  const [revising, setRevising] = useState(false);
  const [learningPending, setLearningPending] = useState(false);
  const [revisedSuccess, setRevisedSuccess] = useState(false);
  const [revealAnimated, setRevealAnimated] = useState(false);
  const shouldReduceMotion = useReducedMotion();
  const { isNoteLearned, isLearningHydrated, markAsLearned } = useRevision();
  const {
    beginLearningPresentation,
    cancelLearningPresentation,
    triggerNeuralIgnition,
    isCelebratingNote,
  } = useNeuralCelebration();
  const topicIdentity = topic ? (topic.id || topic.meta.slug) : '';
  const isCelebrating = topic
    ? isCelebratingNote(topicIdentity) || isCelebratingNote(topic.meta.slug)
    : false;

  useEffect(() => {
    setRevealAnimated(false);
  }, [topic?.meta.slug]);

  useEffect(() => {
    if (isCelebrating) {
      setRevealAnimated(true);
    }
  }, [isCelebrating]);
  const favoritesContext = useFavorites();
  const isFav = topic ? (favorited ?? favoritesContext.isFavorited(topic.meta.slug)) : false;
  const handleToggleFavorite = onToggleFavorite ?? favoritesContext.toggleFavorite;

  if (!topic) {
    return (
      <div className="relative overflow-hidden rounded-3xl border border-accent/25 bg-gradient-to-br from-accent/10 via-surface to-surface p-7 shadow-soft sm:p-9">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-accent">
          <Sparkles className="h-4 w-4" />
          <span>Welcome to The Second Brain</span>
        </div>
        <h2 className="mt-3 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Build your personal developer second brain.
        </h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
          Explore foundational mental models across JavaScript, React, System Design, and Algorithms with
          spaced repetition revision tracking.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            to="/notes"
            className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-canvas shadow-soft transition hover:opacity-90 active:scale-95"
          >
            <BookOpen className="h-4 w-4" />
            Explore all notes
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            to="/categories"
            className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink transition hover:border-accent/40"
          >
            Browse categories
          </Link>
        </div>
      </div>
    );
  }

  const isLearned = isNoteLearned(topic.id || topic.meta.slug);

  const category = getCategory(topic.meta.category);
  const completed = isReadingCompleted(progress);
  const percent = Math.round(progress * 100);
  const estimatedMinLeft = Math.max(1, Math.round(topic.meta.readingTime * (1 - progress)));

  const handleMarkLearned = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (revising || learningPending || isLearned) return;
    const noteKey = topic.id || topic.meta.slug;
    const guardId = beginLearningPresentation([noteKey, topic.meta.slug]);
    setLearningPending(true);
    try {
      const result = await markAsLearned({
        noteId: noteKey,
        slug: topic.meta.slug,
        noteTitle: topic.meta.title,
        contentVersion: topic.meta.version ?? null,
      });
      if (result.transitioned) {
        triggerNeuralIgnition({
          operationId: result.operationId,
          noteId: noteKey,
          slug: topic.meta.slug,
          noteTitle: topic.meta.title,
          guardId,
        });
      } else {
        cancelLearningPresentation(guardId);
      }
    } catch (err) {
      cancelLearningPresentation(guardId);
      throw err;
    } finally {
      setLearningPending(false);
    }
  };

  const handleQuickRevise = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (revising) return;
    setRevising(true);
    try {
      await onMarkRevised(topic.meta.slug);
      setRevisedSuccess(true);
      setTimeout(() => setRevisedSuccess(false), 3000);
    } finally {
      setRevising(false);
    }
  };

  return (
    <div className="relative overflow-hidden rounded-3xl border border-line bg-surface p-6 shadow-soft transition-all duration-300 hover:border-accent/40 sm:p-8">
      {/* Background subtle tint bar */}
      <div
        className="absolute top-0 left-0 right-0 h-1.5 opacity-80"
        style={{ backgroundColor: category?.accent ?? '#8067F5' }}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className="rounded-full px-3 py-1 text-xs font-semibold transition-opacity"
            style={{
              backgroundColor: `${category?.accent ?? '#8067F5'}1f`,
              color: category?.accent ?? '#8067F5',
            }}
          >
            {category?.title ?? topic.meta.category}
          </span>
          {viewedAt && (
            <span className="text-xs text-muted">
              Last read {formatRelativeTime(viewedAt)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <FavoriteActionButton
            favorited={isFav}
            presentation="compact"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              handleToggleFavorite(topic.meta.slug);
            }}
            aria-label={isFav ? 'Remove from favorites' : 'Add to favorites'}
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
            aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark topic'}
            title={bookmarked ? 'Remove bookmark' : 'Bookmark this note'}
          />
        </div>
      </div>

      <div className="mt-4">
        <Link to={`/notes/${topic.meta.slug}`} className="group block">
          <h2 className="text-xl font-bold tracking-tight text-ink transition-colors group-hover:text-accent sm:text-2xl">
            {topic.meta.title}
          </h2>
          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">
            {topic.meta.description}
          </p>
        </Link>
      </div>

      {/* Reading Progress Indicator */}
      <div className="mt-6">
        <div className="flex items-center justify-between text-xs font-medium text-muted mb-2">
          <span className="flex items-center gap-1.5 text-ink font-semibold">
            <span>{percent}% completed</span>
          </span>
          <span className="flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-muted" />
            {completed ? 'Finished reading' : `~${estimatedMinLeft} min remaining`}
          </span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full rounded-full transition-all duration-500 ease-out"
            style={{
              width: `${percent}%`,
              backgroundColor: category?.accent ?? 'var(--color-accent)',
            }}
          />
        </div>
      </div>

      {/* Action Buttons */}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link
          to={`/notes/${topic.meta.slug}`}
          className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-canvas shadow-soft transition hover:opacity-90 active:scale-95"
        >
          <span>{completed ? 'Read again' : 'Resume reading'}</span>
          <ArrowRight className="h-4 w-4" />
        </Link>

        {isLearningHydrated && (!isLearned || learningPending) ? (
          <NeuralActionButton
            variant="learn"
            presentation="full"
            loading={learningPending}
            onClick={handleMarkLearned}
            icon={<CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />}
          >
            Mark as Learned
          </NeuralActionButton>
        ) : isLearningHydrated && !isCelebrating ? (
          <motion.div
            key="resume-revise-control"
            initial={
              !revealAnimated
                ? false
                : shouldReduceMotion
                  ? { opacity: 0 }
                  : { opacity: 0, y: CELEBRATION_REVEAL_TIMINGS.controlOffsetYPx }
            }
            animate={{ opacity: 1, y: 0 }}
            transition={
              !revealAnimated
                ? { duration: 0 }
                : shouldReduceMotion
                  ? { duration: CELEBRATION_REVEAL_TIMINGS.reducedMotionRevealDurationSec }
                  : {
                      duration: CELEBRATION_REVEAL_TIMINGS.controlRevealDurationSec,
                      ease: CELEBRATION_EASING.organicOut,
                    }
            }
          >
            <NeuralActionButton
              variant="revise"
              presentation="full"
              loading={revising}
              onClick={handleQuickRevise}
              icon={
                revisedSuccess ? (
                  <Check className="h-4 w-4 shrink-0 text-emerald-200" aria-hidden="true" />
                ) : (
                  <Brain className="h-4 w-4 shrink-0" aria-hidden="true" />
                )
              }
            >
              {revisedSuccess ? 'Revision Recorded!' : 'Mark as Revised'}
            </NeuralActionButton>
          </motion.div>
        ) : null}
      </div>
    </div>
  );
}
