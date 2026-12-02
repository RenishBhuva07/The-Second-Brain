import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Plus, Sparkles, X } from 'lucide-react';
import {
  findNearMatchSubcategories,
  getSubcategoryKey,
  normalizeSubcategory,
  type SubcategorySuggestion,
} from '@/lib/classification';

export interface SubcategoryComboboxProps {
  categoryTitle: string;
  value: string;
  onChange: (value: string) => void;
  suggestions: SubcategorySuggestion[];
  notice?: string | null;
  onDismissNotice?: () => void;
}

type ComboboxOption =
  | { kind: 'suggestion'; suggestion: SubcategorySuggestion }
  | { kind: 'create'; label: string };

export function SubcategoryCombobox({
  categoryTitle,
  value,
  onChange,
  suggestions,
  notice,
  onDismissNotice,
}: SubcategoryComboboxProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();
  const inputId = useId();

  const normalizedInput = normalizeSubcategory(value) ?? '';
  const inputKey = normalizedInput ? getSubcategoryKey(normalizedInput) : '';

  const exactMatch = useMemo(
    () => (inputKey ? suggestions.find((s) => s.key === inputKey) : undefined),
    [suggestions, inputKey]
  );

  const filteredSuggestions = useMemo(() => {
    if (!inputKey) return suggestions;
    return suggestions.filter((s) => s.key.includes(inputKey));
  }, [suggestions, inputKey]);

  const nearMatches = useMemo(() => {
    if (!normalizedInput || exactMatch) return [];
    return findNearMatchSubcategories(normalizedInput, suggestions);
  }, [normalizedInput, exactMatch, suggestions]);

  const canCreateNew = Boolean(normalizedInput) && !exactMatch;

  const options = useMemo<ComboboxOption[]>(() => {
    const items: ComboboxOption[] = filteredSuggestions.map((suggestion) => ({
      kind: 'suggestion',
      suggestion,
    }));
    if (canCreateNew) {
      items.push({ kind: 'create', label: normalizedInput });
    }
    return items;
  }, [filteredSuggestions, canCreateNew, normalizedInput]);

  useEffect(() => {
    if (!isOpen) return;
    function handleOutsidePointer(event: MouseEvent | TouchEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('pointerdown', handleOutsidePointer);
    return () => document.removeEventListener('pointerdown', handleOutsidePointer);
  }, [isOpen]);

  const activeOptionId =
    isOpen && focusedIndex >= 0 && focusedIndex < options.length
      ? `${listboxId}-opt-${focusedIndex}`
      : undefined;

  const selectValue = (next: string) => {
    onChange(next);
    if (onDismissNotice) onDismissNotice();
    setIsOpen(false);
    setFocusedIndex(-1);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        setIsOpen(true);
        setFocusedIndex(options.length > 0 ? 0 : -1);
      }
      return;
    }

    switch (event.key) {
      case 'ArrowDown': {
        if (options.length === 0) return;
        event.preventDefault();
        const nextIndex = (focusedIndex + 1) % options.length;
        setFocusedIndex(nextIndex);
        const optionEls = listRef.current?.querySelectorAll('[role="option"]');
        optionEls?.[nextIndex]?.scrollIntoView({ block: 'nearest' });
        break;
      }
      case 'ArrowUp': {
        if (options.length === 0) return;
        event.preventDefault();
        const prevIndex = (focusedIndex - 1 + options.length) % options.length;
        setFocusedIndex(prevIndex);
        const optionEls = listRef.current?.querySelectorAll('[role="option"]');
        optionEls?.[prevIndex]?.scrollIntoView({ block: 'nearest' });
        break;
      }
      case 'Enter': {
        if (focusedIndex >= 0 && focusedIndex < options.length) {
          event.preventDefault();
          const opt = options[focusedIndex];
          selectValue(opt.kind === 'suggestion' ? opt.suggestion.label : opt.label);
        } else if (exactMatch) {
          event.preventDefault();
          selectValue(exactMatch.label);
        } else if (canCreateNew) {
          event.preventDefault();
          selectValue(normalizedInput);
        }
        break;
      }
      case 'Escape': {
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
        setFocusedIndex(-1);
        break;
      }
      case 'Tab': {
        setIsOpen(false);
        setFocusedIndex(-1);
        break;
      }
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor={inputId}
        className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1"
      >
        Subcategory
      </label>

      <div className="relative flex items-center">
        <input
          id={inputId}
          ref={inputRef}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-activedescendant={activeOptionId}
          aria-label={`Subcategory for ${categoryTitle}`}
          value={value}
          onFocus={() => {
            setIsOpen(true);
            setFocusedIndex(-1);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            if (onDismissNotice) onDismissNotice();
            if (!isOpen) setIsOpen(true);
            setFocusedIndex(-1);
          }}
          onKeyDown={handleKeyDown}
          placeholder={`Search or create ${categoryTitle} subtopic...`}
          autoComplete="off"
          className="w-full rounded-lg border border-line bg-surface py-1.5 pl-3 pr-14 text-xs text-ink outline-none transition focus:border-accent"
        />

        <div className="absolute right-1.5 flex items-center gap-0.5">
          {value.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                if (onDismissNotice) onDismissNotice();
                inputRef.current?.focus();
              }}
              className="rounded p-1 text-muted hover:bg-surface-2 hover:text-ink transition"
              aria-label="Clear subcategory"
              title="Clear subcategory"
            >
              <X className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              setIsOpen((prev) => !prev);
              inputRef.current?.focus();
            }}
            className="rounded p-1 text-muted hover:bg-surface-2 hover:text-ink transition"
            aria-label={isOpen ? 'Hide subcategory suggestions' : 'Show subcategory suggestions'}
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-150 ${isOpen ? 'rotate-180 text-accent' : ''}`}
            />
          </button>
        </div>
      </div>

      {notice && (
        <p className="mt-1 flex items-center justify-between gap-2 text-[11px] text-amber-600 dark:text-amber-400">
          <span>{notice}</span>
          {onDismissNotice && (
            <button
              type="button"
              onClick={onDismissNotice}
              className="shrink-0 font-medium underline hover:opacity-80"
            >
              Dismiss
            </button>
          )}
        </p>
      )}

      {nearMatches.length > 0 && (
        <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-muted">
          <span>Similar existing:</span>
          {nearMatches.map((match) => (
            <button
              key={match.key}
              type="button"
              onClick={() => selectValue(match.label)}
              className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-ink hover:border-accent/50 hover:text-accent transition"
            >
              <span>{match.label}</span>
              {match.count > 0 && <span className="text-muted">({match.count})</span>}
            </button>
          ))}
        </div>
      )}

      {isOpen && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={`${categoryTitle} subcategory suggestions`}
          ref={listRef}
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 max-h-56 overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-lift"
        >
          {filteredSuggestions.length === 0 && !canCreateNew ? (
            <div className="px-3 py-2 text-xs text-muted">
              No matching subcategories. Type to create a new one.
            </div>
          ) : (
            options.map((opt, idx) => {
              const isFocused = idx === focusedIndex;
              const optionId = `${listboxId}-opt-${idx}`;

              if (opt.kind === 'create') {
                return (
                  <button
                    key={`create:${opt.label}`}
                    id={optionId}
                    type="button"
                    role="option"
                    aria-selected={false}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setFocusedIndex(idx)}
                    onClick={() => selectValue(opt.label)}
                    className={`mt-0.5 flex w-full items-center justify-between gap-2 rounded-lg border-t border-line/70 px-2.5 py-1.5 text-left text-xs transition ${
                      isFocused
                        ? 'bg-accent/15 text-accent font-semibold'
                        : 'text-accent hover:bg-accent/10 font-medium'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <Plus className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">Create &ldquo;{opt.label}&rdquo;</span>
                    </span>
                    <span className="shrink-0 rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold">
                      New
                    </span>
                  </button>
                );
              }

              const { suggestion } = opt;
              const isSelected = suggestion.key === inputKey;

              return (
                <button
                  key={suggestion.key}
                  id={optionId}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setFocusedIndex(idx)}
                  onClick={() => selectValue(suggestion.label)}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                    isSelected
                      ? 'bg-accent/12 font-semibold text-ink'
                      : isFocused
                        ? 'bg-surface-2 text-ink'
                        : 'text-ink hover:bg-surface-2'
                  }`}
                >
                  <span className="flex items-center gap-1.5 truncate">
                    {isSelected ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-accent" />
                    ) : suggestion.isCurated && suggestion.count === 0 ? (
                      <Sparkles className="h-3 w-3 shrink-0 text-muted" />
                    ) : null}
                    <span className="truncate">{suggestion.label}</span>
                  </span>
                  <span className="shrink-0 flex items-center gap-1.5">
                    {suggestion.count > 0 ? (
                      <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] font-medium text-muted">
                        {suggestion.count} {suggestion.count === 1 ? 'note' : 'notes'}
                      </span>
                    ) : (
                      <span className="text-[10px] text-muted">Recommended</span>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
