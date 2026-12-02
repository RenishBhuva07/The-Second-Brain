import type { SVGProps } from 'react';

export interface LeetCodeIconProps extends SVGProps<SVGSVGElement> {
  /**
   * 'mono' uses currentColor for compact UI contexts (e.g., editor headers).
   * 'brand' renders the official dark-surface LeetCode palette (#FFA116 + #E4E4E4).
   */
  variant?: 'mono' | 'brand';
}

/**
 * Authentic geometric LeetCode emblem matching official brand proportions.
 */
export function LeetCodeIcon({
  className = 'h-4 w-4',
  variant = 'mono',
  ...props
}: LeetCodeIconProps) {
  const isBrand = variant === 'brand';
  const neutralStroke = isBrand ? '#E4E4E4' : 'currentColor';

  return (
    <svg
      viewBox="0 -12 100 120"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path
        d="M46 14 L15 45 Q2 58 16 72 L36 92 Q48 104 61 92 L79 75"
        stroke={isBrand ? '#FFA116' : 'currentColor'}
        strokeWidth={14}
      />
      <path
        d="M46 14 L62 -2"
        stroke={neutralStroke}
        strokeWidth={14}
      />
      <path
        d="M36 51 H82"
        stroke={neutralStroke}
        strokeWidth={13}
      />
    </svg>
  );
}
