import type { ReactNode } from 'react';

/**
 * Shared Dashboard Card Layout System tokens & primitives.
 * Aligns Continue Reading, Most Revised Topics, and Recently Added Notes
 * on a consistent 16px/20px spacing rhythm while preserving each section's identity.
 */
export const DASHBOARD_CARD_SURFACE_CLASSES =
  'group relative flex h-full flex-col overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-soft transition-all duration-300 hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-lift sm:p-5';

export const DASHBOARD_GRID_CLASSES = 'grid gap-4 sm:gap-5 sm:grid-cols-2';

export const DASHBOARD_CARD_FOOTER_CLASSES =
  'relative z-10 mt-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-t border-line/70 pt-4 text-xs text-muted';

interface DashboardCardFooterProps {
  children: ReactNode;
  className?: string;
}

export function DashboardCardFooter({
  children,
  className = '',
}: DashboardCardFooterProps) {
  return (
    <div className={`mt-4 ${DASHBOARD_CARD_FOOTER_CLASSES} ${className}`}>
      {children}
    </div>
  );
}
