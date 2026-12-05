import type { CSSProperties } from 'react';
import type { NeuralChallengeDifficulty } from '@/types/content';

/**
 * Shared LeetCode visual tokens reused across Neural Challenges and Neural IQ surfaces.
 */
export const LEETCODE_THEME = {
  cardBgClass: 'bg-[#202020]',
  cardBorderClass: 'border-[#FFA116]/25',
  itemBgClass: 'bg-[#262626]',
  itemBorderClass: 'border-white/[0.06]',
  itemHoverClass: 'hover:border-[#FFA116]/40 hover:bg-[#FFA116]/[0.10]',
  textPrimaryClass: 'text-[#F5F5F5]',
  textBodyClass: 'text-[#E5E5E5]',
  textMutedClass: 'text-[#A3A3A3]',
  orangeTextClass: 'text-[#FFA116]',
  focusRingClass:
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFA116] focus-visible:ring-offset-2 focus-visible:ring-offset-[#202020]',
} as const;

export const LEETCODE_DIFFICULTY_STYLES: Record<
  NeuralChallengeDifficulty,
  { label: string; textClass: string }
> = {
  easy: {
    label: 'Easy',
    textClass: 'text-[#1CBABA]',
  },
  medium: {
    label: 'Medium',
    textClass: 'text-[#FFB700]',
  },
  hard: {
    label: 'Hard',
    textClass: 'text-[#F63737]',
  },
};

/**
 * Forces dark LeetCode contrast tokens for shared inline Markdown utilities (`renderInline`, KaTeX)
 * regardless of the application's active theme (Classic Light/Dark, Arctic Light/Dark).
 */
export const LEETCODE_DARK_INLINE_VARS = {
  '--color-canvas': '32 32 32',
  '--color-surface': '38 38 38',
  '--color-surface-2': '45 45 45',
  '--color-ink': '245 245 245',
  '--color-muted': '185 185 185',
  '--color-line': '58 58 58',
  '--color-accent': '255 161 22',
  '--color-code': '22 22 22',
  '--color-code-text': '245 245 245',
  '--nd-added-bg': '16 185 129 / 0.15',
  '--nd-added-word-bg': '16 185 129 / 0.34',
  '--nd-added-gutter': '52 211 153',
  '--nd-added-text': '110 231 183',
  '--nd-modified-bg': '59 130 246 / 0.15',
  '--nd-modified-word-bg': '59 130 246 / 0.36',
  '--nd-modified-gutter': '96 165 250',
  '--nd-modified-text': '147 197 253',
  '--nd-deleted-bg': '239 68 68 / 0.15',
  '--nd-deleted-word-bg': '239 68 68 / 0.34',
  '--nd-deleted-gutter': '248 113 113',
  '--nd-deleted-text': '252 165 165',
  colorScheme: 'dark',
} as CSSProperties;
