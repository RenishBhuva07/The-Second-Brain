import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { CalendarDays, Clock } from 'lucide-react';
import { formatDate } from '@/lib/format';
import { LearningStatusBadges } from '@/components/ui/LearningStatusBadge';
import { useNeuralCelebration } from '@/hooks/useNeuralCelebration';
import {
  CELEBRATION_EASING,
  CELEBRATION_REVEAL_TIMINGS,
} from '@/lib/celebrations/celebrationConfig';

interface NoteMetadataProps {
  topicSlug?: string;
  readingTime: number;
  updatedAt: string;
  revisionCount: number;
  isLearned?: boolean;
  onOpenRevisionHistory?: () => void;
}

export function NoteMetadata({
  topicSlug = '',
  readingTime,
  updatedAt,
  revisionCount,
  isLearned = false,
}: NoteMetadataProps) {
  const { isCelebratingNote } = useNeuralCelebration();
  const isCelebrating = topicSlug ? isCelebratingNote(topicSlug) : false;
  const [revealAnimated, setRevealAnimated] = useState(false);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    setRevealAnimated(false);
  }, [topicSlug]);

  useEffect(() => {
    if (isCelebrating) {
      setRevealAnimated(true);
    }
  }, [isCelebrating]);

  const showLearnedBadge = isLearned && !isCelebrating;

  return (
    <div className="flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1.5 text-sm leading-5 text-muted">
      <span className="inline-flex items-center gap-1.5">
        <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{readingTime} min read</span>
      </span>

      <span aria-hidden="true" className="text-line select-none">
        |
      </span>

      <span className="inline-flex items-center gap-1.5">
        <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Updated {formatDate(updatedAt)}</span>
      </span>

      {showLearnedBadge && (
        <motion.span
          data-testid="note-metadata-learned-badge"
          className="inline-flex items-center gap-3"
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
          <span aria-hidden="true" className="text-line select-none">
            |
          </span>
          <LearningStatusBadges
            isLearned={isLearned}
            revisionCount={revisionCount}
          />
        </motion.span>
      )}
    </div>
  );
}
