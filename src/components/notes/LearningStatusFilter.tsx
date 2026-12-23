import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Check, ChevronDown, Filter } from 'lucide-react';
import {
  getLearningStatusLabel,
  type LearningStatusFilterValue,
  type LearningStatusOption,
} from '@/lib/learningStatus';

interface LearningStatusFilterProps {
  value: LearningStatusFilterValue;
  options: LearningStatusOption[];
  onChange: (value: LearningStatusFilterValue) => void;
  className?: string;
}

export function LearningStatusFilter({
  value,
  options,
  onChange,
  className = '',
}: LearningStatusFilterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState<number>(-1);
  const [menuAlign, setMenuAlign] = useState<'left' | 'right'>('left');
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const updateMenuAlignment = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === 'undefined') return;
    const rect = trigger.getBoundingClientRect();
    const menuWidth = Math.min(256, window.innerWidth - 32);
    if (rect.left + menuWidth > window.innerWidth - 16 && rect.right - menuWidth >= 16) {
      setMenuAlign('right');
    } else {
      setMenuAlign('left');
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updateMenuAlignment();
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('resize', updateMenuAlignment);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', updateMenuAlignment);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, updateMenuAlignment]);

  useEffect(() => {
    if (isOpen && focusedIndex >= 0) {
      optionRefs.current[focusedIndex]?.focus();
    }
  }, [isOpen, focusedIndex]);

  const activeOption = options.find((opt) => opt.value === value);
  const displayLabel = activeOption?.label ?? getLearningStatusLabel(value);
  const displayCount = activeOption?.count;

  const openMenu = (initialIndex?: number) => {
    updateMenuAlignment();
    const selectedIdx = options.findIndex((opt) => opt.value === value);
    setFocusedIndex(initialIndex ?? (selectedIdx >= 0 ? selectedIdx : 0));
    setIsOpen(true);
  };

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      openMenu(event.key === 'ArrowUp' ? Math.max(0, options.length - 1) : 0);
    }
  };

  const handleListKeyDown = (event: ReactKeyboardEvent<HTMLUListElement>) => {
    if (options.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setFocusedIndex((prev) => (prev + 1) % options.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setFocusedIndex((prev) => (prev - 1 + options.length) % options.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      setFocusedIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setFocusedIndex(options.length - 1);
    }
  };

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => (isOpen ? setIsOpen(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label="Learning Status filter"
        className={`inline-flex h-9 w-[196px] sm:w-[216px] items-center justify-between gap-2 rounded-lg border px-3 text-sm font-medium transition-colors touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
          value !== 'all'
            ? 'border-accent/40 bg-accent/10 text-accent'
            : 'border-line bg-surface text-ink hover:bg-surface-2'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Filter className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{displayLabel}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {typeof displayCount === 'number' && (
            <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-xs tabular-nums text-muted">
              {displayCount}
            </span>
          )}
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </span>
      </button>

      {isOpen && (
        <ul
          role="listbox"
          aria-label="Learning Status options"
          onKeyDown={handleListKeyDown}
          className={`absolute z-40 mt-1.5 max-h-80 w-64 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-lg ${
            menuAlign === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {options.map((option, index) => {
            const isSelected = option.value === value;
            return (
              <li key={option.value} role="option" aria-selected={isSelected}>
                <button
                  ref={(el) => {
                    optionRefs.current[index] = el;
                  }}
                  type="button"
                  onClick={() => {
                    onChange(option.value);
                    setIsOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className={`flex min-h-[36px] w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
                    isSelected
                      ? 'bg-accent/10 font-medium text-accent'
                      : 'text-ink hover:bg-surface-2'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Check
                      className={`h-3.5 w-3.5 shrink-0 ${isSelected ? 'opacity-100' : 'opacity-0'}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{option.label}</span>
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-muted">
                    {option.count}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
