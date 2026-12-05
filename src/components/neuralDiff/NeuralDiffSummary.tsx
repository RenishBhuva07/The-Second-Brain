import type { DiffSummary } from '@/lib/neuralDiff/diffTypes';

export interface NeuralDiffSummaryProps {
  summary: DiffSummary;
  hasBaseline: boolean;
  compact?: boolean;
  className?: string;
}

export function NeuralDiffSummary({
  summary,
  hasBaseline,
  compact = false,
  className = '',
}: NeuralDiffSummaryProps) {
  if (!hasBaseline) {
    return (
      <span
        className={`inline-flex items-center text-[11px] font-medium text-muted ${className}`}
        aria-live="polite"
      >
        New draft
      </span>
    );
  }

  if (!summary.hasChanges) {
    return (
      <span
        className={`inline-flex items-center text-[11px] font-medium text-muted ${className}`}
        aria-live="polite"
        data-testid="neural-diff-summary"
      >
        No changes
      </span>
    );
  }

  const accessibleSummary = [
    `${summary.addedLines} ${summary.addedLines === 1 ? 'line' : 'lines'} added`,
    `${summary.modifiedLines} ${summary.modifiedLines === 1 ? 'line' : 'lines'} modified`,
    `${summary.deletedLines} ${summary.deletedLines === 1 ? 'line' : 'lines'} deleted`,
  ].join(', ');

  return (
    <div
      data-testid="neural-diff-summary"
      aria-live="polite"
      aria-label={`Diff summary: ${accessibleSummary}`}
      className={`inline-flex flex-wrap items-center gap-1.5 font-mono text-[11px] font-semibold tabular-nums ${className}`}
    >
      <span
        title="Added lines"
        className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5"
        style={{
          backgroundColor: 'rgb(var(--nd-added-bg))',
          color: 'rgb(var(--nd-added-text))',
        }}
      >
        +{summary.addedLines}
        {!compact && <span className="font-sans font-medium ml-0.5">added</span>}
      </span>
      <span
        title="Modified lines"
        className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5"
        style={{
          backgroundColor: 'rgb(var(--nd-modified-bg))',
          color: 'rgb(var(--nd-modified-text))',
        }}
      >
        ~{summary.modifiedLines}
        {!compact && <span className="font-sans font-medium ml-0.5">modified</span>}
      </span>
      <span
        title="Deleted lines"
        className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5"
        style={{
          backgroundColor: 'rgb(var(--nd-deleted-bg))',
          color: 'rgb(var(--nd-deleted-text))',
        }}
      >
        −{summary.deletedLines}
        {!compact && <span className="font-sans font-medium ml-0.5">deleted</span>}
      </span>
    </div>
  );
}
