import type { CSSProperties, ReactNode } from 'react';
import { BookmarkCheck, Star, type LucideIcon } from 'lucide-react';

export const WATERMARK_TRANSITION_CLASS =
  'transition-[opacity,transform] duration-300 ease-out group-hover:-translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 motion-reduce:group-hover:scale-100';

export interface CardWatermarkProps {
  /** Positioning classes inside a `group relative overflow-hidden` card container. */
  positionClassName?: string;
  /** Optional inline CSS color (for dynamic hex accents such as category colors). */
  color?: string;
  /** Optional theme/Tailwind color classes (e.g., `text-accent`, `text-sky-500`). */
  colorClassName?: string;
  /** Additional classes applied to the outer positioned container. */
  className?: string;
  /** Optional inline styles merged onto the outer positioned container. */
  style?: CSSProperties;
  /** Decorative watermark content (Lucide SVG icon or editorial typography). */
  children: ReactNode;
}

/**
 * Shared decorative background watermark primitive for cards.
 * Must be placed inside a `group relative overflow-hidden` card container
 * whose foreground content sits above `z-0` (e.g., `relative z-10`).
 */
export function CardWatermark({
  positionClassName = 'inset-y-0 right-2 flex items-center',
  color,
  colorClassName = '',
  className = '',
  style,
  children,
}: CardWatermarkProps) {
  const mergedStyle = color ? { color, ...style } : style;

  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute z-0 select-none ${positionClassName} ${colorClassName} ${className}`}
      style={mergedStyle}
    >
      {children}
    </span>
  );
}

export type MetricWatermarkVariant = 'indicator' | 'compact' | 'revision';

export interface MetricWatermarkProps {
  icon: LucideIcon;
  /** Theme color class matching the card's foreground icon accent. */
  colorClassName?: string;
  /** Optional inline accent color override. */
  accent?: string;
  variant?: MetricWatermarkVariant;
  iconClassName?: string;
  positionClassName?: string;
  opacityClassName?: string;
  strokeWidth?: number;
  className?: string;
}

const METRIC_VARIANT_CONFIG: Record<
  MetricWatermarkVariant,
  {
    position: string;
    iconSize: string;
    opacity: string;
    strokeWidth: number;
    maskClassName?: string;
  }
> = {
  indicator: {
    position: 'inset-y-0 -right-1.5 sm:-right-2 flex items-center',
    iconSize: 'h-[90px] w-[90px] sm:h-[108px] sm:w-[108px]',
    opacity:
      'opacity-[0.13] dark:opacity-[0.17] group-hover:opacity-[0.19] dark:group-hover:opacity-[0.22]',
    strokeWidth: 1.6,
  },
  compact: {
    position: 'inset-y-0 -right-1 flex items-center',
    iconSize: 'h-[76px] w-[76px]',
    opacity:
      'opacity-[0.13] dark:opacity-[0.16] group-hover:opacity-[0.19] dark:group-hover:opacity-[0.22]',
    strokeWidth: 1.7,
  },
  revision: {
    position: '-bottom-3 -right-2.5 sm:-bottom-4 sm:-right-3 flex items-end justify-end',
    iconSize: 'h-[88px] w-[88px] sm:h-[104px] sm:w-[104px] lg:h-[116px] lg:w-[116px]',
    opacity:
      'opacity-[0.13] dark:opacity-[0.17] group-hover:opacity-[0.19] dark:group-hover:opacity-[0.22]',
    strokeWidth: 1.55,
    maskClassName:
      '[mask-image:linear-gradient(135deg,transparent_0%,black_40%)] [-webkit-mask-image:linear-gradient(135deg,transparent_0%,black_40%)]',
  },
};

/**
 * Decorative oversized Lucide icon watermark for dashboard metric/indicator cards.
 */
export function MetricWatermark({
  icon: Icon,
  colorClassName,
  accent,
  variant = 'indicator',
  iconClassName,
  positionClassName,
  opacityClassName,
  strokeWidth,
  className = '',
}: MetricWatermarkProps) {
  const config = METRIC_VARIANT_CONFIG[variant];

  return (
    <CardWatermark
      positionClassName={positionClassName ?? config.position}
      color={accent}
      colorClassName={colorClassName}
      className={`${config.maskClassName ?? ''} ${className}`.trim()}
    >
      <Icon
        className={`${WATERMARK_TRANSITION_CLASS} group-hover:scale-[1.04] ${
          iconClassName ?? config.iconSize
        } ${opacityClassName ?? config.opacity}`}
        strokeWidth={strokeWidth ?? config.strokeWidth}
        aria-hidden="true"
      />
    </CardWatermark>
  );
}

export type RankWatermarkTier = 'gold' | 'silver' | 'bronze' | 'amethyst';

const RANK_TIER_COLOR_CLASS: Record<RankWatermarkTier, string> = {
  gold: 'text-yellow-600 dark:text-yellow-400',
  silver: 'text-slate-500 dark:text-slate-300',
  bronze: 'text-orange-700 dark:text-orange-400',
  amethyst: 'text-purple-700 dark:text-purple-400',
};

export interface RankWatermarkProps {
  /** 1-based displayed rank derived dynamically from the ranked list. */
  rank: number;
  positionClassName?: string;
  textClassName?: string;
  opacityClassName?: string;
  className?: string;
}

/**
 * Oversized editorial typography watermark for ranked topic cards.
 * Shares tier identities (gold, silver, bronze, amethyst) with CrownRankBadge3D.
 */
export function RankWatermark({
  rank,
  positionClassName = 'inset-y-0 right-2 flex items-center',
  textClassName = 'text-[124px] sm:text-[132px] lg:text-[96px] xl:text-[124px] 2xl:text-[132px]',
  opacityClassName = 'opacity-[0.12] dark:opacity-[0.16] group-hover:opacity-[0.18] dark:group-hover:opacity-[0.21]',
  className = '',
}: RankWatermarkProps) {
  const normalizedRank = Math.max(1, Math.floor(rank));
  const tier: RankWatermarkTier =
    normalizedRank === 1
      ? 'gold'
      : normalizedRank === 2
        ? 'silver'
        : normalizedRank === 3
          ? 'bronze'
          : 'amethyst';

  const displayRank = String(normalizedRank).padStart(2, '0');

  return (
    <CardWatermark
      positionClassName={positionClassName}
      colorClassName={RANK_TIER_COLOR_CLASS[tier]}
      className={className}
    >
      <span
        className={`font-sans font-black leading-[0.85] tracking-[-0.06em] tabular-nums ${WATERMARK_TRANSITION_CLASS} group-hover:scale-[1.04] ${textClassName} ${opacityClassName}`}
      >
        {displayRank}
      </span>
    </CardWatermark>
  );
}

export type TopicWatermarkVariant = 'bookmark' | 'favorite';

export interface TopicWatermarkProps {
  variant: TopicWatermarkVariant;
  iconClassName?: string;
  positionClassName?: string;
  opacityClassName?: string;
  strokeWidth?: number;
  className?: string;
}

const TOPIC_WATERMARK_CONFIG: Record<
  TopicWatermarkVariant,
  {
    icon: LucideIcon;
    colorClassName: string;
    fillClassName: string;
    position: string;
    iconSize: string;
    opacity: string;
    strokeWidth: number;
  }
> = {
  bookmark: {
    icon: BookmarkCheck,
    colorClassName: 'text-accent',
    fillClassName: '',
    position: 'inset-y-0 -right-3 sm:-right-4 flex items-center',
    iconSize: 'h-[144px] w-[144px] sm:h-[160px] sm:w-[160px]',
    opacity:
      'opacity-[0.13] dark:opacity-[0.16] group-hover:opacity-[0.19] dark:group-hover:opacity-[0.22]',
    strokeWidth: 1.6,
  },
  favorite: {
    icon: Star,
    colorClassName: 'text-amber-500 dark:text-amber-400',
    fillClassName: 'fill-amber-400/20 dark:fill-amber-400/15',
    position: 'inset-y-0 -right-3 sm:-right-4 flex items-center',
    iconSize: 'h-[144px] w-[144px] sm:h-[160px] sm:w-[160px]',
    opacity:
      'opacity-[0.13] dark:opacity-[0.16] group-hover:opacity-[0.19] dark:group-hover:opacity-[0.22]',
    strokeWidth: 1.6,
  },
};

/**
 * Context-specific decorative background watermark for shared TopicCard instances
 * on collection pages (e.g. Bookmarks and Favorites).
 */
export function TopicWatermark({
  variant,
  iconClassName,
  positionClassName,
  opacityClassName,
  strokeWidth,
  className = '',
}: TopicWatermarkProps) {
  const config = TOPIC_WATERMARK_CONFIG[variant];
  const Icon = config.icon;

  return (
    <CardWatermark
      positionClassName={positionClassName ?? config.position}
      colorClassName={config.colorClassName}
      className={className}
    >
      <Icon
        className={`${WATERMARK_TRANSITION_CLASS} group-hover:scale-[1.04] ${
          iconClassName ?? config.iconSize
        } ${config.fillClassName} ${opacityClassName ?? config.opacity}`}
        strokeWidth={strokeWidth ?? config.strokeWidth}
        aria-hidden="true"
      />
    </CardWatermark>
  );
}
