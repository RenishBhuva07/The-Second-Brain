import React, { forwardRef } from 'react';
import { Bookmark, Loader2, Star } from 'lucide-react';

/**
 * Shared Component Contract — Global Neural 3D Action System:
 * - Favorite: `FavoriteActionButton` (variant="favorite", gold when selected, neutral silver when unselected, filled vs outline Star)
 * - Bookmark: `BookmarkActionButton` (variant="bookmark", sapphire blue when selected, neutral silver when unselected, filled vs outline Bookmark)
 * - Primary: `NeuralActionButton` with `variant="primary"` (theme accent 3D for primary actions like Create, Save, Add, Start)
 * - Mark as Learned: `NeuralActionButton` with `variant="learn"` (emerald 3D)
 * - Mark as Revised: `NeuralActionButton` with `variant="revise"` (purple 3D)
 * - Revision Note: `NeuralActionButton` with `variant="revision-note"`
 * - Sessions: `NeuralActionButton` with `variant="sessions"`
 * - More Options / Cancel / Close: `NeuralActionButton` with `variant="neutral"`
 * - Destructive actions: `NeuralConfirmDialog` (uses `variant="danger"` + `variant="neutral"`)
 *
 * Always reuse these shared components instead of creating local `<button>` implementations.
 */
export type NeuralActionVariant =
  | 'primary'
  | 'favorite'
  | 'bookmark'
  | 'learn'
  | 'revision-note'
  | 'sessions'
  | 'revise'
  | 'neutral'
  | 'danger';

export type NeuralActionPresentation = 'full' | 'compact';

export interface NeuralActionButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant: NeuralActionVariant;
  presentation?: NeuralActionPresentation;
  selected?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
  children?: React.ReactNode;
}

interface VariantStyleConfig {
  base: string;
  hover: string;
  active: string;
  focusRing: string;
  specular: string;
}

/**
 * Neutral metallic silver 3D surface used for More Options and unselected
 * Favorite / Bookmark states across Classic Light, Classic Dark, Arctic Light,
 * and Arctic Dark themes.
 */
const NEUTRAL_METALLIC_STYLE: VariantStyleConfig = {
  base: [
    'bg-gradient-to-b from-white via-slate-50 to-slate-200/95 text-slate-700 border-slate-300/90',
    'dark:from-slate-800 dark:via-slate-800/95 dark:to-slate-900 dark:text-slate-200 dark:border-slate-600/75',
    'shadow-[0_2px_6px_-1px_rgba(15,23,42,0.12),inset_0_1px_0.5px_rgba(255,255,255,0.9),inset_0_-1.5px_2px_rgba(100,116,139,0.2)]',
    'dark:shadow-[0_2px_8px_-1px_rgba(0,0,0,0.45),inset_0_1px_0.5px_rgba(255,255,255,0.12),inset_0_-1.5px_2px_rgba(0,0,0,0.5)]',
  ].join(' '),
  hover: [
    'hover:from-white hover:via-slate-50 hover:to-slate-200 hover:text-slate-900 hover:border-slate-400/90',
    'dark:hover:from-slate-700/95 dark:hover:via-slate-800 dark:hover:to-slate-900 dark:hover:text-white dark:hover:border-slate-500/80',
    'hover:shadow-[0_4px_10px_-2px_rgba(15,23,42,0.16),inset_0_1px_0.5px_rgba(255,255,255,0.95),inset_0_-1.5px_2px_rgba(100,116,139,0.22)]',
    'dark:hover:shadow-[0_4px_12px_-2px_rgba(0,0,0,0.55),inset_0_1px_0.5px_rgba(255,255,255,0.18),inset_0_-1.5px_2px_rgba(0,0,0,0.5)]',
  ].join(' '),
  active:
    'active:shadow-[0_1px_2px_rgba(15,23,42,0.12),inset_0_1px_2px_rgba(15,23,42,0.18)] dark:active:shadow-[0_1px_2px_rgba(0,0,0,0.5),inset_0_1px_2px_rgba(0,0,0,0.6)]',
  focusRing: 'focus-visible:ring-slate-400/60 dark:focus-visible:ring-slate-400/50',
  specular: 'from-white/75 via-white/25 to-transparent dark:from-white/15 dark:via-white/5 dark:to-transparent',
};

