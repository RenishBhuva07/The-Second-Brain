import { Brain, CalendarDays, CheckCircle2, Clock } from 'lucide-react';
import { formatDate } from '@/lib/format';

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
  onOpenRevisionHistory,
}: NoteMetadataProps) {
  const revisionLabel = `${revisionCount} ${revisionCount === 1 ? 'revision' : 'revisions'}`;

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
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Learned</span>
          </span>
        </>
      )}

      {revisionCount > 0 && (
        <>
          <span aria-hidden="true" className="text-line select-none">
            |
          </span>
          <button
            type="button"
            onClick={onOpenRevisionHistory}
            title={`View ${revisionLabel}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-accent/20 bg-accent/10 px-2.5 py-0.5 text-xs font-medium text-accent transition-colors hover:bg-accent/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            <Brain className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{revisionLabel}</span>
          </button>
        </>
      )}
    </div>
  );
}
