import type { ChartSeries, ChartValueFormat } from './chartUtils';
import { formatTooltipNumber } from './chartUtils';

interface RechartsPayloadEntry {
  dataKey?: string | number;
  name?: string;
  value?: unknown;
  color?: string;
  payload?: Record<string, unknown>;
}

export interface ChartTooltipProps {
  active?: boolean;
  payload?: RechartsPayloadEntry[];
  label?: string | number;
  xLabel?: string;
  orderedVisibleSeries: ReadonlyArray<{ series: ChartSeries; color: string }>;
  valueFormat?: ChartValueFormat;
}

export function ChartTooltip({
  active,
  payload,
  label,
  xLabel,
  orderedVisibleSeries,
  valueFormat,
}: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const valueByKey = new Map<string, unknown>();
  for (const entry of payload) {
    if (entry.dataKey !== undefined) {
      valueByKey.set(String(entry.dataKey), entry.value);
    }
  }

  const rows = orderedVisibleSeries.filter(({ series }) => valueByKey.has(series.key));
  if (rows.length === 0) {
    return null;
  }

  const useTwoColumns = rows.length > 5;
  const headerPrefix = xLabel ? xLabel.replace(/\s*\([^)]*\)\s*$/, '') : 'Value';

  return (
    <div
      className="pointer-events-none max-w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-line bg-surface/95 px-3 py-2.5 text-xs text-ink shadow-lift backdrop-blur-sm"
    >
      {label !== undefined && label !== null && label !== '' && (
        <div className="mb-2 border-b border-line/80 pb-1.5 font-medium text-ink">
          <span className="text-muted">{headerPrefix}: </span>
          <span className="font-mono tabular-nums">{String(label)}</span>
        </div>
      )}

      <div
        className={`grid gap-x-4 gap-y-1 ${
          useTwoColumns ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {rows.map(({ series, color }) => {
          const rawValue = valueByKey.get(series.key);
          return (
            <div key={series.key} className="flex items-center justify-between gap-2.5">
              <span className="flex min-w-0 items-center gap-1.5 text-muted">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: color }}
                />
                <span className="truncate">{series.label ?? series.key}</span>
              </span>
              <span className="shrink-0 font-mono font-medium tabular-nums text-ink">
                {formatTooltipNumber(rawValue, valueFormat)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
