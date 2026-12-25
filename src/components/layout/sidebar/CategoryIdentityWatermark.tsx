import { memo } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  DEFAULT_CATEGORY_ACCENT,
  DEFAULT_CATEGORY_ICON_KEY,
  normalizeCategoryAccent,
  resolveCategoryIcon,
} from '@/lib/categoryIcons';

export interface CategoryIdentityWatermarkProps {
  icon?: LucideIcon;
  accent?: string;
  isExpanded: boolean;
}

/**
 * Dynamic, per-category decorative watermark rendered exclusively inside an
 * expanded category container. Uses the category's configured icon and
 * semantic accent colour with safe fallbacks for missing/custom metadata.
 */
export const CategoryIdentityWatermark = memo(function CategoryIdentityWatermark({
  icon,
  accent,
  isExpanded,
}: CategoryIdentityWatermarkProps) {
  if (!isExpanded) return null;

  const Icon = icon ?? resolveCategoryIcon(DEFAULT_CATEGORY_ICON_KEY);
  const resolvedAccent = accent
    ? normalizeCategoryAccent(accent)
    : DEFAULT_CATEGORY_ACCENT;

  return (
    <div
      data-testid="category-identity-watermark"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden rounded-[14px] select-none transition-opacity duration-200 ease-out motion-reduce:transition-none"
      style={{ color: resolvedAccent }}
    >
      {/* Subtle supporting orbital arc anchored toward bottom-right */}
      <svg
        viewBox="0 0 160 160"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className="pointer-events-none absolute -bottom-7 -right-7 h-[150px] w-[150px] opacity-[0.14] dark:opacity-[0.16]"
      >
        <circle
          cx="98"
          cy="98"
          r="56"
          stroke="currentColor"
          strokeWidth="0.9"
          strokeDasharray="3 5"
        />
        <circle
          cx="98"
          cy="98"
          r="38"
          stroke="currentColor"
          strokeWidth="0.75"
          strokeOpacity="0.6"
        />
        <circle cx="48" cy="72" r="2" fill="currentColor" fillOpacity="0.75" />
        <circle cx="116" cy="44" r="1.8" fill="currentColor" fillOpacity="0.7" />
      </svg>

      {/* Primary oversized category icon watermark */}
      <Icon
        className="absolute -bottom-3 -right-3 h-[118px] w-[118px] opacity-[0.085] dark:opacity-[0.105]"
        strokeWidth={1.35}
        aria-hidden="true"
      />
    </div>
  );
});
