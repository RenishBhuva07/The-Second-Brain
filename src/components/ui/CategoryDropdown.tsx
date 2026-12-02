import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, ChevronUp, Layers } from 'lucide-react';
import type { Category, Topic } from '@/types/content';

export interface CategoryDropdownProps {
  value: string;
  onChange: (categorySlug: string) => void;
  categories: Category[];
  topics?: Topic[];
  ariaLabel?: string;
  className?: string;
}

export function CategoryDropdown({
  value,
  onChange,
  categories,
  topics,
  ariaLabel = 'Filter by category',
  className = '',
}: CategoryDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const [focusedIndex, setFocusedIndex] = useState(-1);

  // Advanced scroll edge indicators state
  const [canScrollUp, setCanScrollUp] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);

  // Calculate note counts per category
  const { topicCounts, totalTopicsCount } = useMemo(() => {
    if (!topics) return { topicCounts: null, totalTopicsCount: null };
    const counts = new Map<string, number>();
    let total = 0;
    for (const topic of topics) {
      if (topic.meta.isArchived) continue;
      total += 1;
      const cat = topic.meta.category;
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return { topicCounts: counts, totalTopicsCount: total };
  }, [topics]);

  // Options list: "all" + all category items
  const options = useMemo(() => {
    return [
      {
        slug: 'all',
        title: 'All categories',
        icon: Layers,
        accent: undefined,
        count: totalTopicsCount,
      },
      ...categories.map((c) => ({
        slug: c.slug,
        title: c.title,
        icon: c.icon,
        accent: c.accent,
        count: topicCounts?.get(c.slug) ?? 0,
      })),
    ];
  }, [categories, totalTopicsCount, topicCounts]);

  // Selected option
  const selectedOption = useMemo(() => {
    return options.find((opt) => opt.slug === value) || options[0];
  }, [options, value]);

  // Check scroll position to determine if list can scroll up or down
  const checkScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    setCanScrollUp(scrollTop > 4);
    setCanScrollDown(scrollTop + clientHeight < scrollHeight - 4);
  }, []);

  // Update scroll detection whenever dropdown opens or options render
  useEffect(() => {
    if (!isOpen) return;

    // Small delay to allow framer-motion DOM mount and measurement
    const timer = setTimeout(() => {
      checkScroll();
      // Scroll active item into view if selected
      const activeEl = listRef.current?.querySelector('[aria-selected="true"]');
      if (activeEl) {
        activeEl.scrollIntoView({ block: 'nearest' });
        checkScroll();
      }
    }, 30);

    return () => clearTimeout(timer);
  }, [isOpen, checkScroll]);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: MouseEvent | TouchEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    document.addEventListener('pointerdown', handleClickOutside);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
    };
  }, [isOpen]);

  // Handle keyboard navigation
  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (!isOpen) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        setIsOpen(true);
        const currentIndex = options.findIndex((opt) => opt.slug === value);
        setFocusedIndex(currentIndex >= 0 ? currentIndex : 0);
      }
      return;
    }

    switch (event.key) {
      case 'ArrowDown': {
        event.preventDefault();
        const nextIndex = (focusedIndex + 1) % options.length;
        setFocusedIndex(nextIndex);
        const itemEl = listRef.current?.querySelectorAll('[role="option"]')[nextIndex];
        itemEl?.scrollIntoView({ block: 'nearest' });
        setTimeout(checkScroll, 10);
        break;
      }
      case 'ArrowUp': {
        event.preventDefault();
        const prevIndex = (focusedIndex - 1 + options.length) % options.length;
        setFocusedIndex(prevIndex);
        const itemEl = listRef.current?.querySelectorAll('[role="option"]')[prevIndex];
        itemEl?.scrollIntoView({ block: 'nearest' });
        setTimeout(checkScroll, 10);
        break;
      }
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (focusedIndex >= 0 && focusedIndex < options.length) {
          onChange(options[focusedIndex].slug);
          setIsOpen(false);
        }
        break;
      case 'Escape':
        event.preventDefault();
        setIsOpen(false);
        break;
      case 'Tab':
        setIsOpen(false);
        break;
    }
  };

  const scrollUp = () => {
    if (listRef.current) {
      listRef.current.scrollBy({ top: -110, behavior: 'smooth' });
    }
  };

  const scrollDown = () => {
    if (listRef.current) {
      listRef.current.scrollBy({ top: 110, behavior: 'smooth' });
    }
  };

  const SelectedIcon = selectedOption.icon;

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      {/* Trigger Button */}
      <button
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        onClick={() => {
          setIsOpen((prev) => !prev);
          const currentIndex = options.findIndex((opt) => opt.slug === value);
          setFocusedIndex(currentIndex >= 0 ? currentIndex : 0);
        }}
        onKeyDown={handleKeyDown}
        className={`group flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm font-medium text-ink shadow-soft outline-none transition-all duration-150 hover:border-accent/40 hover:bg-surface-2/60 focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/20 ${
          isOpen ? 'border-accent/50 ring-2 ring-accent/15' : ''
        }`}
      >
        <span className="flex items-center gap-2.5 truncate">
          <span
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md"
            style={{
              backgroundColor: selectedOption.accent ? `${selectedOption.accent}1A` : 'var(--color-surface-2)',
              color: selectedOption.accent || 'inherit',
            }}
          >
            <SelectedIcon className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <span className="truncate">{selectedOption.title}</span>
          {selectedOption.count !== null && (
            <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-xs font-medium text-muted">
              {selectedOption.count}
            </span>
          )}
        </span>

        <ChevronDown
          className={`h-4 w-4 shrink-0 text-muted transition-transform duration-200 group-hover:text-ink ${
            isOpen ? 'rotate-180 text-accent' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {/* Dropdown Popover */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            className="absolute left-0 top-[calc(100%+6px)] z-50 min-w-[230px] max-w-xs rounded-2xl border border-line bg-surface shadow-lift backdrop-blur-md overflow-hidden"
          >
            {/* Top Overflow Indicator & Gradient Mask */}
            <AnimatePresence>
              {canScrollUp && (
                <>
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="pointer-events-none absolute left-0 right-0 top-0 z-20 h-8 bg-gradient-to-b from-surface via-surface/85 to-transparent"
                  />
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.15 }}
                    className="absolute left-0 right-0 top-1.5 z-30 flex justify-center pointer-events-none"
                  >
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={scrollUp}
                      className="pointer-events-auto flex h-5 w-6 items-center justify-center rounded-full border border-line bg-surface/95 text-muted shadow-soft backdrop-blur transition-all hover:bg-surface-2 hover:text-ink active:scale-95"
                      aria-label="Scroll up"
                    >
                      <ChevronUp className="h-3.5 w-3.5 text-accent" />
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>

            {/* Scrollable list without native scrollbars */}
            <div
              ref={listRef}
              onScroll={checkScroll}
              className="max-h-64 overflow-y-auto p-1.5 space-y-0.5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            >
              {options.map((option, index) => {
                const isSelected = option.slug === value;
                const isFocused = index === focusedIndex;
                const OptionIcon = option.icon;

                return (
                  <button
                    key={option.slug}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(option.slug);
                      setIsOpen(false);
                    }}
                    onMouseEnter={() => setFocusedIndex(index)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left text-sm transition-colors duration-100 ${
                      isSelected
                        ? 'bg-accent/10 font-medium text-ink'
                        : isFocused
                          ? 'bg-surface-2 text-ink'
                          : 'text-muted hover:bg-surface-2 hover:text-ink'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg"
                        style={{
                          backgroundColor: option.accent ? `${option.accent}1E` : 'var(--color-surface-2)',
                          color: option.accent || 'inherit',
                        }}
                      >
                        <OptionIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span className="truncate">{option.title}</span>
                    </span>

                    <span className="flex items-center gap-2 shrink-0">
                      {option.count !== null && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-xs ${
                            isSelected
                              ? 'bg-accent/20 font-semibold text-accent'
                              : 'bg-surface-2 text-muted'
                          }`}
                        >
                          {option.count}
                        </span>
                      )}
                      {isSelected && (
                        <Check className="h-4 w-4 text-accent" aria-hidden="true" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Bottom Overflow Indicator & Gradient Mask */}
            <AnimatePresence>
              {canScrollDown && (
                <>
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="pointer-events-none absolute bottom-0 left-0 right-0 z-20 h-8 bg-gradient-to-t from-surface via-surface/85 to-transparent"
                  />
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    transition={{ duration: 0.15 }}
                    className="absolute bottom-1.5 left-0 right-0 z-30 flex justify-center pointer-events-none"
                  >
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={scrollDown}
                      className="pointer-events-auto flex h-5 w-6 items-center justify-center rounded-full border border-line bg-surface/95 text-muted shadow-soft backdrop-blur transition-all hover:bg-surface-2 hover:text-ink active:scale-95"
                      aria-label="Scroll down"
                    >
                      <ChevronDown className="h-3.5 w-3.5 text-accent" />
                    </button>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
