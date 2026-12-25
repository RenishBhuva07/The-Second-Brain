import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

/**
 * Module-level stack of open modal IDs so Escape and backdrop clicks
 * only dismiss the topmost active dialog when dialogs are nested.
 */
const activeModalStack: string[] = [];

export interface NeuralModalProps {
  open: boolean;
  onClose: () => void;
  role?: 'dialog' | 'alertdialog';
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  /** Tailwind max-width class, e.g. 'max-w-[460px]' or 'max-w-[680px]' */
  maxWidthClassName?: string;
  /** Optional ref to receive initial focus when the dialog opens */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  /** Prevent closing via backdrop click or Escape (e.g. while submitting) */
  preventClose?: boolean;
  className?: string;
  children: React.ReactNode;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector = [
    'a[href]',
    'button:not([disabled])',
    'textarea:not([disabled])',
    'input:not([disabled])',
    'select:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(',');

  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true'
  );
}

export function NeuralModal({
  open,
  onClose,
  role = 'dialog',
  ariaLabelledBy,
  ariaDescribedBy,
  maxWidthClassName = 'max-w-[480px]',
  initialFocusRef,
  preventClose = false,
  className = '',
  children,
}: NeuralModalProps) {
  const modalId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const shouldReduceMotion = useReducedMotion();

  // Register/unregister in topmost modal stack
  useEffect(() => {
    if (!open) return;

    activeModalStack.push(modalId);
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    return () => {
      const idx = activeModalStack.lastIndexOf(modalId);
      if (idx !== -1) {
        activeModalStack.splice(idx, 1);
      }
      // Restore focus without scrolling the page
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus({ preventScroll: true });
      }
    };
  }, [open, modalId]);

  // Viewport scroll lock while at least one modal is open (preserving scroll position & preventing layout shift)
  useEffect(() => {
    if (!open) return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyPaddingRight = body.style.paddingRight;

    const scrollbarWidth = Math.max(0, window.innerWidth - html.clientWidth);
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    if (scrollbarWidth > 0) {
      const computedPad = parseFloat(window.getComputedStyle(body).paddingRight) || 0;
      body.style.paddingRight = `${computedPad + scrollbarWidth}px`;
    }

    return () => {
      if (activeModalStack.length === 0) {
        html.style.overflow = prevHtmlOverflow;
        body.style.overflow = prevBodyOverflow;
        body.style.paddingRight = prevBodyPaddingRight;
      }
    };
  }, [open]);

  // Initial focus management
  useEffect(() => {
    if (!open) return;

    const timer = window.setTimeout(() => {
      if (initialFocusRef?.current) {
        initialFocusRef.current.focus();
        return;
      }
      if (dialogRef.current) {
        const focusables = getFocusableElements(dialogRef.current);
        if (focusables.length > 0) {
          focusables[0].focus();
        } else {
          dialogRef.current.focus();
        }
      }
    }, 10);

    return () => window.clearTimeout(timer);
  }, [open, initialFocusRef]);

  // Escape key & Tab focus containment (topmost modal only)
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      const isTopmost = activeModalStack[activeModalStack.length - 1] === modalId;
      if (!isTopmost) return;

      if (event.key === 'Escape') {
        // Yield to any open nested dropdown listbox so Escape closes only the dropdown first
        if (document.querySelector('[role="listbox"]')) {
          return;
        }
        if (!preventClose) {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
        return;
      }

      if (event.key === 'Tab' && dialogRef.current) {
        const focusables = getFocusableElements(dialogRef.current);
        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (event.shiftKey) {
          if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
            event.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last || !dialogRef.current.contains(document.activeElement)) {
            event.preventDefault();
            first.focus();
          }
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [open, modalId, onClose, preventClose]);

  if (typeof document === 'undefined') {
    return null;
  }

  const transitionDuration = shouldReduceMotion ? 0 : 0.16;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: transitionDuration }}
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 sm:p-6 pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          {/* Full-viewport backdrop */}
          <div
            className="fixed inset-0 bg-ink/55 backdrop-blur-sm"
            onClick={() => {
              if (!preventClose) onClose();
            }}
            aria-hidden="true"
          />

          {/* Dialog surface */}
          <motion.div
            ref={dialogRef}
            role={role}
            aria-modal="true"
            aria-labelledby={ariaLabelledBy}
            aria-describedby={ariaDescribedBy}
            tabIndex={-1}
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: transitionDuration, ease: [0.22, 1, 0.36, 1] }}
            className={`relative z-10 flex max-h-[min(88vh,calc(100dvh-2rem))] w-full flex-col overflow-hidden overscroll-contain rounded-[20px] border border-line bg-surface shadow-2xl focus:outline-none ${maxWidthClassName} ${className}`}
          >
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
