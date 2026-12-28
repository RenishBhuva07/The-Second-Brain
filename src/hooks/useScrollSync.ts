import { useCallback, useEffect, useRef, type RefObject } from 'react';

interface PreviewAnchor {
  line: number;
  top: number;
}

function collectPreviewAnchors(previewEl: HTMLElement): PreviewAnchor[] {
  const containerRect = previewEl.getBoundingClientRect();
  const scrollTop = previewEl.scrollTop;
  const nodes = previewEl.querySelectorAll<HTMLElement>('[data-nf-line-start]');
  const anchors: PreviewAnchor[] = [];

  nodes.forEach((el) => {
    const line = Number(el.dataset.nfLineStart);
    if (Number.isNaN(line)) return;
    const rect = el.getBoundingClientRect();
    const top = Math.max(0, rect.top - containerRect.top + scrollTop);
    anchors.push({ line, top });
  });

  anchors.sort((a, b) => a.line - b.line || a.top - b.top);

  // Keep strictly increasing line entries to avoid duplicate-line jitter
  const deduped: PreviewAnchor[] = [];
  for (const anchor of anchors) {
    const prev = deduped[deduped.length - 1];
    if (!prev || anchor.line > prev.line) {
      deduped.push(anchor);
    }
  }
  return deduped;
}

function getLineHeight(textarea: HTMLTextAreaElement): number {
  const computed = window.getComputedStyle(textarea);
  const parsed = parseFloat(computed.lineHeight);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 20;
}

export interface UseScrollSyncOptions {
  enabled: boolean;
  textareaRef: RefObject<HTMLTextAreaElement>;
  previewPaneRef: RefObject<HTMLDivElement>;
  totalLines: number;
}

