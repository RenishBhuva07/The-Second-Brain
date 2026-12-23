import type { ChartSeries } from './chartUtils';

export interface ChartLegendItem {
  series: ChartSeries;
  color: string;
  dashArray?: string;
  visible: boolean;
}

export interface ChartLegendProps {
  items: ChartLegendItem[];
  visibleCount: number;
  highlightedKey: string | null;
  onToggle: (key: string) => void;
  onHighlight: (key: string | null) => void;
  onShowAll?: () => void;
}

export function ChartLegend({
  items,
  visibleCount,
  highlightedKey,
  onToggle,
  onHighlight,
  onShowAll,
}: ChartLegendProps) {
  const hasHidden = visibleCount < items.length;

  return (
    <div className="mt-4 border-t border-line/70 pt-3.5">
      <div
        role="group"
        aria-label="Chart series legend"
        className="flex flex-wrap items-center gap-1.5 sm:gap-2"
      >
        {items.map((item) => {
          const { series, color, dashArray, visible } = item;
          const label = series.label ?? series.key;
          const isLastVisible = visible && visibleCount <= 1;
          const isHighlighted = highlightedKey === series.key;

          return (
            <button
              key={series.key}
              type="button"
              aria-pressed={visible}
              aria-label={
                isLastVisible
                  ? `${label} (last visible series, cannot hide)`
                  : `${visible ? 'Hide' : 'Show'} ${label}`
              }
              title={
                isLastVisible
                  ? 'At least one series must remain visible'
                  : `${visible ? 'Hide' : 'Show'} ${label}`
              }
              onClick={() => onToggle(series.key)}
              onMouseEnter={() => {
                if (visible) onHighlight(series.key);
              }}
              onMouseLeave={() => onHighlight(null)}
              onFocus={() => {
                if (visible) onHighlight(series.key);
              }}
              onBlur={() => onHighlight(null)}
              className={`inline-flex min-h-[32px] items-center gap-2 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface ${
                visible
                  ? isHighlighted
                    ? 'border-accent/50 bg-surface-2 text-ink'
                    : 'border-line bg-surface-2/60 text-ink hover:border-line hover:bg-surface-2'
                  : 'border-dashed border-line/80 bg-transparent text-muted/65 hover:text-muted'
              }`}
            >
              <span
                aria-hidden="true"
                className="inline-flex items-center"
                style={{ opacity: visible ? 1 : 0.35 }}
              >
                {dashArray ? (
                  <svg width="14" height="6" viewBox="0 0 14 6" className="shrink-0">
                    <line
                      x1="0"
                      y1="3"
                      x2="14"
                      y2="3"
                      stroke={color}
                      strokeWidth="2.5"
                      strokeDasharray={dashArray}
                    />
                  </svg>
                ) : (
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                )}
              </span>
              <span className={visible ? '' : 'line-through'}>{label}</span>
            </button>
          );
        })}

        {hasHidden && onShowAll && (
          <button
            type="button"
            onClick={onShowAll}
            className="inline-flex min-h-[32px] items-center rounded-lg px-2.5 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface"
          >
            Show all
          </button>
        )}
      </div>
    </div>
  );
}
