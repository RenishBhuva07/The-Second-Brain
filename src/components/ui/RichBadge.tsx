import React from 'react';
import { Crown, Sparkles, Award, Medal } from 'lucide-react';

export type BadgeTier = 'gold' | 'silver' | 'bronze' | 'amethyst' | 'emerald';

interface TierPalette {
  frontGradient: string;
  frontBorder: string;
  frontShadow: string;
  textShadow: string;
  textColor: string;
  tailGradient: string;
  tailBorder: string;
  foldColor: string; // Hex for precise SVG fold shadow
  stitchColor: string;
  iconColor: string;
  medalRing: string;
}

const PALETTES: Record<BadgeTier, TierPalette> = {
  gold: {
    frontGradient: 'from-[#FACC15] via-[#EAB308] to-[#CA8A04] dark:from-[#FDE047] dark:via-[#EAB308] dark:to-[#B45309]',
    frontBorder: 'border-[#FEF08A]/70 dark:border-[#FEF08A]/50',
    frontShadow:
      '0 3px 10px -2px rgba(202, 138, 4, 0.4), inset 0 1px 1px 0 rgba(255, 255, 255, 0.8), inset 0 -1.5px 2px 0 rgba(146, 64, 14, 0.45)',
    textShadow: '0 1px 1px rgba(113, 63, 18, 0.55)',
    textColor: 'text-amber-950 font-black',
    tailGradient: 'from-[#CA8A04] via-[#B45309] to-[#78350F]',
    tailBorder: '#92400E',
    foldColor: '#713F12',
    stitchColor: 'border-amber-100/50',
    iconColor: 'text-amber-950',
    medalRing: 'border-amber-200/90',
  },
  silver: {
    frontGradient: 'from-slate-100 via-slate-200 to-slate-400 dark:from-slate-200 dark:via-slate-300 dark:to-slate-500',
    frontBorder: 'border-white/80 dark:border-slate-300/60',
    frontShadow:
      '0 3px 10px -2px rgba(100, 116, 139, 0.35), inset 0 1px 1px 0 rgba(255, 255, 255, 0.9), inset 0 -1.5px 2px 0 rgba(51, 65, 85, 0.35)',
    textShadow: '0 1px 1px rgba(15, 23, 42, 0.45)',
    textColor: 'text-slate-900 font-black',
    tailGradient: 'from-slate-400 via-slate-500 to-slate-700',
    tailBorder: '#475569',
    foldColor: '#334155',
    stitchColor: 'border-white/60',
    iconColor: 'text-slate-900',
    medalRing: 'border-white/90',
  },
  bronze: {
    frontGradient: 'from-[#FB923C] via-[#EA580C] to-[#C2410C] dark:from-[#FB923C] dark:via-[#EA580C] dark:to-[#9A3412]',
    frontBorder: 'border-orange-200/70 dark:border-orange-300/50',
    frontShadow:
      '0 3px 10px -2px rgba(194, 65, 12, 0.4), inset 0 1px 1px 0 rgba(255, 237, 213, 0.8), inset 0 -1.5px 2px 0 rgba(124, 45, 18, 0.45)',
    textShadow: '0 1px 1px rgba(67, 20, 7, 0.7)',
    textColor: 'text-orange-950 font-black',
    tailGradient: 'from-[#C2410C] via-[#9A3412] to-[#7C2D12]',
    tailBorder: '#7C2D12',
    foldColor: '#431407',
    stitchColor: 'border-orange-200/50',
    iconColor: 'text-orange-950',
    medalRing: 'border-orange-200/90',
  },
  amethyst: {
    frontGradient: 'from-[#A855F7] via-[#9333EA] to-[#7E22CE] dark:from-[#C084FC] dark:via-[#9333EA] dark:to-[#6B21A8]',
    frontBorder: 'border-purple-200/60 dark:border-purple-300/40',
    frontShadow:
      '0 3px 10px -2px rgba(126, 34, 206, 0.4), inset 0 1px 1px 0 rgba(255, 255, 255, 0.7), inset 0 -1.5px 2px 0 rgba(88, 28, 135, 0.45)',
    textShadow: '0 1px 2px rgba(59, 7, 100, 0.6)',
    textColor: 'text-white font-extrabold',
    tailGradient: 'from-[#7E22CE] via-[#6B21A8] to-[#4C1D95]',
    tailBorder: '#581C87',
    foldColor: '#3B0764',
    stitchColor: 'border-purple-200/40',
    iconColor: 'text-purple-100',
    medalRing: 'border-purple-200/90',
  },
  emerald: {
    frontGradient: 'from-emerald-400 via-emerald-500 to-teal-600 dark:from-emerald-500 dark:via-emerald-600 dark:to-teal-700',
    frontBorder: 'border-emerald-200/60 dark:border-emerald-300/40',
    frontShadow:
      '0 3px 10px -2px rgba(16, 185, 129, 0.4), inset 0 1px 1px 0 rgba(255, 255, 255, 0.7), inset 0 -1.5px 2px 0 rgba(6, 78, 59, 0.45)',
    textShadow: '0 1px 2px rgba(6, 78, 59, 0.7)',
    textColor: 'text-white font-extrabold',
    tailGradient: 'from-emerald-600 via-emerald-700 to-teal-900',
    tailBorder: '#064E3B',
    foldColor: '#022C22',
    stitchColor: 'border-emerald-200/40',
    iconColor: 'text-emerald-100',
    medalRing: 'border-emerald-200/90',
  },
};