const VARIANT_STYLES: Record<Exclude<NeuralActionVariant, 'neutral'>, VariantStyleConfig> = {
  primary: {
    base: [
      'bg-gradient-to-b from-accent-2/95 via-accent to-accent text-white border-accent-2/75',
      'dark:from-accent/95 dark:via-accent dark:to-accent/85 dark:text-white dark:border-accent-2/45',
      'shadow-[0_3px_10px_-2px_rgb(var(--color-accent)/0.42),inset_0_1px_0.5px_rgba(255,255,255,0.62),inset_0_-1.5px_2px_rgba(15,23,42,0.28)]',
      'dark:shadow-[0_3px_12px_-2px_rgb(var(--color-accent)/0.45),inset_0_1px_0.5px_rgba(255,255,255,0.35),inset_0_-1.5px_2px_rgba(0,0,0,0.45)]',
    ].join(' '),
    hover: [
      'hover:brightness-105',
      'hover:shadow-[0_5px_14px_-2px_rgb(var(--color-accent)/0.52),inset_0_1px_0.5px_rgba(255,255,255,0.7),inset_0_-1.5px_2px_rgba(15,23,42,0.26)]',
      'dark:hover:shadow-[0_5px_16px_-2px_rgb(var(--color-accent)/0.55),inset_0_1px_0.5px_rgba(255,255,255,0.42),inset_0_-1.5px_2px_rgba(0,0,0,0.45)]',
    ].join(' '),
    active:
      'active:brightness-95 active:shadow-[0_1px_3px_rgb(var(--color-accent)/0.35),inset_0_1.5px_2.5px_rgba(15,23,42,0.35)]',
    focusRing: 'focus-visible:ring-accent/75',
    specular: 'from-white/45 via-white/15 to-transparent',
  },
  favorite: {
    base: [
      'bg-gradient-to-b from-[#FDE047] via-[#FACC15] to-[#CA8A04] text-amber-950 border-[#FEF08A]/85',
      'dark:from-[#FACC15] dark:via-[#EAB308] dark:to-[#B45309] dark:text-amber-950 dark:border-[#FDE047]/65',
      'shadow-[0_3px_10px_-2px_rgba(202,138,4,0.42),inset_0_1px_0.5px_rgba(255,255,255,0.85),inset_0_-1.5px_2px_rgba(146,64,14,0.42)]',
      'dark:shadow-[0_3px_12px_-2px_rgba(234,179,8,0.38),inset_0_1px_0.5px_rgba(255,255,255,0.65),inset_0_-1.5px_2px_rgba(120,53,15,0.55)]',
    ].join(' '),
    hover: [
      'hover:from-[#FEF08A] hover:via-[#FDE047] hover:to-[#EAB308]',
      'dark:hover:from-[#FDE047] dark:hover:via-[#FACC15] dark:hover:to-[#CA8A04]',
      'hover:shadow-[0_5px_14px_-2px_rgba(202,138,4,0.5),inset_0_1px_0.5px_rgba(255,255,255,0.9),inset_0_-1.5px_2px_rgba(146,64,14,0.4)]',
    ].join(' '),
    active:
      'active:shadow-[0_1px_3px_rgba(146,64,14,0.35),inset_0_1.5px_2.5px_rgba(120,53,15,0.45)]',
    focusRing: 'focus-visible:ring-amber-400/75',
    specular: 'from-white/60 via-white/20 to-transparent',
  },
  bookmark: {
    base: [
      'bg-gradient-to-b from-sky-400 via-blue-500 to-blue-700 text-white border-sky-200/75',
      'dark:from-sky-500 dark:via-blue-600 dark:to-blue-800 dark:text-white dark:border-sky-300/50',
      'shadow-[0_3px_10px_-2px_rgba(37,99,235,0.42),inset_0_1px_0.5px_rgba(255,255,255,0.75),inset_0_-1.5px_2px_rgba(30,58,138,0.45)]',
      'dark:shadow-[0_3px_12px_-2px_rgba(37,99,235,0.45),inset_0_1px_0.5px_rgba(255,255,255,0.45),inset_0_-1.5px_2px_rgba(23,37,84,0.6)]',
    ].join(' '),
    hover: [
      'hover:from-sky-300 hover:via-blue-500 hover:to-blue-600',
      'dark:hover:from-sky-400 dark:hover:via-blue-500 dark:hover:to-blue-700',
      'hover:shadow-[0_5px_14px_-2px_rgba(37,99,235,0.5),inset_0_1px_0.5px_rgba(255,255,255,0.8),inset_0_-1.5px_2px_rgba(30,58,138,0.45)]',
    ].join(' '),
    active:
      'active:shadow-[0_1px_3px_rgba(30,58,138,0.4),inset_0_1.5px_2.5px_rgba(23,37,84,0.55)]',
    focusRing: 'focus-visible:ring-sky-400/75',
    specular: 'from-white/45 via-white/15 to-transparent',
  },
  learn: {
    base: [
      'bg-gradient-to-b from-emerald-400 via-emerald-500 to-teal-600 text-white border-emerald-200/80',
      'dark:from-emerald-500 dark:via-emerald-600 dark:to-teal-700 dark:text-white dark:border-emerald-300/55',
      'shadow-[0_3px_10px_-2px_rgba(16,185,129,0.42),inset_0_1px_0.5px_rgba(255,255,255,0.75),inset_0_-1.5px_2px_rgba(6,78,59,0.45)]',
      'dark:shadow-[0_3px_12px_-2px_rgba(16,185,129,0.4),inset_0_1px_0.5px_rgba(255,255,255,0.45),inset_0_-1.5px_2px_rgba(2,44,34,0.6)]',
    ].join(' '),
    hover: [
      'hover:from-emerald-300 hover:via-emerald-500 hover:to-teal-500',
      'dark:hover:from-emerald-400 dark:hover:via-emerald-500 dark:hover:to-teal-600',
      'hover:shadow-[0_5px_14px_-2px_rgba(16,185,129,0.5),inset_0_1px_0.5px_rgba(255,255,255,0.8),inset_0_-1.5px_2px_rgba(6,78,59,0.45)]',
    ].join(' '),
    active:
      'active:shadow-[0_1px_3px_rgba(6,78,59,0.4),inset_0_1.5px_2.5px_rgba(2,44,34,0.55)]',
    focusRing: 'focus-visible:ring-emerald-400/75',
    specular: 'from-white/45 via-white/15 to-transparent',
  },
  'revision-note': {
    base: [
      'bg-gradient-to-b from-purple-50 via-purple-100 to-purple-200/90 text-purple-900 border-purple-300/85',
      'dark:from-purple-950/90 dark:via-purple-900/85 dark:to-purple-950 dark:text-purple-100 dark:border-purple-500/45',
      'shadow-[0_2px_7px_-1px_rgba(147,51,234,0.18),inset_0_1px_0.5px_rgba(255,255,255,0.85),inset_0_-1.5px_2px_rgba(126,34,206,0.18)]',
      'dark:shadow-[0_2px_8px_-1px_rgba(147,51,234,0.28),inset_0_1px_0.5px_rgba(216,180,254,0.18),inset_0_-1.5px_2px_rgba(59,7,100,0.55)]',
    ].join(' '),
    hover: [
      'hover:from-white hover:via-purple-100 hover:to-purple-200 hover:border-purple-400/85',
      'dark:hover:from-purple-900/95 dark:hover:via-purple-800/90 dark:hover:to-purple-950 dark:hover:border-purple-400/60',
      'hover:shadow-[0_4px_10px_-2px_rgba(147,51,234,0.24),inset_0_1px_0.5px_rgba(255,255,255,0.9),inset_0_-1.5px_2px_rgba(126,34,206,0.2)]',
    ].join(' '),
    active:
      'active:shadow-[0_1px_2px_rgba(126,34,206,0.2),inset_0_1px_2px_rgba(107,33,168,0.25)]',
    focusRing: 'focus-visible:ring-purple-400/65',
    specular: 'from-white/65 via-white/20 to-transparent dark:from-purple-200/15 dark:via-purple-200/5 dark:to-transparent',
  },
  sessions: {
    base: [
      'bg-gradient-to-b from-violet-400 via-violet-500 to-purple-700 text-white border-violet-300/75',
      'dark:from-violet-600 dark:via-violet-700 dark:to-purple-900 dark:text-white dark:border-violet-400/50',
      'shadow-[0_3px_9px_-2px_rgba(124,58,237,0.34),inset_0_1px_0.5px_rgba(255,255,255,0.65),inset_0_-1.5px_2px_rgba(76,29,149,0.42)]',
      'dark:shadow-[0_3px_10px_-2px_rgba(124,58,237,0.4),inset_0_1px_0.5px_rgba(255,255,255,0.32),inset_0_-1.5px_2px_rgba(46,16,101,0.58)]',
    ].join(' '),
    hover: [
      'hover:from-violet-300 hover:via-violet-500 hover:to-purple-600',
      'dark:hover:from-violet-500 dark:hover:via-violet-600 dark:hover:to-purple-800',
      'hover:shadow-[0_5px_12px_-2px_rgba(124,58,237,0.42),inset_0_1px_0.5px_rgba(255,255,255,0.72),inset_0_-1.5px_2px_rgba(76,29,149,0.42)]',
    ].join(' '),
    active:
      'active:shadow-[0_1px_3px_rgba(76,29,149,0.38),inset_0_1.5px_2.5px_rgba(59,7,100,0.5)]',
    focusRing: 'focus-visible:ring-violet-400/75',
    specular: 'from-white/40 via-white/12 to-transparent',
  },
  revise: {
    base: [
      'bg-gradient-to-b from-[#A855F7] via-[#9333EA] to-[#7E22CE] text-white border-purple-200/75',
      'dark:from-[#A855F7] dark:via-[#9333EA] dark:to-[#6B21A8] dark:text-white dark:border-purple-300/55',
      'shadow-[0_3px_11px_-2px_rgba(126,34,206,0.46),inset_0_1px_0.5px_rgba(255,255,255,0.75),inset_0_-1.5px_2px_rgba(88,28,135,0.48)]',
      'dark:shadow-[0_3px_13px_-2px_rgba(147,51,234,0.5),inset_0_1px_0.5px_rgba(255,255,255,0.45),inset_0_-1.5px_2px_rgba(59,7,100,0.65)]',
    ].join(' '),
    hover: [
      'hover:from-[#C084FC] hover:via-[#A855F7] hover:to-[#7E22CE]',
      'dark:hover:from-[#C084FC] dark:hover:via-[#9333EA] dark:hover:to-[#7E22CE]',
      'hover:shadow-[0_5px_15px_-2px_rgba(126,34,206,0.54),inset_0_1px_0.5px_rgba(255,255,255,0.8),inset_0_-1.5px_2px_rgba(88,28,135,0.48)]',
    ].join(' '),
    active:
      'active:shadow-[0_1px_3px_rgba(88,28,135,0.42),inset_0_1.5px_2.5px_rgba(59,7,100,0.58)]',
    focusRing: 'focus-visible:ring-purple-400/80',
    specular: 'from-white/45 via-white/15 to-transparent',
  },
  danger: {
    base: [
      'bg-gradient-to-b from-rose-500 via-red-600 to-red-700 text-white border-rose-300/75',
      'dark:from-rose-600 dark:via-red-700 dark:to-red-900 dark:text-white dark:border-rose-400/50',
      'shadow-[0_3px_10px_-2px_rgba(225,29,72,0.42),inset_0_1px_0.5px_rgba(255,255,255,0.72),inset_0_-1.5px_2px_rgba(136,19,55,0.48)]',
      'dark:shadow-[0_3px_12px_-2px_rgba(225,29,72,0.46),inset_0_1px_0.5px_rgba(255,255,255,0.4),inset_0_-1.5px_2px_rgba(76,5,25,0.65)]',
    ].join(' '),
    hover: [
      'hover:from-rose-400 hover:via-red-500 hover:to-red-700',
      'dark:hover:from-rose-500 dark:hover:via-red-600 dark:hover:to-red-800',
      'hover:shadow-[0_5px_14px_-2px_rgba(225,29,72,0.5),inset_0_1px_0.5px_rgba(255,255,255,0.78),inset_0_-1.5px_2px_rgba(136,19,55,0.48)]',
    ].join(' '),
    active:
      'active:shadow-[0_1px_3px_rgba(136,19,55,0.42),inset_0_1.5px_2.5px_rgba(76,5,25,0.58)]',
    focusRing: 'focus-visible:ring-rose-400/80',
    specular: 'from-white/45 via-white/15 to-transparent',
  },
};

