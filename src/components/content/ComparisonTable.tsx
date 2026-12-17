import { Fragment, type ReactNode } from 'react';
import { Scale } from 'lucide-react';
import { renderInline } from '@/lib/inlineRenderer';

export interface ComparisonRow {
  label: ReactNode;
  values: (string | ReactNode)[];
}

export interface ComparisonTableProps {
  title?: string;
  labelHeader?: string;
  columns?: string[];
  headers?: string[];
  rows?: (ComparisonRow | (string | number | boolean | null)[])[];
}

const COLUMN_TONES = ['bg-accent', 'bg-[#3BA7D9]', 'bg-success', 'bg-warning'];

function isComparisonRow(row: unknown): row is ComparisonRow {
  return typeof row === 'object' && row !== null && !Array.isArray(row) && 'label' in row;
}

export function ComparisonTable({
  title,
  labelHeader,
  columns,
  headers,
  rows = [],
}: ComparisonTableProps) {
  const rawRows = rows ?? [];
  const hasArrayRows = rawRows.length > 0 && Array.isArray(rawRows[0]);
  const hasExplicitColumns = Array.isArray(columns);

  let resolvedLabelHeader = labelHeader;
  let safeColumns: string[];
  let safeRows: ComparisonRow[];

  if (!hasExplicitColumns && Array.isArray(headers) && headers.length > 0) {
    if (hasArrayRows || rawRows.length === 0) {
      resolvedLabelHeader = resolvedLabelHeader ?? headers[0];
      safeColumns = headers.slice(1);
      safeRows = rawRows.map((row) =>
        Array.isArray(row)
          ? {
              label: row[0] != null ? String(row[0]) : '',
              values: row.slice(1).map((cell) => (cell != null ? String(cell) : '')),
            }
          : isComparisonRow(row)
            ? row
            : { label: '', values: [] }
      );
    } else {
      const firstRow = rawRows[0];
      const firstValueCount = isComparisonRow(firstRow) && Array.isArray(firstRow.values) ? firstRow.values.length : 0;
      if (headers.length === firstValueCount + 1 && headers.length >= 2) {
        resolvedLabelHeader = resolvedLabelHeader ?? headers[0];
        safeColumns = headers.slice(1);
      } else {
        safeColumns = headers;
      }
      safeRows = rawRows.filter(isComparisonRow);
    }
  } else {
    safeColumns = columns ?? [];
    safeRows = rawRows.map((row) =>
      Array.isArray(row)
        ? {
            label: row[0] != null ? String(row[0]) : '',
            values: row.slice(1).map((cell) => (cell != null ? String(cell) : '')),
          }
        : isComparisonRow(row)
          ? row
          : { label: '', values: [] }
    );
  }

  const trimmedLabelHeader = typeof resolvedLabelHeader === 'string' ? resolvedLabelHeader.trim() : '';

  return (
    <figure className="my-8 overflow-hidden rounded-2xl border border-line bg-surface shadow-soft">
      <div className="flex items-center gap-2 border-b border-line px-5 py-3.5">
        <Scale className="h-4 w-4 text-accent" aria-hidden="true" />
        <span className="text-sm font-semibold text-ink">{title ?? 'Side-by-side comparison'}</span>
      </div>
      <div className="scrollbar-thin overflow-x-auto">
        <div
          className="grid min-w-[30rem] text-sm"
          style={{
            gridTemplateColumns:
              safeColumns.length > 0
                ? `minmax(8rem, 0.8fr) repeat(${safeColumns.length}, minmax(10rem, 1fr))`
                : 'minmax(8rem, 1fr)',
          }}
        >
          {trimmedLabelHeader.length > 0 ? (
            <div className="flex items-center bg-surface-2 px-5 py-3 font-semibold text-ink">
              {renderInline(resolvedLabelHeader!)}
            </div>
          ) : (
            <div className="bg-surface-2 px-5 py-3" />
          )}
          {safeColumns.map((column, index) => (
            <div key={`${column}-${index}`} className="flex items-center gap-2 bg-surface-2 px-5 py-3 font-semibold text-ink">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${COLUMN_TONES[index % COLUMN_TONES.length]}`} aria-hidden="true" />
              {typeof column === 'string' ? renderInline(column) : column}
            </div>
          ))}
          {safeRows.map((row, rIdx) => (
            <Fragment key={`${typeof row.label === 'string' ? row.label : 'row'}-${rIdx}`}>
              <div className="border-t border-line px-5 py-3.5 font-medium text-muted">
                {typeof row.label === 'string' ? renderInline(row.label) : row.label}
              </div>
              {safeColumns.map((column, index) => {
                const cell = row.values?.[index];
                return (
                  <div key={`${column}-${index}`} className="border-t border-line px-5 py-3.5 leading-relaxed text-ink/90">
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
