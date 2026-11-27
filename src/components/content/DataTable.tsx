import type { ReactNode } from 'react';

export type ColumnAlign = 'left' | 'center' | 'right';

export interface DataTableProps {
  headers: string[];
  rows: ReactNode[][];
  align?: ColumnAlign[];
  highlightRows?: number[];
  caption?: string;
}

const ALIGN_CLASS: Record<ColumnAlign, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
};

export function DataTable({ headers, rows, align = [], highlightRows = [], caption }: DataTableProps) {
  const highlighted = new Set(highlightRows);
  return (
    <figure className="my-8">
      <div className="scrollbar-thin overflow-x-auto rounded-2xl border border-line bg-surface shadow-soft">
        <table className="w-full min-w-[32rem] border-collapse text-sm">
          <thead>
            <tr className="bg-surface-2">
              {headers.map((header, index) => (
                <th
                  key={`${header}-${index}`}
                  scope="col"
                  className={`whitespace-nowrap px-4 py-3 text-xs font-semibold uppercase tracking-wider text-muted ${ALIGN_CLASS[align[index] ?? 'left']}`}
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr
                key={rowIndex}
                className={`border-t border-line transition-colors hover:bg-accent/[0.04] ${highlighted.has(rowIndex) ? 'bg-accent/[0.08] font-medium' : ''}`}
              >
                {row.map((cell, cellIndex) => (
                  <td
                    key={cellIndex}
                    className={`px-4 py-3 align-top text-ink/90 ${ALIGN_CLASS[align[cellIndex] ?? 'left']}`}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {caption && <figcaption className="mt-3 text-center text-sm text-muted">{caption}</figcaption>}
    </figure>
  );
}
