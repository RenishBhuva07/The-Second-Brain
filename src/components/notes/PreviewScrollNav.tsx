import { useCallback, useEffect, useState, type RefObject } from 'react';
import { ArrowDownToLine, ArrowUpToLine } from 'lucide-react';
import { computePreviewScrollBoundaries } from '@/lib/neuralFind';

export interface PreviewScrollNavProps {
  previewPaneRef: RefObject<HTMLDivElement>;
  textareaRef: RefObject<HTMLTextAreaElement>;
  scrollSyncEnabled: boolean;
  isSplitMode: boolean;
  lockProgrammaticScroll: (durationMs?: number) => void;
  contentKey: string;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function PreviewScrollNav({
  previewPaneRef,
  textareaRef,
  scrollSyncEnabled,
  isSplitMode,
  lockProgrammaticScroll,
  contentKey,
}: PreviewScrollNavProps) {
  const [state, setState] = useState({
    hasOverflow: false,
    canScrollUp: false,
    canScrollDown: false,
  });

  const refreshBoundaries = useCallback(() => {
    const el = previewPaneRef.current;
    if (!el) return;
    const next = computePreviewScrollBoundaries(el);
    setState((prev) =>
      prev.hasOverflow === next.hasOverflow &&
      prev.canScrollUp === next.canScrollUp &&
      prev.canScrollDown === next.canScrollDown
        ? prev
        : {
            hasOverflow: next.hasOverflow,
            canScrollUp: next.canScrollUp,
            canScrollDown: next.canScrollDown,
          }
    );
  }, [previewPaneRef]);

  useEffect(() => {
    const el = previewPaneRef.current;
    if (!el) return;

    refreshBoundaries();

    const onScroll = () => refreshBoundaries();
    el.addEventListener('scroll', onScroll, { passive: true });

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => refreshBoundaries());
      ro.observe(el);
      if (el.firstElementChild) {
        ro.observe(el.firstElementChild);
      }
    }

    return () => {
      el.removeEventListener('scroll', onScroll);
      ro?.disconnect();
    };
  }, [previewPaneRef, refreshBoundaries, contentKey]);

  if (!state.hasOverflow) {
    return null;
  }

  const scrollToBoundary = (target: 'top' | 'bottom') => {
    const el = previewPaneRef.current;
    if (!el) return;
    const { maxScroll } = computePreviewScrollBoundaries(el);
    const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';

    lockProgrammaticScroll(320);

    el.scrollTo({
      top: target === 'top' ? 0 : maxScroll,
      behavior,
    });

    if (scrollSyncEnabled && isSplitMode && textareaRef.current) {
      const ta = textareaRef.current;
      const maxMdScroll = Math.max(0, ta.scrollHeight - ta.clientHeight);
      ta.scrollTo({
        top: target === 'top' ? 0 : maxMdScroll,
        behavior,
      });
    }
  };

  return (
    <div
      data-testid="preview-scroll-nav"
      className="pointer-events-auto flex flex-col gap-0.5 rounded-xl border border-[rgb(var(--editor-command-border))] bg-[rgb(var(--editor-command-bg))] p-1 text-[rgb(var(--editor-command-fg))] shadow-lift"
    >
      <button
        type="button"
        onClick={() => scrollToBoundary('top')}
        disabled={!state.canScrollUp}
        title="Scroll to top"
        aria-label="Scroll to top"
        data-testid="preview-scroll-top"
        className="flex h-8 w-8 items-center justify-center rounded-lg text-white transition hover:bg-[rgb(var(--editor-command-control-hover))] active:scale-95 disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75"
      >
        <ArrowUpToLine className="h-4 w-4" />
      </button>
      <div
        aria-hidden="true"
        className="mx-1 h-px bg-[rgb(var(--editor-command-border))]"
      />
      <button
        type="button"
        onClick={() => scrollToBoundary('bottom')}
        disabled={!state.canScrollDown}
        title="Scroll to bottom"
        aria-label="Scroll to bottom"
        data-testid="preview-scroll-bottom"
        className="flex h-8 w-8 items-center justify-center rounded-lg text-white transition hover:bg-[rgb(var(--editor-command-control-hover))] active:scale-95 disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/75"
      >
        <ArrowDownToLine className="h-4 w-4" />
      </button>
    </div>
  );
}
