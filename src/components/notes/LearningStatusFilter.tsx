import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Filter } from 'lucide-react';
import type {
  LearningStatusFilterValue,
  LearningStatusOption,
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
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const activeOption = options.find((opt) => opt.value === value) ?? options[0];

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label="Learning Status filter"
        className={`inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 ${
          value !== 'all'
            ? 'border-accent/40 bg-accent/10 text-accent'
            : 'border-line bg-surface text-ink hover:bg-surface-2'
        }`}
      >
        <Filter className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{activeOption ? activeOption.label : 'Learning Status'}</span>
        {activeOption && (
          <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-xs text-muted">
            {activeOption.count}
          </span>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-muted transition-transform ${isOpen ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <ul
          role="listbox"
          aria-label="Learning Status options"
          className="absolute right-0 z-40 mt-1.5 max-h-72 w-56 overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-lg"
        >
          {options.map((option) => {
            const isSelected = option.value === value;
            return (
              <li key={option.value} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(option.value);
                    setIsOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors ${
                    isSelected
                      ? 'bg-accent/10 font-medium text-accent'
                      : 'text-ink hover:bg-surface-2'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <Check
                      className={`h-3.5 w-3.5 shrink-0 ${isSelected ? 'opacity-100' : 'opacity-0'}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{option.label}</span>
                  </span>
                  <span className="ml-2 shrink-0 text-xs text-muted">{option.count}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
