import { useId } from 'react';
import { motion } from 'framer-motion';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  fullWidthOnMobile?: boolean;
}

export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  fullWidthOnMobile = false,
}: SegmentedControlProps<T>) {
  const indicatorId = useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={
        fullWidthOnMobile
          ? 'grid w-full grid-cols-3 rounded-xl bg-surface-2 p-1 sm:inline-flex sm:w-auto sm:flex-wrap'
          : 'inline-flex flex-wrap rounded-xl bg-surface-2 p-1'
      }
    >
      {options.map((option) => {
        const isActive = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={isActive}
            onClick={() => onChange(option.value)}
            className={`relative rounded-lg font-medium transition-colors ${
              fullWidthOnMobile
                ? 'min-w-0 px-1.5 py-1.5 text-center text-[11px] whitespace-nowrap min-[360px]:px-2 min-[360px]:text-xs sm:px-3.5 sm:text-sm'
                : 'px-3.5 py-1.5 text-sm'
            } ${
              isActive ? 'text-canvas' : 'text-muted hover:text-ink'
            }`}
          >
            {isActive && (
              <motion.span
                layoutId={indicatorId}
                className="absolute inset-0 rounded-lg bg-accent shadow-soft"
                transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              />
            )}
            <span className="relative">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
