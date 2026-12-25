import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, type LucideIcon } from 'lucide-react';

export interface NeuralDropdownOption<T extends string = string> {
  value: T;
  label: string;
  icon?: LucideIcon;
  accent?: string;
  count?: number | null;
}

export interface NeuralDropdownProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: readonly NeuralDropdownOption<T>[];
  ariaLabel: string;
  className?: string;
  triggerClassName?: string;
  popoverClassName?: string;
  variant?: 'filter' | 'field';
  id?: string;
  disabled?: boolean;
}

export function NeuralDropdown<T extends string = string>({
  value,
  onChange,
  options,
  ariaLabel,
  className = '',
  triggerClassName = '',
  popoverClassName = '',
  variant = 'filter',
  id,
  disabled = false,
}: NeuralDropdownProps<T>) {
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

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? options[0],
    [options, value]
  );

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const estimatedMenuHeight = 256;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const placement: 'bottom' | 'top' =
      spaceBelow < estimatedMenuHeight && spaceAbove > spaceBelow ? 'top' : 'bottom';

    const menuWidth =
      variant === 'field' ? rect.width : Math.max(184, Math.min(260, rect.width));
    const maxLeft = Math.max(8, window.innerWidth - menuWidth - 8);
    const left = Math.min(Math.max(8, rect.left), maxLeft);

    setMenuPosition({
      top: placement === 'bottom' ? rect.bottom + 6 : rect.top - 6,
      left,
      width: menuWidth,
      placement,
    });
  }, [variant]);

  useEffect(() => {
    if (!isOpen) return;
    updatePosition();

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (disabled) return;

    if (!isOpen) {
      if (
        event.key === 'Enter' ||
        event.key === ' ' ||
        event.key === 'ArrowDown' ||
        event.key === 'ArrowUp'
      ) {
        event.preventDefault();
        setIsOpen(true);
        const currentIndex = options.findIndex((opt) => opt.value === value);
        setFocusedIndex(currentIndex >= 0 ? currentIndex : 0);
      }
      return;
    }

    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
        break;
      case 'ArrowDown':
        event.preventDefault();
        setFocusedIndex((prev) => (prev + 1) % options.length);
        break;
      case 'ArrowUp':
        event.preventDefault();
        setFocusedIndex((prev) => (prev - 1 + options.length) % options.length);
        break;
      case 'Home':
        event.preventDefault();
        setFocusedIndex(0);
        break;
      case 'End':
        event.preventDefault();
        setFocusedIndex(options.length - 1);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (focusedIndex >= 0 && options[focusedIndex]) {
          onChange(options[focusedIndex].value);
          setIsOpen(false);
          triggerRef.current?.focus();
        }
        break;
      case 'Tab':
        setIsOpen(false);
        break;
    }
  };

  const isField = variant === 'field';
  const SelectedIcon = selectedOption?.icon;

  const popoverContent = (
    <AnimatePresence>
      {isOpen && menuPosition && (
        <motion.div
          ref={popoverRef}
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          initial={{
            opacity: 0,
            y: menuPosition.placement === 'bottom' ? -6 : 6,
            scale: 0.97,
          }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{
            opacity: 0,
            y: menuPosition.placement === 'bottom' ? -4 : 4,
            scale: 0.97,
          }}
          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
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
          className={`z-[110] overflow-hidden rounded-2xl border border-line bg-surface shadow-lift backdrop-blur-md ${popoverClassName}`}
        >
          <div
            ref={listRef}
            className="max-h-64 space-y-0.5 overflow-y-auto p-1.5 [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
          >
            {options.map((option, index) => {
              const isSelected = option.value === value;
              const isFocused = index === focusedIndex;
              const OptionIcon = option.icon;

              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(option.value);
                    setIsOpen(false);
                    triggerRef.current?.focus();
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
                  <span className="flex min-w-0 items-center gap-2.5">
                    {OptionIcon && (
                      <span
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg"
                        style={{
                          backgroundColor: option.accent
                            ? `${option.accent}1E`
                            : 'var(--color-surface-2)',
                          color: option.accent || 'inherit',
                        }}
                      >
                        <OptionIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    )}
                    <span className="truncate">{option.label}</span>
                  </span>

                  <span className="flex shrink-0 items-center gap-2">
                    {typeof option.count === 'number' && (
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
                    {isSelected && <Check className="h-4 w-4 text-accent" aria-hidden="true" />}
                  </span>
                </button>
              );
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div
      ref={containerRef}
      className={`relative ${isField ? 'block w-full' : 'inline-block'} ${className}`}
    >
      <button
        id={id}
        ref={triggerRef}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        title={selectedOption?.label}
        onClick={() => {
          if (disabled) return;
          setIsOpen((prev) => !prev);
          const currentIndex = options.findIndex((opt) => opt.value === value);
          setFocusedIndex(currentIndex >= 0 ? currentIndex : 0);
        }}
        onKeyDown={handleKeyDown}
        className={`group flex items-center justify-between border border-line bg-surface text-ink outline-none transition-all duration-150 hover:border-accent/40 hover:bg-surface-2/60 focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-60 ${
          isField
            ? 'w-full gap-2 rounded-xl px-3.5 py-2.5 text-sm font-medium'
            : 'gap-3 rounded-xl px-3.5 py-2 text-xs font-medium shadow-soft'
        } ${isOpen ? 'border-accent/50 ring-2 ring-accent/15' : ''} ${triggerClassName}`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {SelectedIcon && (
            <span
              className="flex h-4 w-4 shrink-0 items-center justify-center rounded-md"
              style={{
                backgroundColor: selectedOption?.accent
                  ? `${selectedOption.accent}1A`
                  : 'var(--color-surface-2)',
                color: selectedOption?.accent || 'inherit',
              }}
            >
              <SelectedIcon className="h-3 w-3" aria-hidden="true" />
            </span>
          )}
          <span className="truncate">{selectedOption?.label ?? ''}</span>
        </span>

        <ChevronDown
          className={`shrink-0 text-muted transition-transform duration-200 group-hover:text-ink ${
            isField ? 'h-4 w-4' : 'h-3.5 w-3.5'
          } ${isOpen ? 'rotate-180 text-accent' : ''}`}
          aria-hidden="true"
        />
      </button>

      {typeof document !== 'undefined'
        ? createPortal(popoverContent, document.body)
        : popoverContent}
    </div>
  );
}
