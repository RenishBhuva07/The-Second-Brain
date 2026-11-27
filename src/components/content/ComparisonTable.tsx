import { Fragment } from 'react';
import { Scale } from 'lucide-react';

export interface ComparisonRow {
  label: string;
  values: string[];
}

export interface ComparisonTableProps {
  title?: string;
  columns: string[];
  rows: ComparisonRow[];
}

const COLUMN_TONES = ['bg-accent', 'bg-[#3BA7D9]', 'bg-success', 'bg-warning'];

export function ComparisonTable({ title, columns, rows }: ComparisonTableProps) {
  return (
    <figure className="my-8 overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
      <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
        <Scale className="h-4 w-4 text-accent" aria-hidden="true" />
        <span className="text-sm font-semibold text-ink">{title ?? 'Side-by-side comparison'}</span>
      </div>
      <div className="scrollbar-thin overflow-x-auto">
        <div
          className="grid min-w-[30rem] text-sm"
          style={{ gridTemplateColumns: `minmax(8rem, 0.8fr) repeat(${columns.length}, minmax(10rem, 1fr))` }}
        >
          <div className="bg-surface-2 px-5 py-3" />
          {columns.map((column, index) => (
            <div key={column} className="flex items-center gap-2 bg-surface-2 px-5 py-3 font-semibold text-ink">
              <span className={`h-2.5 w-2.5 rounded-full ${COLUMN_TONES[index % COLUMN_TONES.length]}`} aria-hidden="true" />
              {column}
            </div>
          ))}
          {rows.map((row) => (
            <Fragment key={row.label}>
              <div className="border-t border-line px-5 py-3.5 font-medium text-muted">{row.label}</div>
              {columns.map((column, index) => (
                <div key={column} className="border-t border-line px-5 py-3.5 leading-relaxed text-ink/90">
                  {row.values[index] ?? '-'}
                </div>
              ))}
            </Fragment>
          ))}
        </div>
      </div>
    </figure>
  );
}
