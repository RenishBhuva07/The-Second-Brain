import { CalendarDays, Clock } from 'lucide-react';
import { formatDate } from '@/lib/format';
import { LearningStatusBadges } from '@/components/ui/LearningStatusBadge';

interface NoteMetadataProps {
  readingTime: number;
  updatedAt: string;
  revisionCount: number;
  isLearned?: boolean;
  onOpenRevisionHistory?: () => void;
}

export function NoteMetadata({
  readingTime,
  updatedAt,
  revisionCount,
  isLearned = false,
}: NoteMetadataProps) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm leading-5 text-muted">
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

      {isLearned && (
        <>
          <span aria-hidden="true" className="text-line select-none">
            |
          </span>
          <LearningStatusBadges
            isLearned={isLearned}
            revisionCount={revisionCount}
          />
        </>
      )}
    </div>
  );
}
