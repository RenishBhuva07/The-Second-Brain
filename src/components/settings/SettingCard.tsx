import type { ReactNode } from 'react';

export interface SettingCardProps {
  title: string;
  description: string;
  badge?: ReactNode;
  headerAction?: ReactNode;
  layout?: 'inline' | 'stacked';
  children?: ReactNode;
}

/**
 * Shared card container for Settings sections, supporting inline (2-column)
 * and stacked (full-width body) layouts with consistent spacing.
 */
export function SettingCard({
  title,
  description,
  badge,
  headerAction,
  layout = 'inline',
  children,
}: SettingCardProps) {
  if (layout === 'stacked') {
    return (
      <section className="rounded-2xl border border-line bg-surface p-6 shadow-soft space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold text-ink">{title}</h2>
              {badge}
            </div>
            <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p>
          </div>
          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </div>
        {children != null && children !== false && <div>{children}</div>}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-6 shadow-soft sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0 flex-1 max-w-md">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold text-ink">{title}</h2>
          {badge}
        </div>
        <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </section>
  );
}
