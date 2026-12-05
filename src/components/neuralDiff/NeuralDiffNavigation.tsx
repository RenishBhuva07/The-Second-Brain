import { ArrowDown, ArrowUp } from 'lucide-react';

export interface NeuralDiffNavigationProps {
  totalChanges: number;
  activeIndex: number;
  onPrevious: () => void;
  onNext: () => void;
  compact?: boolean;
  className?: string;
}

export function NeuralDiffNavigation({
  totalChanges,
  activeIndex,
  onPrevious,
  onNext,
  compact = false,
  className = '',
}: NeuralDiffNavigationProps) {
  if (totalChanges <= 0) {
    return null;
  }

  const displayIndex = Math.min(activeIndex + 1, totalChanges);

  return (
    <div
      data-testid="neural-diff-navigation"
      className={`inline-flex items-center gap-1 rounded-lg border border-line bg-surface p-0.5 text-[11px] ${className}`}
      role="group"
      aria-label="Change navigation"
    >
      <button
        type="button"
        onClick={onPrevious}
        aria-label="Previous change"
        title="Previous change"
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-muted transition hover:bg-surface-2 hover:text-ink"
      >
        <ArrowUp className="h-3 w-3" aria-hidden="true" />
        {!compact && <span className="hidden sm:inline">Previous</span>}
      </button>

      <span
        data-testid="neural-diff-nav-position"
        aria-live="polite"
        className="px-1.5 font-mono text-[11px] font-medium tabular-nums text-ink"
      >
        {displayIndex} of {totalChanges}
        {!compact && <span className="hidden md:inline text-muted font-sans"> changes</span>}
      </span>

      <button
        type="button"
        onClick={onNext}
        aria-label="Next change"
        title="Next change"
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-muted transition hover:bg-surface-2 hover:text-ink"
      >
        {!compact && <span className="hidden sm:inline">Next</span>}
        <ArrowDown className="h-3 w-3" aria-hidden="true" />
      </button>
    </div>
  );
}
