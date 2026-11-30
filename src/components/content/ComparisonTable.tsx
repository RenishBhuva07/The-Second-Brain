import { Fragment, type ReactNode } from 'react';
import { Scale } from 'lucide-react';
import { renderInline } from '@/lib/inlineRenderer';

export interface ComparisonRow {
  label: ReactNode;
  values: (string | ReactNode)[];
}

export interface ComparisonTableProps {
  title?: string;
  columns: string[];
  rows: ComparisonRow[];
}

const COLUMN_TONES = ['bg-accent', 'bg-[#3BA7D9]', 'bg-success', 'bg-warning'];

export function ComparisonTable({ title, columns = [], rows = [] }: ComparisonTableProps) {
  const safeColumns = columns ?? [];
  const safeRows = rows ?? [];
  return (
    <figure className="my-8 overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
      <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
        <Scale className="h-4 w-4 text-accent" aria-hidden="true" />
        <span className="text-sm font-semibold text-ink">{title ?? 'Side-by-side comparison'}</span>
      </div>
      <div className="scrollbar-thin overflow-x-auto">
        <div
          className="grid min-w-[30rem] text-sm"
          style={{ gridTemplateColumns: `minmax(8rem, 0.8fr) repeat(${safeColumns.length}, minmax(10rem, 1fr))` }}
        >
          <div className="bg-surface-2 px-5 py-3" />
          {safeColumns.map((column, index) => (
            <div key={column} className="flex items-center gap-2 bg-surface-2 px-5 py-3 font-semibold text-ink">
              <span className={`h-2.5 w-2.5 rounded-full ${COLUMN_TONES[index % COLUMN_TONES.length]}`} aria-hidden="true" />
              {typeof column === 'string' ? renderInline(column) : column}
            </div>
          ))}
          {safeRows.map((row, rIdx) => (
            <Fragment key={typeof row.label === 'string' ? row.label : rIdx}>
              <div className="border-t border-line px-5 py-3.5 font-medium text-muted">
                {typeof row.label === 'string' ? renderInline(row.label) : row.label}
              </div>
              {safeColumns.map((column, index) => {
                const cell = row.values?.[index];
                return (
                  <div key={column} className="border-t border-line px-5 py-3.5 leading-relaxed text-ink/90">
                    {cell != null ? (typeof cell === 'string' ? renderInline(cell) : cell) : '-'}
                  </div>
                );
              })}
            </Fragment>
          ))}
        </div>
      </div>
    </figure>
  );
}
