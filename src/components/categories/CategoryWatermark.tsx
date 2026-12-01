import type { LucideIcon } from 'lucide-react';
import { CardWatermark, WATERMARK_TRANSITION_CLASS } from '@/components/ui/CardWatermark';

export type CategoryWatermarkVariant = 'browse' | 'compact';

export interface CategoryWatermarkProps {
  icon: LucideIcon;
  accent: string;
  variant?: CategoryWatermarkVariant;
  iconClassName?: string;
  positionClassName?: string;
  opacityClassName?: string;
  strokeWidth?: number;
  className?: string;
}

const VARIANT_CONFIG: Record<
  CategoryWatermarkVariant,
  {
    position: string;
    iconSize: string;
    opacity: string;
    strokeWidth: number;
  }
> = {
  browse: {
    position: 'inset-y-0 -right-4 flex items-center',
    iconSize: 'h-[152px] w-[152px] sm:h-[168px] sm:w-[168px]',
    opacity:
      'opacity-[0.13] dark:opacity-[0.16] group-hover:opacity-[0.19] dark:group-hover:opacity-[0.22]',
    strokeWidth: 1.6,
  },
  compact: {
    position: 'inset-y-0 -right-2 flex items-center',
    iconSize: 'h-[76px] w-[76px]',
    opacity:
      'opacity-[0.13] dark:opacity-[0.16] group-hover:opacity-[0.19] dark:group-hover:opacity-[0.22]',
    strokeWidth: 1.7,
  },
};

/**
 * Decorative oversized background watermark icon for category cards.
 * Must be placed inside a `group relative overflow-hidden` card container.
 */
export function CategoryWatermark({
  icon: Icon,
  accent,
  variant = 'browse',
  iconClassName,
  positionClassName,
  opacityClassName,
  strokeWidth,
  className = '',
}: CategoryWatermarkProps) {
  const config = VARIANT_CONFIG[variant];

  return (
    <CardWatermark
      positionClassName={positionClassName ?? config.position}
      color={accent}
      className={className}
    >
      <Icon
        className={`${WATERMARK_TRANSITION_CLASS} group-hover:scale-105 ${
          iconClassName ?? config.iconSize
        } ${opacityClassName ?? config.opacity}`}
        strokeWidth={strokeWidth ?? config.strokeWidth}
        aria-hidden="true"
      />
    </CardWatermark>
  );
}
