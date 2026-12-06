import { classifyReadingProgressState, clampReadingProgress } from '@/lib/readingProgress';

interface NoteReadingProgressProps {
  /** Persisted reading progress ratio in [0, 1]. */
  progress: number | undefined;
  /** Category accent color used for the progress bar fill. */
  accentColor: string;
  /** Whether persisted user data has finished hydrating. */
  isHydrated?: boolean;
  /** Optional additional class names for spacing/layout. */
  className?: string;
}

/**
 * Note-card reading-progress indicator matching the Browse Categories card style.
 * Retains the category accent color across all progress states, including 100%.
 */
export function NoteReadingProgress({
  progress,
  accentColor,
  isHydrated = true,
  className = '',
}: NoteReadingProgressProps) {
  const safeProgress = isHydrated ? clampReadingProgress(progress) : 0;
  const state = classifyReadingProgressState(safeProgress);

  const percentage =
    state === 'completed'
      ? 100
      : state === 'in_progress'
        ? Math.round(safeProgress * 100)
        : 0;

  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-muted">Reading progress</span>
        <span className="font-semibold tabular-nums text-ink">
          {!isHydrated ? '—' : `${percentage}%`}
        </span>
      </div>
      <div
        className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-label="Reading progress"
        aria-valuenow={!isHydrated ? 0 : percentage}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`h-full rounded-full transition-[width] duration-500 ease-out ${
            !isHydrated ? 'animate-pulse opacity-40' : ''
          }`}
          style={{
            width: `${!isHydrated ? 35 : percentage}%`,
            backgroundColor: accentColor,
          }}
        />
      </div>
    </div>
  );
}
