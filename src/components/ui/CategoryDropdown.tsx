import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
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
  includeAll?: boolean;
  variant?: 'filter' | 'field';
  id?: string;
}

export function CategoryDropdown({
  value,
  onChange,
  categories,
  topics,
  ariaLabel = 'Filter by category',
  className = '',
  includeAll = true,
  variant = 'filter',
  id,
}: CategoryDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const [menuPosition, setMenuPosition] = useState<{
    top: number;
    left: number;
    width: number;
    placement: 'bottom' | 'top';
  } | null>(null);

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

  // Options list: optional "all" + all category items
  const options = useMemo(() => {
    const categoryOptions = categories.map((c) => ({
      slug: c.slug,
      title: c.title,
      icon: c.icon,
      accent: c.accent,
      count: topicCounts ? (topicCounts.get(c.slug) ?? 0) : null,
    }));

    if (!includeAll) {
      return categoryOptions;
    }

    return [
      {
        slug: 'all',
        title: 'All categories',
        icon: Layers,
        accent: undefined,
        count: totalTopicsCount,
      },
      ...categoryOptions,
    ];
  }, [categories, totalTopicsCount, topicCounts, includeAll]);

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

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const estimatedMenuHeight = 272; // max-h-64 (256px) + padding/border
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const placement: 'bottom' | 'top' =
      spaceBelow < estimatedMenuHeight && spaceAbove > spaceBelow ? 'top' : 'bottom';

    const menuWidth = variant === 'field' ? rect.width : Math.max(230, Math.min(320, rect.width));
    const maxLeft = Math.max(8, window.innerWidth - menuWidth - 8);
    const left = Math.min(Math.max(8, rect.left), maxLeft);

    setMenuPosition({
      top: placement === 'bottom' ? rect.bottom + 6 : rect.top - 6,
      left,
      width: menuWidth,
      placement,
    });
  }, [variant]);

  // Update scroll detection and position whenever dropdown opens or options render
  useEffect(() => {
    if (!isOpen) return;

    updatePosition();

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

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, checkScroll, updatePosition]);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: MouseEvent | TouchEvent) {
      const target = event.target as Node;
      const insideContainer = containerRef.current?.contains(target);
      const insidePopover = popoverRef.current?.contains(target);
      if (!insideContainer && !insidePopover) {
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
          triggerRef.current?.focus();
        }
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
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
  const isField = variant === 'field';

  const popoverContent = (
    <AnimatePresence>
      {isOpen && menuPosition && (
        <motion.div
          ref={popoverRef}
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          initial={{ opacity: 0, y: menuPosition.placement === 'bottom' ? -6 : 6, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: menuPosition.placement === 'bottom' ? -6 : 6, scale: 0.98 }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
          style={{
            position: 'fixed',
            top: menuPosition.placement === 'bottom' ? menuPosition.top : undefined,
            bottom:
              menuPosition.placement === 'top'
                ? window.innerHeight - menuPosition.top
                : undefined,
            left: menuPosition.left,
            width: menuPosition.width,
          }}
          className="z-[100] rounded-2xl border border-line bg-surface shadow-lift backdrop-blur-md overflow-hidden"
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
  );

  return (
    <div ref={containerRef} className={`relative ${isField ? 'block w-full' : 'inline-block'} ${className}`}>
      {/* Trigger Button */}
      <button
        id={id}
        ref={triggerRef}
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
        className={`group flex items-center justify-between border border-line bg-surface text-ink outline-none transition-all duration-150 hover:border-accent/40 hover:bg-surface-2/60 focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/20 ${
          isField
            ? 'w-full gap-2 rounded-lg px-3 py-1.5 text-xs font-medium'
            : 'gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium shadow-soft'
        } ${isOpen ? 'border-accent/50 ring-2 ring-accent/15' : ''}`}
      >
        <span className={`flex items-center truncate ${isField ? 'gap-2' : 'gap-2.5'}`}>
          <span
            className={`flex shrink-0 items-center justify-center rounded-md ${
              isField ? 'h-4 w-4' : 'h-5 w-5'
            }`}
            style={{
              backgroundColor: selectedOption.accent ? `${selectedOption.accent}1A` : 'var(--color-surface-2)',
              color: selectedOption.accent || 'inherit',
            }}
          >
            <SelectedIcon className={isField ? 'h-3 w-3' : 'h-3.5 w-3.5'} aria-hidden="true" />
          </span>
          <span className="truncate">{selectedOption.title}</span>
          {selectedOption.count !== null && (
            <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-xs font-medium text-muted">
              {selectedOption.count}
            </span>
          )}
        </span>

        <ChevronDown
          className={`shrink-0 text-muted transition-transform duration-200 group-hover:text-ink ${
            isField ? 'h-3.5 w-3.5' : 'h-4 w-4'
          } ${isOpen ? 'rotate-180 text-accent' : ''}`}
          aria-hidden="true"
        />
      </button>

      {/* Dropdown Popover */}
      {typeof document !== 'undefined' ? createPortal(popoverContent, document.body) : popoverContent}
    </div>
  );
}
