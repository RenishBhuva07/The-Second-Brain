import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface PinInputProps {
  value: string;
  onChange: (val: string) => void;
  onComplete?: (pin: string) => void;
  disabled?: boolean;
  hasError?: boolean;
  autoFocus?: boolean;
  mask?: boolean;
  showToggle?: boolean;
}

/**
 * Premium 6-digit PIN input with visible masking dots, instant digit preview, and show/hide toggle.
 * Backed by a single accessible input with native numeric keyboard on mobile.
 */
export function PinInput({
  value,
  onChange,
  onComplete,
  disabled = false,
  hasError = false,
  autoFocus = true,
  mask = true,
  showToggle = true,
}: PinInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [isMasked, setIsMasked] = useState(mask);
  const [lastEnteredIndex, setLastEnteredIndex] = useState<number | null>(null);
  const previewTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setIsMasked(mask);
  }, [mask]);

  useEffect(() => {
    if (autoFocus && inputRef.current && !disabled) {
      inputRef.current.focus();
    }
  }, [autoFocus, disabled]);

  useEffect(() => {
    return () => {
      if (previewTimerRef.current) {
        clearTimeout(previewTimerRef.current);
      }
    };
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled) return;
    const raw = e.target.value;
    const digitsOnly = raw.replace(/\D/g, '').slice(0, 6);

    // If a single digit was added, briefly preview it (like mobile/OS PIN input)
    if (digitsOnly.length === value.length + 1) {
      const newIdx = digitsOnly.length - 1;
      setLastEnteredIndex(newIdx);
      if (previewTimerRef.current) clearTimeout(previewTimerRef.current);
      previewTimerRef.current = setTimeout(() => {
        setLastEnteredIndex(null);
      }, 650);
    } else {
      setLastEnteredIndex(null);
    }

    onChange(digitsOnly);

    if (digitsOnly.length === 6 && onComplete && digitsOnly !== value) {
      onComplete(digitsOnly);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      setLastEnteredIndex(null);
    }
  };

  const handleContainerClick = () => {
    if (!disabled && inputRef.current) {
      inputRef.current.focus();
    }
  };

  return (
    <div className="relative flex max-w-full flex-col items-center justify-center sm:inline-flex sm:flex-row">
      <div
        onClick={handleContainerClick}
        className={`relative flex max-w-full items-center justify-center gap-1.5 sm:gap-2.5 py-1 cursor-pointer select-none ${
          hasError ? 'animate-shake' : ''
        }`}
      >
        {/* Hidden native input backing the visually separated boxes */}
        <input
          ref={inputRef}
          type={isMasked ? 'password' : 'text'}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onFocus={() => setIsFocused(true)}
          onBlur={() => {
            setIsFocused(false);
            setLastEnteredIndex(null);
          }}
          disabled={disabled}
          autoFocus={autoFocus}
          autoComplete="one-time-code"
          className="absolute inset-0 h-full w-full text-base opacity-0 cursor-pointer pointer-events-auto"
          aria-label="6-digit PIN"
        />

        {/* 6 Visually separated boxes */}
        {Array.from({ length: 6 }).map((_, index) => {
          const isFilled = index < value.length;
          const isCurrent = isFocused && index === Math.min(value.length, 5);
          const showDigit = isFilled && (!isMasked || lastEnteredIndex === index);

          return (
            <div
              key={index}
              className={`flex aspect-square h-[clamp(2.25rem,11vw,3rem)] w-[clamp(2.25rem,11vw,3rem)] sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-xl border transition-all duration-200 ${
                hasError
                  ? 'border-danger bg-danger/5 text-danger'
                  : isCurrent
                  ? 'border-accent bg-surface shadow-sm ring-2 ring-accent/20'
                  : isFilled
                  ? 'border-line bg-surface'
                  : 'border-line bg-surface-2/50'
              }`}
            >
              {isFilled ? (
                showDigit ? (
                  <span className="text-xl sm:text-2xl font-bold font-mono text-ink select-none animate-fade-up">
                    {value[index]}
                  </span>
                ) : (
                  <span className="h-2.5 w-2.5 rounded-full bg-ink transition-transform duration-150 scale-100" />
                )
              ) : isCurrent ? (
                <span className="h-4 w-0.5 animate-pulse bg-accent" />
              ) : null}
            </div>
          );
        })}
      </div>

      {showToggle && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            e.stopPropagation();
            setIsMasked((prev) => !prev);
            inputRef.current?.focus();
          }}
          disabled={disabled}
          tabIndex={-1}
          className="mt-2 sm:mt-0 sm:absolute sm:-right-11 sm:top-1/2 sm:-translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer disabled:opacity-40"
          title={isMasked ? 'Show entered PIN numbers' : 'Hide PIN numbers'}
          aria-label={isMasked ? 'Show entered PIN numbers' : 'Hide PIN numbers'}
        >
          {isMasked ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
        </button>
      )}
    </div>
  );
}
