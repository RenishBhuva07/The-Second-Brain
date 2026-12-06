import { Brain, CheckCircle2 } from 'lucide-react';

export type LearningStatusBadgeVariant = 'learned' | 'revision';

export interface LearningStatusBadgeProps {
  variant: LearningStatusBadgeVariant;
  count?: number;
  className?: string;
}

/**
 * Universal badge dimensions (no size variants):
 * - Height: 24px (h-6)
 * - Font size: 12px (text-[12px] leading-none)
 * - Font weight: 700 (font-bold)
 * - Icon size: 14px (h-3.5 w-3.5)
 * - Icon-to-text gap: 4px (gap-1)
 * - Horizontal padding: 10px (px-2.5)
 * - Border width: 1px (border)
 * - Border radius: Fully rounded (rounded-full)
 * - Flex shrinking: Disabled (shrink-0)
 * - Internal text wrapping: Disabled (whitespace-nowrap)
 */
export const UNIVERSAL_BADGE_CLASSES =
  'relative inline-flex h-6 shrink-0 items-center gap-1 rounded-full border bg-gradient-to-b px-2.5 text-[12px] font-bold leading-none select-none';

export const UNIVERSAL_BADGE_ICON_CLASSES = 'relative z-10 h-3.5 w-3.5 shrink-0';

export const LEARNING_STATUS_BADGE_PAIR_CLASSES =
  'inline-flex flex-wrap items-center gap-1.5';

const VARIANT_CONFIG: Record<
  LearningStatusBadgeVariant,
  {
    bgGradient: string;
    border: string;
    textColor: string;
    iconColor: string;
    boxShadow: string;
  }
> = {
  learned: {
    bgGradient:
      'from-emerald-400 via-emerald-500 to-teal-600 dark:from-emerald-500 dark:via-emerald-600 dark:to-teal-700',
    border: 'border-emerald-200/80 dark:border-emerald-400/70',
    textColor: 'text-white',
    iconColor: 'text-emerald-100',
    boxShadow:
      '0 3px 8px -1px rgba(16, 185, 129, 0.35), inset 0 1px 0.5px rgba(255, 255, 255, 0.75), inset 0 -1.5px 2px rgba(6, 78, 59, 0.45)',
  },
  revision: {
    bgGradient:
      'from-violet-500 via-purple-600 to-indigo-700 dark:from-violet-600 dark:via-purple-700 dark:to-indigo-800',
    border: 'border-purple-300/80 dark:border-purple-400/60',
    textColor: 'text-white',
    iconColor: 'text-purple-100',
    boxShadow:
      '0 3px 8px -1px rgba(124, 58, 237, 0.4), inset 0 1px 0.5px rgba(255, 255, 255, 0.75), inset 0 -1.5px 2px rgba(76, 29, 149, 0.45)',
  },
};

/**
 * Formats a knowledge revision count using full singular/plural labels.
 */
export function formatRevisionLabel(count: number): string {
  return `${count} ${count === 1 ? 'Revision' : 'Revisions'}`;
}

/**
 * Authoritative 3D Learning & Revision Status Badge for "The Second Brain".
 * Enforces one universal 24px size configuration across the entire application.
 */
export function LearningStatusBadge({
  variant,
  count = 0,
  className = '',
}: LearningStatusBadgeProps) {
  if (variant === 'revision' && count <= 0) {
    return null;
  }

  const variantStyles = VARIANT_CONFIG[variant];
  const label = variant === 'learned' ? 'Learned' : formatRevisionLabel(count);
  const tooltip =
    variant === 'learned'
      ? 'Learned'
      : `${formatRevisionLabel(count)} completed`;

  const Icon = variant === 'learned' ? CheckCircle2 : Brain;

  return (
    <span
      title={tooltip}
      aria-label={tooltip}
      className={`${UNIVERSAL_BADGE_CLASSES} ${variantStyles.bgGradient} ${variantStyles.border} ${variantStyles.textColor} ${className}`}
      style={{ boxShadow: variantStyles.boxShadow }}
    >
      {/* Specular glass reflection bar across the upper half */}
      <span
        className="pointer-events-none absolute inset-x-1.5 top-0.5 h-[38%] rounded-t-full bg-gradient-to-b from-white/45 to-transparent"
        aria-hidden="true"
      />

      <Icon
        className={`${UNIVERSAL_BADGE_ICON_CLASSES} ${variantStyles.iconColor} drop-shadow-[0_1px_1px_rgba(0,0,0,0.2)]`}
        aria-hidden="true"
      />

      <span className="relative z-10 whitespace-nowrap tracking-tight drop-shadow-[0_1px_1px_rgba(0,0,0,0.3)]">
        {label}
      </span>
    </span>
  );
}

export interface LearningStatusBadgesProps {
  isLearned: boolean;
  revisionCount: number;
  className?: string;
}

/**
 * Renders the canonical Learned -> Revision badge pair according to visibility rules:
 * - Not learned: hidden
 * - Learned, 0 revisions: Learned only
 * - Learned, N revisions: Learned followed by N Revision(s)
 */
export function LearningStatusBadges({
  isLearned,
  revisionCount,
  className = '',
}: LearningStatusBadgesProps) {
  if (!isLearned) {
    return null;
  }

  return (
    <span className={`${LEARNING_STATUS_BADGE_PAIR_CLASSES} ${className}`}>
      <LearningStatusBadge variant="learned" />
      {revisionCount > 0 && (
        <LearningStatusBadge variant="revision" count={revisionCount} />
      )}
    </span>
  );
}
