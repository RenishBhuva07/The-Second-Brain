export interface NeuralDiffLegendProps {
  compact?: boolean;
  className?: string;
}

export function NeuralDiffLegend({ compact = false, className = '' }: NeuralDiffLegendProps) {
  return (
    <div
      className={`flex flex-wrap items-center gap-3 text-[11px] text-muted ${className}`}
      aria-label="Change type legend"
    >
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="inline-flex h-4 w-4 items-center justify-center rounded font-mono text-[10px] font-bold"
          style={{
            backgroundColor: 'rgb(var(--nd-added-bg))',
            color: 'rgb(var(--nd-added-text))',
            borderLeft: '2px solid rgb(var(--nd-added-gutter))',
          }}
        >
          +
        </span>
        <span>{compact ? 'Added' : 'Added line'}</span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="inline-flex h-4 w-4 items-center justify-center rounded font-mono text-[10px] font-bold"
          style={{
            backgroundColor: 'rgb(var(--nd-modified-bg))',
            color: 'rgb(var(--nd-modified-text))',
            borderLeft: '2px solid rgb(var(--nd-modified-gutter))',
          }}
        >
          ~
        </span>
        <span>{compact ? 'Modified' : 'Modified line'}</span>
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span
          aria-hidden="true"
          className="inline-flex h-4 w-4 items-center justify-center rounded font-mono text-[10px] font-bold"
          style={{
            backgroundColor: 'rgb(var(--nd-deleted-bg))',
            color: 'rgb(var(--nd-deleted-text))',
            borderLeft: '2px solid rgb(var(--nd-deleted-gutter))',
          }}
        >
          −
        </span>
        <span>{compact ? 'Deleted' : 'Deleted line'}</span>
      </span>
    </div>
  );
}
