import { Component, useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Brain, ExternalLink, X } from 'lucide-react';
import { LeetCodeIcon } from '@/components/icons/LeetCodeIcon';
import {
  LEETCODE_DARK_INLINE_VARS,
  LEETCODE_DIFFICULTY_STYLES,
  LEETCODE_THEME,
} from '@/components/notes/neuralChallengesTheme';
import { DynamicMarkdown } from '@/lib/dynamicMarkdown';
import { isSafeLeetCodeUrl, normalizeNeuralIQ } from '@/lib/neuralChallenges';
import type { PreviewDiffContext } from '@/lib/neuralDiff/diffTypes';
import type { NeuralChallenge } from '@/types/content';

export interface NeuralIQModalProps {
  challenge: NeuralChallenge | null;
  onClose: () => void;
  returnFocusTo?: HTMLElement | null;
}

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true'
  );
}

class MarkdownRenderErrorBoundary extends Component<
  { children: ReactNode; rawFallback: string },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode; rawFallback: string }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: { rawFallback: string }) {
    if (prevProps.rawFallback !== this.props.rawFallback && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <pre className="whitespace-pre-wrap break-words rounded-xl border border-white/[0.08] bg-[#262626] p-3.5 font-mono text-xs leading-relaxed text-[#E5E5E5]">
          {this.props.rawFallback}
        </pre>
      );
    }
    return this.props.children;
  }
}

/**
 * Shared safe Markdown renderer for Neural IQ in LeetCode dark theme.
 * Reused by both NeuralIQModal and NeuralChallengesEditor Preview mode.
 */
export function NeuralIQMarkdown({
  content,
  previewDiff,
}: {
  content: string;
  previewDiff?: PreviewDiffContext;
}) {
  return (
    <div
      style={LEETCODE_DARK_INLINE_VARS}
      data-testid="neural-iq-markdown"
      className="neural-iq-markdown min-w-0 break-words text-sm leading-relaxed text-[#E5E5E5] sm:text-[15px] [&_strong]:font-semibold [&_strong]:text-[#FFFFFF] [&_em]:italic [&_:not(pre)>code]:rounded [&_:not(pre)>code]:border [&_:not(pre)>code]:border-white/[0.08] [&_:not(pre)>code]:bg-[#2D2D2D] [&_:not(pre)>code]:px-1.5 [&_:not(pre)>code]:py-0.5 [&_:not(pre)>code]:font-mono [&_:not(pre)>code]:text-[0.875em] [&_:not(pre)>code]:text-[#F5F5F5] [&_a]:text-[#FFA116] [&_a]:underline [&_a]:underline-offset-2 [&>figure]:my-4"
    >
      <MarkdownRenderErrorBoundary rawFallback={content}>
        <DynamicMarkdown content={content} variant="neuralIQ" previewDiff={previewDiff} />
      </MarkdownRenderErrorBoundary>
    </div>
  );
}

