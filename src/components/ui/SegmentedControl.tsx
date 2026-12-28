import { useId } from 'react';
import { motion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
  activeClassName?: string;
  activeTextClassName?: string;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  fullWidthOnMobile?: boolean;
  fullWidth?: boolean;
}

export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  fullWidthOnMobile = false,
  fullWidth = false,
}: SegmentedControlProps<T>) {
  const indicatorId = useId();
  const containerClass = fullWidth
    ? 'grid w-full grid-cols-3 rounded-xl bg-surface-2 p-1'
    : fullWidthOnMobile
      ? 'grid w-full grid-cols-3 rounded-xl bg-surface-2 p-1 sm:inline-flex sm:w-auto sm:flex-wrap'
      : 'inline-flex flex-wrap rounded-xl bg-surface-2 p-1';
  const useGridSizing = fullWidth || fullWidthOnMobile;

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={containerClass}
    >
      {options.map((option, idx) => {
        const isActive = option.value === value;
        const Icon = option.icon;
        const activeTextClass = option.activeTextClassName ?? 'text-canvas';
        const activeBgClass = option.activeClassName ?? 'bg-accent shadow-soft';
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={isActive}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                e.preventDefault();
                const next = options[(idx + 1) % options.length];
                if (next) onChange(next.value);
              } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                e.preventDefault();
                const prev = options[(idx - 1 + options.length) % options.length];
                if (prev) onChange(prev.value);
              }
            }}
            className={`relative rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
              useGridSizing
                ? 'min-w-0 px-1.5 py-1.5 text-center text-[11px] whitespace-nowrap min-[360px]:px-2 min-[360px]:text-xs sm:px-3.5 sm:text-sm'
                : 'px-3.5 py-1.5 text-sm'
            } ${
              isActive ? activeTextClass : 'text-muted hover:text-ink'
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={indicatorId}
                className={`absolute inset-0 rounded-lg ${activeBgClass}`}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative inline-flex items-center justify-center gap-1.5">
              {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              <span>{option.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
