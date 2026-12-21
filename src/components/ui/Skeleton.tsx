import type { HTMLAttributes } from 'react';

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  /**
   * Optional additional Tailwind utility classes for dimensions, border-radius, or spacing.
   */
  className?: string;
}

/**
 * Lightweight, theme-aware skeleton placeholder primitive.
 * Uses CSS opacity pulsing via Tailwind's `animate-pulse` and disables motion
 * automatically when `prefers-reduced-motion: reduce` is active.
 */
export function Skeleton({ className = '', ...rest }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse motion-reduce:animate-none rounded-lg bg-surface-2/80 ${className}`.trim()}
      {...rest}
    />
  );
}
