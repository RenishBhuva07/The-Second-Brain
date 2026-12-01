import React from 'react';
import { Brain, Sparkles } from 'lucide-react';

export interface RevisionBadgeProps {
  count: number;
  size?: 'xs' | 'sm' | 'md';
  variant?: 'neural' | 'pill' | 'minimal';
  showLabel?: boolean;
  className?: string;
  onClick?: () => void;
}

/**
 * Universal 3D Revision Badge for "The Second Brain".
 * Features physical 3D convex depth, specular lighting, and brain revision telemetry.
 */
export function RevisionBadge({
  count,
  size = 'sm',
  variant = 'neural',
  showLabel = true,
  className = '',
  onClick,
}: RevisionBadgeProps) {
  if (count <= 0 && variant !== 'neural') {
    return null;
  }

  const isMastered = count >= 5;
  const isReinforced = count >= 3;
  const isActiveRecall = count >= 1;

  // Size configurations
  const sizeClasses = {
    xs: {
      container: 'px-2 py-0.5 text-[10px] gap-1',
      icon: 'h-2.5 w-2.5',
      shadow: '0 2px 4px -1px',
    },
    sm: {
      container: 'px-2.5 py-1 text-[11px] gap-1.5',
      icon: 'h-3 w-3',
      shadow: '0 2px 6px -1px',
    },
    md: {
      container: 'px-3 py-1.5 text-xs gap-2',
      icon: 'h-3.5 w-3.5',
      shadow: '0 3px 8px -2px',
    },
  }[size];

  // 3D Color & Lighting Styles
  let bgGradient =
    'from-slate-100 via-slate-200 to-slate-300 dark:from-slate-800 dark:via-slate-850 dark:to-slate-900';
  let border = 'border-slate-300/80 dark:border-slate-700/80';
  let textColor = 'text-slate-700 dark:text-slate-300';
  let iconColor = 'text-slate-500';
  let boxShadow =
    '0 2px 5px -1px rgba(0,0,0,0.1), inset 0 1px 0.5px rgba(255,255,255,0.8), inset 0 -1.5px 1.5px rgba(0,0,0,0.15)';
  let labelText = `${count} ${count === 1 ? 'rev' : 'revs'}`;
  let tooltip = `${count} ${count === 1 ? 'revision' : 'revisions'} completed`;

  if (isMastered) {
    // 3D Gilded Synaptic Master
    bgGradient =
      'from-amber-400 via-amber-500 to-amber-600 dark:from-amber-500 dark:via-amber-600 dark:to-amber-700';
    border = 'border-amber-200/90 dark:border-amber-400/80';
    textColor = 'text-amber-950 font-black';
    iconColor = 'text-amber-950';
    boxShadow =
      '0 3px 8px -1px rgba(217, 119, 6, 0.4), inset 0 1px 0.5px rgba(255, 255, 255, 0.85), inset 0 -1.5px 2px rgba(146, 64, 14, 0.45)';
    labelText = `${count} ${count === 1 ? 'rev' : 'revs'}`;
    tooltip = `Mastered concept · ${count} revision ${count === 1 ? 'session' : 'sessions'} logged`;
  } else if (isReinforced) {
    // 3D Emerald Reinforced Retention
    bgGradient =
      'from-emerald-400 via-emerald-500 to-teal-600 dark:from-emerald-500 dark:via-emerald-600 dark:to-teal-700';
    border = 'border-emerald-200/80 dark:border-emerald-400/70';
    textColor = 'text-white font-black';
    iconColor = 'text-emerald-100';
    boxShadow =
      '0 3px 8px -1px rgba(16, 185, 129, 0.35), inset 0 1px 0.5px rgba(255, 255, 255, 0.75), inset 0 -1.5px 2px rgba(6, 78, 59, 0.45)';
    labelText = `${count} ${count === 1 ? 'rev' : 'revs'}`;
    tooltip = `High retention · ${count} revision ${count === 1 ? 'session' : 'sessions'} logged`;
  } else if (isActiveRecall) {
    // 3D Violet Active Recall
    bgGradient =
      'from-violet-500 via-purple-600 to-indigo-700 dark:from-violet-600 dark:via-purple-700 dark:to-indigo-800';
    border = 'border-purple-300/80 dark:border-purple-400/60';
    textColor = 'text-white font-extrabold';
    iconColor = 'text-purple-100';
    boxShadow =
      '0 3px 8px -1px rgba(124, 58, 237, 0.4), inset 0 1px 0.5px rgba(255, 255, 255, 0.75), inset 0 -1.5px 2px rgba(76, 29, 149, 0.45)';
    labelText = `${count} ${count === 1 ? 'rev' : 'revs'}`;
    tooltip = `Revised · ${count} revision ${count === 1 ? 'session' : 'sessions'} logged`;
  }

  if (variant === 'minimal') {
    return (
      <span
        title={tooltip}
        onClick={onClick}
        className={`inline-flex items-center gap-1 font-semibold text-accent ${className}`}
      >
        <Brain className={sizeClasses.icon} aria-hidden="true" />
        <span>{count}</span>
      </span>
    );
  }

  return (
    <span
      title={tooltip}
      onClick={onClick}
      className={`group relative inline-flex items-center rounded-full border bg-gradient-to-b ${bgGradient} ${border} ${textColor} ${sizeClasses.container} select-none transition-all duration-200 hover:scale-105 active:scale-95 ${
        onClick ? 'cursor-pointer' : ''
      } ${className}`}
      style={{
        boxShadow,
      }}
    >
      {/* Specular glass reflection bar across the upper half */}
      <span
        className="absolute inset-x-1.5 top-0.5 h-[38%] rounded-t-full bg-gradient-to-b from-white/45 to-transparent pointer-events-none"
        aria-hidden="true"
      />

      <Brain
        className={`relative z-10 shrink-0 ${sizeClasses.icon} ${iconColor} drop-shadow-[0_1px_1px_rgba(0,0,0,0.2)]`}
        aria-hidden="true"
      />

      {showLabel ? (
        <span className="relative z-10 tracking-tight font-black drop-shadow-[0_1px_1px_rgba(0,0,0,0.3)]">
          {labelText}
        </span>
      ) : (
        <span className="relative z-10 font-black drop-shadow-[0_1px_1px_rgba(0,0,0,0.3)]">
          {count}
        </span>
      )}

      {isMastered && (
        <Sparkles
          className="relative z-10 h-2.5 w-2.5 text-amber-200 shrink-0 drop-shadow-xs"
          aria-hidden="true"
        />
      )}
    </span>
  );
}
