import type { KeyboardEvent, RefObject } from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { formatShortcutKeys, isMacPlatform } from '@/lib/keyboardShortcuts';

export interface NeuralFindBarProps {
  inputRef: RefObject<HTMLInputElement>;
  query: string;
  onQueryChange: (nextQuery: string) => void;
  activeMatchIndex: number;
  totalMatches: number;
  onPrevious: () => void;
  onNext: () => void;
  onClear: () => void;
}

export function NeuralFindBar({
  inputRef,
  query,
  onQueryChange,
  activeMatchIndex,
  totalMatches,
  onPrevious,
  onNext,
  onClear,
}: NeuralFindBarProps) {
  const hasQuery = query.length > 0;
  const hasMatches = totalMatches > 0;
  const isMac = isMacPlatform();
  const shortcutLabel = formatShortcutKeys(['mod', 'F'], isMac);

  const counterText = hasMatches
    ? `${activeMatchIndex + 1}/${totalMatches}`
    : '0/0';

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!hasMatches) return;
      if (e.shiftKey) {
        onPrevious();
      } else {
        onNext();
      }
      return;
    }

    if (e.key === 'Escape' && hasQuery) {
      e.preventDefault();
      e.stopPropagation();
      onClear();
    }
  };

  return (
    <div
      data-testid="neural-find-bar"
      className="flex h-8 min-w-0 flex-1 sm:flex-none sm:w-[270px] md:w-[320px] items-center gap-1.5 rounded-lg border border-white/30 bg-white/95 dark:bg-surface/95 px-2.5 text-xs text-ink shadow-sm transition focus-within:border-white focus-within:ring-2 focus-within:ring-white/40"
    >
      <Search
        className="h-3.5 w-3.5 shrink-0 text-muted"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Find in note..."
        aria-label="Find in note"
        data-testid="neural-find-input"
        spellCheck={false}
        autoComplete="off"
        className="min-w-0 flex-1 bg-transparent text-xs text-ink placeholder:text-muted/75 outline-none"
      />

      {!hasQuery ? (
        <kbd
          aria-hidden="true"
          className="hidden sm:inline-flex shrink-0 items-center rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted"
        >
          {shortcutLabel}
        </kbd>
      ) : (
        <div className="flex shrink-0 items-center gap-0.5">
          <span
            data-testid="neural-find-counter"
            aria-live="polite"
            className={`px-1 font-mono text-[11px] tabular-nums ${
              hasMatches ? 'text-muted' : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {counterText}
          </span>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onPrevious}
            disabled={!hasMatches}
            title="Previous match (Shift+Enter)"
            aria-label="Previous match"
            data-testid="neural-find-prev"
            className="rounded p-0.5 text-muted transition hover:bg-surface-2 hover:text-ink disabled:pointer-events-none disabled:opacity-35"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onNext}
            disabled={!hasMatches}
            title="Next match (Enter)"
            aria-label="Next match"
            data-testid="neural-find-next"
            className="rounded p-0.5 text-muted transition hover:bg-surface-2 hover:text-ink disabled:pointer-events-none disabled:opacity-35"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onClear}
            title="Clear search (Esc)"
            aria-label="Clear search"
            data-testid="neural-find-clear"
            className="rounded p-0.5 text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