/**
 * 3D Ribbon Strip with mathematical SVG fold geometry.
 * Guarantees zero protruding artifacts or misaligned shadows.
 */
export function RibbonStripBadge({
  label,
  tier = 'gold',
  size = 'md',
  icon,
  className = '',
}: {
  label: string;
  tier?: BadgeTier;
  size?: 'sm' | 'md' | 'lg';
  icon?: React.ReactNode;
  className?: string;
}) {
  const p = PALETTES[tier];

  const conf = {
    sm: {
      height: 22,
      tailWidth: 10,
      foldDepth: 3.5,
      padding: 'px-2.5 text-[10px]',
      iconClass: 'h-3 w-3',
    },
    md: {
      height: 26,
      tailWidth: 12,
      foldDepth: 4,
      padding: 'px-3 text-[11px]',
      iconClass: 'h-3.5 w-3.5',
    },
    lg: {
      height: 32,
      tailWidth: 16,
      foldDepth: 5,
      padding: 'px-4 text-xs',
      iconClass: 'h-4 w-4',
    },
  }[size];

  return (
    <div className={`relative inline-flex items-center justify-center select-none ${className}`}>
      {/* LEFT 3D TAIL + FOLD (Rendered together via SVG for pixel perfection) */}
      <svg
        className="absolute -left-[10px] top-0 pointer-events-none z-0"
        width={conf.tailWidth}
        height={conf.height + conf.foldDepth}
        viewBox={`0 0 ${conf.tailWidth} ${conf.height + conf.foldDepth}`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`left-tail-${tier}-${size}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={p.foldColor} />
            <stop offset="100%" stopColor={p.tailBorder} />
          </linearGradient>
        </defs>
        {/* Fishtail notched ribbon tail */}
        <polygon
          points={`0,${conf.foldDepth + 2} ${conf.tailWidth},${conf.foldDepth} ${conf.tailWidth},${conf.height} 0,${conf.height + 2} 4,${conf.foldDepth + conf.height / 2}`}
          fill={`url(#left-tail-${tier}-${size})`}
        />
        {/* Clean 3D origami under-tuck shadow triangle */}
        <polygon
          points={`${conf.tailWidth},0 ${conf.tailWidth},${conf.foldDepth} ${conf.tailWidth - conf.foldDepth},${conf.foldDepth}`}
          fill={p.foldColor}
        />
      </svg>

      {/* CENTER RAISED RIBBON FACE */}
      <div
        className={`relative z-10 flex items-center gap-1.5 rounded-[2px] bg-gradient-to-r ${p.frontGradient} border-t border-b ${p.frontBorder} ${conf.padding} ${p.textColor} uppercase tracking-wider font-sans`}
        style={{
          height: `${conf.height}px`,
          boxShadow: p.frontShadow,
          textShadow: p.textShadow,
        }}
      >
        {/* Subtle decorative stitched pinstripe lines */}
        <span
          className={`absolute inset-x-1.5 top-[2px] border-t border-dashed ${p.stitchColor} pointer-events-none opacity-50`}
          aria-hidden="true"
        />
        <span
          className={`absolute inset-x-1.5 bottom-[2px] border-b border-dashed ${p.stitchColor} pointer-events-none opacity-50`}
          aria-hidden="true"
        />

        {/* Specular sheen beam across ribbon */}
        <span
          className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent pointer-events-none opacity-40 mix-blend-overlay"
          aria-hidden="true"
        />

        {icon && <span className={`relative shrink-0 ${p.iconColor}`}>{icon}</span>}
        <span className="relative z-10 font-black tracking-wide">{label}</span>
      </div>

      {/* RIGHT 3D TAIL + FOLD (Rendered together via SVG) */}
      <svg
        className="absolute -right-[10px] top-0 pointer-events-none z-0"
        width={conf.tailWidth}
        height={conf.height + conf.foldDepth}
        viewBox={`0 0 ${conf.tailWidth} ${conf.height + conf.foldDepth}`}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`right-tail-${tier}-${size}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={p.tailBorder} />
            <stop offset="100%" stopColor={p.foldColor} />
          </linearGradient>
        </defs>
        {/* Fishtail notched ribbon tail */}
        <polygon
          points={`0,${conf.foldDepth} ${conf.tailWidth},${conf.foldDepth + 2} ${conf.tailWidth - 4},${conf.foldDepth + conf.height / 2} ${conf.tailWidth},${conf.height + 2} 0,${conf.height}`}
          fill={`url(#right-tail-${tier}-${size})`}
        />
        {/* Clean 3D origami under-tuck shadow triangle */}
        <polygon
          points={`0,0 ${conf.foldDepth},${conf.foldDepth} 0,${conf.foldDepth}`}
          fill={p.foldColor}
        />
      </svg>
    </div>
  );
}

/**
 * 3D Physical Tactile Medal Badge (Coin / Shield / Seal)
 * Features convex metallic reflection, inner grooved bezel, and ambient 3D elevation shadow.
 */
export function MedalBadge3D({
  rank,
  count,
  size = 'md',
  className = '',
}: {
  rank: number;
  count?: number;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const tier: BadgeTier =
    rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'amethyst';

  const p = PALETTES[tier];

  const sizeClasses = {
    sm: {
      disc: 'h-6 w-6 text-[10px]',
      icon: 'h-3 w-3',
      glow: 'h-6 w-6',
    },
    md: {
      disc: 'h-7 w-7 text-xs',
      icon: 'h-3.5 w-3.5',
      glow: 'h-8 w-8',
    },
    lg: {
      disc: 'h-9 w-9 text-sm',
      icon: 'h-4 w-4',
      glow: 'h-10 w-10',
    },
  }[size];

  const RankIcon =
    rank === 1 ? Crown : rank === 2 ? Award : rank === 3 ? Medal : Sparkles;

  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 ${className}`}>
      {/* Subtle outer glow */}
      <div
        className={`absolute rounded-full opacity-30 blur-xs ${sizeClasses.glow} ${
          tier === 'gold'
            ? 'bg-amber-400'
            : tier === 'silver'
            ? 'bg-slate-300'
            : tier === 'bronze'
            ? 'bg-orange-600'
            : 'bg-purple-500'
        }`}
        aria-hidden="true"
      />

      {/* 3D Convex Medal Disc */}
      <div
        className={`relative z-10 flex items-center justify-center rounded-full bg-gradient-to-br ${p.frontGradient} border ${p.frontBorder} ${sizeClasses.disc} ${p.textColor}`}
        style={{
          boxShadow: p.frontShadow,
          textShadow: p.textShadow,
        }}
      >
        {/* Metallic Bevel Ring */}
        <div
          className="absolute inset-[1px] rounded-full border border-black/10 dark:border-black/20 pointer-events-none"
          aria-hidden="true"
        />

        {/* Specular high-light reflection */}
        <div
          className="absolute inset-x-1 top-0.5 h-[42%] rounded-t-full bg-gradient-to-b from-white/70 to-transparent pointer-events-none"
          aria-hidden="true"
        />

        {/* Rank icon */}
        <RankIcon className={`relative z-10 ${sizeClasses.icon} ${p.iconColor}`} />
      </div>

      {/* Optional count badge */}
      {count !== undefined && (
        <span
          className="absolute -bottom-1 -right-1 z-20 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-ink px-1 text-[8px] font-black text-canvas shadow-xs"
          title={`${count} ${count === 1 ? 'revision' : 'revisions'}`}
        >
          {count}
        </span>
      )}
    </div>
  );
}

/**
 * MasteredConceptsBadge: The designated header badge for "Top mastered concepts"
 * Uses pixel-perfect SVG 3D tails and sleek proportions.
 */
export function MasteredConceptsBadge({ className = '' }: { className?: string }) {
  const p = PALETTES.gold;

  return (
    <div
      className={`group relative inline-flex items-center select-none transition-transform duration-200 hover:scale-[1.02] ${className}`}
      title="Top Mastered Concepts based on revision cadence"
    >
      {/* Left 3D Tail + Fold */}
      <svg
        className="absolute -left-[10px] top-0 pointer-events-none z-0"
        width="12"
        height="28"
        viewBox="0 0 12 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <polygon points="0,6 12,4 12,24 0,26 4,15" fill="#92400E" />
        <polygon points="12,0 12,4 8,4" fill="#713F12" />
      </svg>

      {/* Main 3D Elevated Ribbon */}
      <div
        className={`relative z-10 flex h-6 items-center gap-1.5 rounded-[2px] bg-gradient-to-r ${p.frontGradient} border-t border-b ${p.frontBorder} px-3 text-[10.5px] font-black uppercase tracking-wider text-amber-950 shadow-sm`}
        style={{
          boxShadow: p.frontShadow,
          textShadow: p.textShadow,
        }}
      >
        {/* Micro stitch lines */}
        <span
          className="absolute inset-x-1.5 top-[2px] border-t border-dashed border-amber-100/50 pointer-events-none opacity-50"
          aria-hidden="true"
        />
        <span
          className="absolute inset-x-1.5 bottom-[2px] border-b border-dashed border-amber-100/50 pointer-events-none opacity-50"
          aria-hidden="true"
        />

        {/* Embedded 3D crown pin */}
        <span
          className="relative -ml-1 flex h-4 w-4 items-center justify-center rounded-full bg-gradient-to-b from-amber-100 to-amber-300 border border-amber-200/90"
          style={{
            boxShadow: 'inset 0 1px 1px rgba(255,255,255,0.9), 0 1px 2px rgba(0,0,0,0.2)',
          }}
        >
          <Crown className="h-2.5 w-2.5 text-amber-900" />
        </span>

        <span className="font-extrabold tracking-wide">Top mastered concepts</span>

        <Sparkles className="h-3 w-3 text-amber-800" />
      </div>

      {/* Right 3D Tail + Fold */}
      <svg
        className="absolute -right-[10px] top-0 pointer-events-none z-0"
        width="12"
        height="28"
        viewBox="0 0 12 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <polygon points="0,4 12,6 8,15 12,26 0,24" fill="#92400E" />
        <polygon points="0,0 4,4 0,4" fill="#713F12" />
      </svg>
    </div>
  );
}

/**
 * 3D Crown Rank Badge:
 * A cohesive, unified 3D badge integrating the Crown / Medal emblem on the left
 * and the rank text on the right within a single metallic beveled plate.
 * Eliminates awkward detached ribbons and fits perfectly at top-left.
 */
export function CrownRankBadge3D({
  rank,
  label,
  size = 'sm',
  className = '',
}: {
  rank: number;
  label?: string;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}) {
  const tier: BadgeTier =
    rank === 1 ? 'gold' : rank === 2 ? 'silver' : rank === 3 ? 'bronze' : 'amethyst';
  const p = PALETTES[tier];

  const RankIcon =
    rank === 1 ? Crown : rank === 2 ? Award : rank === 3 ? Medal : Sparkles;

  const displayLabel = label ?? `RANK #${rank}`;

  const sizeClasses = {
    xs: {
      container: 'h-5 px-1.5 gap-1 text-[9.5px]',
      coin: 'h-3.5 w-3.5',
      icon: 'h-2 w-2',
    },
    sm: {
      container: 'h-6 px-2 gap-1.5 text-[10.5px]',
      coin: 'h-4 w-4',
      icon: 'h-2.5 w-2.5',
    },
    md: {
      container: 'h-7 px-2.5 gap-2 text-[11.5px]',
      coin: 'h-5 w-5',
      icon: 'h-3 w-3',
    },
  }[size];

  return (
    <div
      className={`group relative inline-flex items-center rounded-full bg-gradient-to-r ${p.frontGradient} border ${p.frontBorder} ${p.textColor} ${sizeClasses.container} select-none transition-transform duration-200 hover:scale-105 ${className}`}
      style={{
        boxShadow: p.frontShadow,
        textShadow: p.textShadow,
      }}
    >
      {/* Specular highlight rim across the top */}
      <span
        className="absolute inset-x-2 top-0.5 h-[38%] rounded-t-full bg-gradient-to-b from-white/50 to-transparent pointer-events-none"
        aria-hidden="true"
      />

      {/* 3D Convex Metallic Coin on the left */}
      <span
        className={`relative z-10 flex ${sizeClasses.coin} shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-white/60 via-white/20 to-black/20 border border-black/15 shadow-inner`}
      >
        <RankIcon className={`${sizeClasses.icon} ${p.iconColor}`} />
      </span>

      {/* Rank Typography */}
      <span className="relative z-10 font-black uppercase tracking-wider">
        {displayLabel}
      </span>
    </div>
  );
}

/**
 * 3D Diagonal Corner Ribbon Badge (Used only when appropriate space permits)
 */
export function CornerRibbonBadge({
  label = 'MASTERED',
  tier = 'gold',
}: {
  label?: string;
  tier?: BadgeTier;
}) {
  const p = PALETTES[tier];

  return (
    <div className="absolute top-0 right-0 h-14 w-14 overflow-hidden pointer-events-none z-20">
      <div
        className={`absolute top-2.5 -right-6 w-22 text-center py-0.5 text-[8.5px] font-black uppercase tracking-wider bg-gradient-to-r ${p.frontGradient} ${p.textColor} rotate-45 shadow-sm border-t border-b ${p.frontBorder}`}
        style={{
          boxShadow: p.frontShadow,
          textShadow: p.textShadow,
        }}
      >
        {label}
      </div>
    </div>
  );
}