export function NeuralIQModalContent({
  challenge,
  onClose,
  isOpenRef,
}: {
  challenge: NeuralChallenge;
  onClose: () => void;
  isOpenRef?: { current: boolean };
}) {
  const titleId = useId();
  const subtitleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const prefersReducedMotion = useReducedMotion();

  const markdownContent = normalizeNeuralIQ(challenge.neuralIQ);
  const difficulty = LEETCODE_DIFFICULTY_STYLES[challenge.difficulty];
  const safeExternalUrl = isSafeLeetCodeUrl(challenge.url) ? challenge.url : null;

  // Move focus into modal on mount and trap Tab navigation inside the dialog
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      closeButtonRef.current?.focus({ preventScroll: true });
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isOpenRef && !isOpenRef.current) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
        return;
      }

      if (e.key === 'Tab') {
        const focusables = getFocusableElements(dialogRef.current);
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        const isInside = Boolean(active && dialogRef.current?.contains(active));

        if (e.shiftKey) {
          if (!isInside || active === first) {
            e.preventDefault();
            last.focus({ preventScroll: true });
          }
        } else if (!isInside || active === last) {
          e.preventDefault();
          first.focus({ preventScroll: true });
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onClose, isOpenRef]);

  const motionTransition = prefersReducedMotion
    ? { duration: 0 }
    : { duration: 0.2, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0 }}
      transition={motionTransition}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={subtitleId}
      data-testid="neural-iq-modal-backdrop"
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        ref={dialogRef}
        data-testid="neural-iq-modal"
        style={LEETCODE_DARK_INLINE_VARS}
        initial={
          prefersReducedMotion
            ? { opacity: 1, scale: 1, y: 0 }
            : { opacity: 0, scale: 0.97, y: 12 }
        }
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={
          prefersReducedMotion
            ? { opacity: 0, scale: 1, y: 0 }
            : { opacity: 0, scale: 0.97, y: 12 }
        }
        transition={motionTransition}
        className={`relative isolate flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl border ${LEETCODE_THEME.cardBorderClass} ${LEETCODE_THEME.cardBgClass} ${LEETCODE_THEME.textPrimaryClass} shadow-2xl sm:max-w-[700px] sm:rounded-2xl`}
      >
        {/* Subtle LeetCode watermark matching Neural Challenges */}
        <LeetCodeIcon
          variant="brand"
          data-testid="neural-iq-watermark"
          className="pointer-events-none absolute -right-5 -top-4 z-0 h-[144px] w-[120px] select-none opacity-[0.10] sm:-right-6 sm:-top-5 sm:h-[176px] sm:w-[146px]"
        />

        {/* Mobile bottom-sheet drag indicator */}
        <div className="relative z-10 flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-white/15" />
        </div>

        {/* Header */}
        <header className="relative z-10 shrink-0 border-b border-white/[0.08] px-5 pb-4 pt-3.5 sm:px-6 sm:py-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <span
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#FFA116]/30 bg-[#FFA116]/[0.14] text-[#FFA116]"
                  aria-hidden="true"
                >
                  <Brain className="h-4 w-4" />
                </span>
                <h2
                  id={titleId}
                  className="text-lg font-bold tracking-[-0.02em] text-[#F5F5F5] sm:text-xl"
                >
                  Neural IQ
                </h2>
              </div>

              <div
                id={subtitleId}
                className="mt-3 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-sm sm:text-[15px]"
              >
                <span className="font-mono text-xs font-medium tabular-nums text-[#A3A3A3] sm:text-sm">
                  {challenge.problemNumber}.
                </span>
                <span className="min-w-0 break-words font-semibold text-[#F5F5F5]">
                  {challenge.title}
                </span>
                <span className={`shrink-0 text-xs font-semibold sm:text-sm ${difficulty.textClass}`}>
                  {difficulty.label}
                </span>
              </div>
            </div>

            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Close Neural IQ modal"
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#262626] text-[#A3A3A3] transition-[background-color,border-color,color] duration-150 hover:border-[#FFA116]/40 hover:bg-[#FFA116]/[0.10] hover:text-[#F5F5F5] sm:h-9 sm:w-9 ${LEETCODE_THEME.focusRingClass}`}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Scrollable Rich Markdown Content */}
        <div
          data-testid="neural-iq-modal-content"
          className="scrollbar-thin relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6 sm:py-6"
        >
          {!markdownContent ? (
            <div
              data-testid="neural-iq-empty-state"
              className="flex flex-col items-center justify-center py-10 text-center sm:py-12"
            >
              <span
                className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-xl border border-white/[0.08] bg-[#262626] text-[#A3A3A3]"
                aria-hidden="true"
              >
                <Brain className="h-5 w-5" />
              </span>
              <p className="text-sm font-medium text-[#F5F5F5] sm:text-[15px]">
                No Neural IQ points yet.
              </p>
              <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#A3A3A3] sm:text-sm">
                Add your problem-solving insights through the note editor.
              </p>
            </div>
          ) : (
            <NeuralIQMarkdown content={markdownContent} />
          )}
        </div>

        {/* Footer */}
        <footer className="relative z-10 flex shrink-0 items-center justify-between gap-3 border-t border-white/[0.08] bg-[#1C1C1C]/90 px-5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom,0px))] sm:px-6 sm:py-4">
          {safeExternalUrl ? (
            <a
              href={safeExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[#FFA116]/30 bg-[#FFA116]/[0.10] px-3.5 py-2 text-xs font-semibold text-[#FFA116] transition-[background-color,border-color] duration-150 hover:border-[#FFA116]/55 hover:bg-[#FFA116]/[0.18] sm:text-sm ${LEETCODE_THEME.focusRingClass}`}
            >
              <span>Open in LeetCode</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </a>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onClose}
            className={`inline-flex min-h-[40px] items-center justify-center rounded-lg border border-white/[0.08] bg-[#262626] px-4 py-2 text-xs font-semibold text-[#F5F5F5] transition-[background-color,border-color] duration-150 hover:border-white/20 hover:bg-[#303030] sm:text-sm ${LEETCODE_THEME.focusRingClass}`}
          >
            Close
          </button>
        </footer>
      </motion.div>
    </motion.div>
  );
}

export function NeuralIQModal({ challenge, onClose, returnFocusTo }: NeuralIQModalProps) {
  const isOpen = challenge !== null;
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  // Capture focus origin on open, lock body scroll while open, and restore focus without scrolling on close
  useEffect(() => {
    if (typeof document === 'undefined') return;

    if (isOpen) {
      if (!wasOpenRef.current) {
        previousFocusRef.current =
          returnFocusTo ??
          (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      }
      wasOpenRef.current = true;

      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false;
      const target = previousFocusRef.current;
      previousFocusRef.current = null;
      if (target && target.isConnected) {
        window.requestAnimationFrame(() => {
          target.focus({ preventScroll: true });
        });
      }
    }
  }, [isOpen, returnFocusTo]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {challenge && (
        <NeuralIQModalContent
          key={challenge.url}
          challenge={challenge}
          onClose={onClose}
          isOpenRef={isOpenRef}
        />
      )}
    </AnimatePresence>,
    document.body
  );
}