function resolveVariantStyle(variant: NeuralActionVariant, selected?: boolean): VariantStyleConfig {
  if (variant === 'neutral') {
    return NEUTRAL_METALLIC_STYLE;
  }
  if ((variant === 'favorite' || variant === 'bookmark') && !selected) {
    return NEUTRAL_METALLIC_STYLE;
  }
  return VARIANT_STYLES[variant];
}

export const NeuralActionButton = forwardRef<HTMLButtonElement, NeuralActionButtonProps>(
  function NeuralActionButton(
    {
      variant,
      presentation = 'full',
      selected,
      loading = false,
      disabled = false,
      icon,
      children,
      className = '',
      type = 'button',
      ...rest
    },
    ref
  ) {
    const isDisabled = disabled || loading;
    const styleConfig = resolveVariantStyle(variant, selected);

    const presentationClasses =
      presentation === 'compact'
        ? 'h-[30px] w-[30px] rounded-[8px] p-0'
        : 'h-9 rounded-[10px] px-3 text-[13px] font-semibold gap-2';

    const interactionClasses = isDisabled
      ? 'opacity-55 cursor-not-allowed'
      : [
          'cursor-pointer',
          'hover:-translate-y-[1px]',
          variant === 'learn' ? 'active:translate-y-[1.5px] active:scale-[0.97]' : 'active:translate-y-[1.5px]',
          styleConfig.hover,
          styleConfig.active,
        ].join(' ');

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading || undefined}
        className={[
          'relative inline-flex shrink-0 items-center justify-center border leading-none select-none',
          'transition-all duration-150 ease-out',
          'motion-reduce:transition-none motion-reduce:transform-none',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-surface',
          // Expand mobile touch target to >=44px without altering visual dimensions
          "after:absolute after:-inset-1.5 after:content-[''] sm:after:hidden",
          styleConfig.focusRing,
          styleConfig.base,
          presentationClasses,
          interactionClasses,
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...rest}
      >
        {/* Subtle upper specular highlight */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-1 top-[1px] h-[40%] rounded-t-[8px] bg-gradient-to-b ${styleConfig.specular}`}
        />

        <span className="relative z-10 inline-flex items-center justify-center gap-2">
          {loading ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
          ) : (
            icon && <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center">{icon}</span>
          )}
          {presentation === 'full' && children != null && (
            <span className="whitespace-nowrap">{children}</span>
          )}
        </span>
      </button>
    );
  }
);

export interface FavoriteActionButtonProps
  extends Omit<NeuralActionButtonProps, 'variant' | 'icon' | 'selected'> {
  favorited: boolean;
  label?: string;
}

export const FavoriteActionButton = forwardRef<HTMLButtonElement, FavoriteActionButtonProps>(
  function FavoriteActionButton(
    { favorited, presentation = 'full', label, ...rest },
    ref
  ) {
    const resolvedLabel = label ?? (favorited ? 'Favorited' : 'Favorite');
    return (
      <NeuralActionButton
        ref={ref}
        variant="favorite"
        presentation={presentation}
        selected={favorited}
        aria-pressed={favorited}
        icon={
          <Star
            className={`h-4 w-4 shrink-0 ${favorited ? 'fill-current' : ''}`}
            aria-hidden="true"
          />
        }
        {...rest}
      >
        {presentation === 'full' ? resolvedLabel : null}
      </NeuralActionButton>
    );
  }
);

export interface BookmarkActionButtonProps
  extends Omit<NeuralActionButtonProps, 'variant' | 'icon' | 'selected'> {
  bookmarked: boolean;
  label?: string;
}

export const BookmarkActionButton = forwardRef<HTMLButtonElement, BookmarkActionButtonProps>(
  function BookmarkActionButton(
    { bookmarked, presentation = 'full', label, ...rest },
    ref
  ) {
    const resolvedLabel = label ?? (bookmarked ? 'Bookmarked' : 'Bookmark');
    return (
      <NeuralActionButton
        ref={ref}
        variant="bookmark"
        presentation={presentation}
        selected={bookmarked}
        aria-pressed={bookmarked}
        icon={
          <Bookmark
            className={`h-4 w-4 shrink-0 ${bookmarked ? 'fill-current' : ''}`}
            aria-hidden="true"
          />
        }
        {...rest}
      >
        {presentation === 'full' ? resolvedLabel : null}
      </NeuralActionButton>
    );
  }
);