export function useScrollSync({
  enabled,
  textareaRef,
  previewPaneRef,
  totalLines,
}: UseScrollSyncOptions) {
  const originRef = useRef<{
    source: 'markdown' | 'preview' | 'programmatic';
    until: number;
  } | null>(null);
  const rafIdRef = useRef<number | null>(null);

  const cancelPendingRaf = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => cancelPendingRaf();
  }, [cancelPendingRaf]);

  const lockProgrammaticScroll = useCallback(
    (durationMs = 240) => {
      cancelPendingRaf();
      originRef.current = {
        source: 'programmatic',
        until: performance.now() + durationMs,
      };
    },
    [cancelPendingRaf]
  );

  const isBlockedFor = (incoming: 'markdown' | 'preview'): boolean => {
    const current = originRef.current;
    if (!current) return false;
    if (performance.now() > current.until) {
      originRef.current = null;
      return false;
    }
    return current.source !== incoming;
  };

  const handleMarkdownScroll = useCallback(() => {
    if (!enabled) return;
    if (isBlockedFor('markdown')) return;

    cancelPendingRaf();
    originRef.current = { source: 'markdown', until: performance.now() + 120 };

    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = null;
      const textarea = textareaRef.current;
      const previewEl = previewPaneRef.current;
      if (!textarea || !previewEl) return;

      const maxMdScroll = Math.max(0, textarea.scrollHeight - textarea.clientHeight);
      const maxPreviewScroll = Math.max(0, previewEl.scrollHeight - previewEl.clientHeight);
      if (maxPreviewScroll === 0) return;

      if (textarea.scrollTop <= 2) {
        previewEl.scrollTop = 0;
        return;
      }
      if (maxMdScroll > 0 && textarea.scrollTop >= maxMdScroll - 2) {
        previewEl.scrollTop = maxPreviewScroll;
        return;
      }

      const lineHeight = getLineHeight(textarea);
      const topLine = textarea.scrollTop / lineHeight;
      const anchors = collectPreviewAnchors(previewEl);

      if (anchors.length === 0) {
        const ratio = maxMdScroll > 0 ? textarea.scrollTop / maxMdScroll : 0;
        previewEl.scrollTop = ratio * maxPreviewScroll;
        return;
      }

      let targetTop = 0;
      if (topLine <= anchors[0].line) {
        const ratio = anchors[0].line > 0 ? topLine / anchors[0].line : 0;
        targetTop = ratio * anchors[0].top;
      } else if (topLine >= anchors[anchors.length - 1].line) {
        const last = anchors[anchors.length - 1];
        const remainingLines = Math.max(1, totalLines - last.line);
        const ratio = Math.min(1, (topLine - last.line) / remainingLines);
        targetTop = last.top + ratio * Math.max(0, maxPreviewScroll - last.top);
      } else {
        for (let i = 0; i < anchors.length - 1; i++) {
          const curr = anchors[i];
          const next = anchors[i + 1];
          if (topLine >= curr.line && topLine <= next.line) {
            const span = Math.max(1, next.line - curr.line);
            const ratio = (topLine - curr.line) / span;
            targetTop = curr.top + ratio * (next.top - curr.top);
            break;
          }
        }
      }

      originRef.current = { source: 'markdown', until: performance.now() + 120 };
      previewEl.scrollTop = Math.max(0, Math.min(maxPreviewScroll, targetTop));
    });
  }, [enabled, textareaRef, previewPaneRef, totalLines, cancelPendingRaf]);

  const handlePreviewScroll = useCallback(() => {
    if (!enabled) return;
    if (isBlockedFor('preview')) return;

    cancelPendingRaf();
    originRef.current = { source: 'preview', until: performance.now() + 120 };

    rafIdRef.current = requestAnimationFrame(() => {
      rafIdRef.current = null;
      const textarea = textareaRef.current;
      const previewEl = previewPaneRef.current;
      if (!textarea || !previewEl) return;

      const maxMdScroll = Math.max(0, textarea.scrollHeight - textarea.clientHeight);
      const maxPreviewScroll = Math.max(0, previewEl.scrollHeight - previewEl.clientHeight);
      if (maxMdScroll === 0) return;

      if (previewEl.scrollTop <= 2) {
        textarea.scrollTop = 0;
        return;
      }
      if (maxPreviewScroll > 0 && previewEl.scrollTop >= maxPreviewScroll - 2) {
        textarea.scrollTop = maxMdScroll;
        return;
      }

      const lineHeight = getLineHeight(textarea);
      const anchors = collectPreviewAnchors(previewEl);

      if (anchors.length === 0) {
        const ratio = maxPreviewScroll > 0 ? previewEl.scrollTop / maxPreviewScroll : 0;
        textarea.scrollTop = ratio * maxMdScroll;
        return;
      }

      const scrollTop = previewEl.scrollTop;
      let targetLine = 0;

      if (scrollTop <= anchors[0].top) {
        const ratio = anchors[0].top > 0 ? scrollTop / anchors[0].top : 0;
        targetLine = ratio * anchors[0].line;
      } else if (scrollTop >= anchors[anchors.length - 1].top) {
        const last = anchors[anchors.length - 1];
        const remainingPx = Math.max(1, maxPreviewScroll - last.top);
        const ratio = Math.min(1, (scrollTop - last.top) / remainingPx);
        targetLine = last.line + ratio * Math.max(1, totalLines - last.line);
      } else {
        for (let i = 0; i < anchors.length - 1; i++) {
          const curr = anchors[i];
          const next = anchors[i + 1];
          if (scrollTop >= curr.top && scrollTop <= next.top) {
            const spanPx = Math.max(1, next.top - curr.top);
            const ratio = (scrollTop - curr.top) / spanPx;
            targetLine = curr.line + ratio * (next.line - curr.line);
            break;
          }
        }
      }

      originRef.current = { source: 'preview', until: performance.now() + 120 };
      textarea.scrollTop = Math.max(0, Math.min(maxMdScroll, targetLine * lineHeight));
    });
  }, [enabled, textareaRef, previewPaneRef, totalLines, cancelPendingRaf]);

  return {
    handleMarkdownScroll,
    handlePreviewScroll,
    lockProgrammaticScroll,
  };
}
