import { GitCompareArrows } from 'lucide-react';
import type { DiffSummary } from '@/lib/neuralDiff/diffTypes';
import { NeuralDiffSummary } from './NeuralDiffSummary';
import { NeuralDiffNavigation } from './NeuralDiffNavigation';

export interface NeuralDiffToolbarProps {
  hasBaseline: boolean;
  summary: DiffSummary;
  highlightEnabled: boolean;
  onToggleHighlight: () => void;
  activeChangeIndex: number;
  onPreviousChange: () => void;
  onNextChange: () => void;
  onOpenChangesView?: () => void;
  compact?: boolean;
  darkSurface?: boolean;
  className?: string;
}

export function NeuralDiffToolbar({
  hasBaseline,
  summary,
  highlightEnabled,
  onToggleHighlight,
  activeChangeIndex,
  onPreviousChange,
  onNextChange,
  onOpenChangesView,
  compact = false,
  darkSurface = false,
  className = '',
}: NeuralDiffToolbarProps) {
  // Don't clutter toolbar for brand-new notes without a saved baseline
  if (!hasBaseline) {
    return null;
  }

  return (
    <div
      data-testid="neural-diff-toolbar"
      className={`flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs ${
        darkSurface
          ? 'border-white/[0.08] bg-[#242424] text-[#E5E5E5]'
          : 'border-line bg-canvas/60 text-ink'
      } ${className}`}
    >
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <span
          title="Neural Diff — Every change, clearly understood."
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-tight text-ink"
        >
          <GitCompareArrows className="h-3.5 w-3.5 text-accent shrink-0" aria-hidden="true" />
          <span>Neural Diff</span>
        </span>

        {/* Highlight Changes Toggle */}
        <button
          type="button"
          role="switch"
          aria-checked={highlightEnabled}
          aria-label="Highlight Changes"
          data-testid="neural-diff-highlight-toggle"
          onClick={onToggleHighlight}
          title={
            highlightEnabled
              ? 'Disable live diff highlighting (detection continues)'
              : 'Enable live diff highlighting'
          }
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
            highlightEnabled
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : darkSurface
                ? 'border-white/15 bg-white/5 text-[#A3A3A3] hover:text-white'
                : 'border-line bg-surface text-muted hover:text-ink'
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block h-2 w-2 rounded-full transition-colors ${
              highlightEnabled ? 'bg-emerald-500' : 'bg-muted/40'
            }`}
          />
          <span>Highlight Changes</span>
        </button>

        {summary.hasChanges && (
          <NeuralDiffSummary
            summary={summary}
            hasBaseline={hasBaseline}
            compact={compact}
          />
        )}
      </div>

      {summary.hasChanges && (
        <div className="flex items-center gap-1.5">
          <NeuralDiffNavigation
            totalChanges={summary.totalChangeGroups}
            activeIndex={activeChangeIndex}
            onPrevious={onPreviousChange}
            onNext={onNextChange}
            compact={compact}
          />
          {onOpenChangesView && (
            <button
              type="button"
              onClick={onOpenChangesView}
              className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                darkSurface
                  ? 'border-white/10 bg-[#2C2C2C] text-[#E5E5E5] hover:border-white/25'
                  : 'border-line bg-surface text-muted hover:text-ink'
              }`}
              title="Open dedicated Changes comparison view"
            >
              View Diff
            </button>
          )}
        </div>
      )}
    </div>
  );
}
