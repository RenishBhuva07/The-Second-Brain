import { useId, useRef, type KeyboardEvent } from 'react';
import type { ChartYScale } from './chartUtils';

export interface ChartScaleToggleProps {
  value: ChartYScale;
  isLogDisabled: boolean;
  disabledReason?: string;
  onChange: (nextScale: ChartYScale) => void;
  showReset?: boolean;
  onReset?: () => void;
}

export function ChartScaleToggle({
  value,
  isLogDisabled,
  disabledReason,
  onChange,
  showReset = false,
  onReset,
}: ChartScaleToggleProps) {
  const reasonId = useId();
  const linearRef = useRef<HTMLButtonElement | null>(null);
  const logRef = useRef<HTMLButtonElement | null>(null);

  const effectiveValue: ChartYScale = isLogDisabled ? 'linear' : value;

  const handleRadioKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (
      event.key !== 'ArrowLeft' &&
      event.key !== 'ArrowUp' &&
      event.key !== 'ArrowRight' &&
      event.key !== 'ArrowDown'
    ) {
      return;
    }

    event.preventDefault();

    if (isLogDisabled) {
      linearRef.current?.focus();
      return;
    }

    const nextScale: ChartYScale = effectiveValue === 'linear' ? 'log' : 'linear';
    onChange(nextScale);
    if (nextScale === 'linear') {
      linearRef.current?.focus();
    } else {
      logRef.current?.focus();
    }
  };

  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <div className="flex flex-wrap items-center gap-2">
        <div
          role="radiogroup"
          aria-label="Y-axis scale"
          aria-describedby={isLogDisabled && disabledReason ? reasonId : undefined}
          className="inline-flex rounded-xl border border-line bg-surface-2 p-0.5"
        >
          <button
            ref={linearRef}
            type="button"
            role="radio"
            aria-checked={effectiveValue === 'linear'}
            tabIndex={effectiveValue === 'linear' ? 0 : -1}
            onClick={() => onChange('linear')}
            onKeyDown={handleRadioKeyDown}
            className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface ${
              effectiveValue === 'linear'
                ? 'bg-accent text-canvas shadow-soft'
                : 'text-muted hover:text-ink'
            }`}
          >
            Linear
          </button>
          <button
            ref={logRef}
            type="button"
            role="radio"
            aria-checked={effectiveValue === 'log'}
            tabIndex={!isLogDisabled && effectiveValue === 'log' ? 0 : -1}
            disabled={isLogDisabled}
            aria-disabled={isLogDisabled}
            title={isLogDisabled ? disabledReason : undefined}
            onClick={() => {
              if (!isLogDisabled) onChange('log');
            }}
            onKeyDown={handleRadioKeyDown}
            className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface ${
              isLogDisabled
                ? 'cursor-not-allowed text-muted/45'
                : effectiveValue === 'log'
                  ? 'bg-accent text-canvas shadow-soft'
                  : 'text-muted hover:text-ink'
            }`}
          >
            Logarithmic
          </button>
        </div>

        {showReset && onReset && (
          <button
            type="button"
            onClick={onReset}
            className="min-h-[32px] rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:border-accent/40 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface"
          >
            Reset view
          </button>
        )}
      </div>

      {isLogDisabled && disabledReason && (
        <p id={reasonId} className="text-xs text-muted">
          {disabledReason}
        </p>
      )}
    </div>
  );
}
