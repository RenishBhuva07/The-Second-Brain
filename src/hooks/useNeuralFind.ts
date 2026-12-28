import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react';
import {
  applyPreviewHighlights,
  clearPreviewHighlights,
  findPreviewBlockElement,
  scanSourceBlockAnchors,
  searchMarkdownDraft,
  type NeuralFindMatch,
} from '@/lib/neuralFind';
import type { ScrollToSearchMatchRequest } from '@/components/neuralDiff';

export interface UseNeuralFindOptions {
  sessionKey: string;
  content: string;
  debouncedContent: string;
  viewMode: 'split' | 'edit' | 'preview' | 'changes';
  textareaRef: RefObject<HTMLTextAreaElement>;
  editorPaneRef: RefObject<HTMLDivElement>;
  previewPaneRef: RefObject<HTMLDivElement>;
  lockProgrammaticScroll: (durationMs?: number) => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function scrollContainerToTarget(
  container: HTMLElement,
  targetRect: DOMRect,
  smooth: boolean
) {
  const containerRect = container.getBoundingClientRect();
  const relativeTop = targetRect.top - containerRect.top + container.scrollTop;
  const centeredTop = Math.max(
    0,
    relativeTop - container.clientHeight / 2 + targetRect.height / 2
  );
  container.scrollTo({
    top: centeredTop,
    behavior: smooth ? 'smooth' : 'auto',
  });
}

export function useNeuralFind({
  sessionKey,
  content,
  debouncedContent,
  viewMode,
  textareaRef,
  editorPaneRef,
  previewPaneRef,
  lockProgrammaticScroll,
}: UseNeuralFindOptions) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);
  const [scrollToSearchMatchRequest, setScrollToSearchMatchRequest] =
    useState<ScrollToSearchMatchRequest | null>(null);
  const prevQueryRef = useRef('');

  // Reset temporary search state when switching notes
  useEffect(() => {
    setQuery('');
    setActiveMatchIndex(0);
    setScrollToSearchMatchRequest(null);
    prevQueryRef.current = '';
    clearPreviewHighlights(previewPaneRef.current);
  }, [sessionKey, previewPaneRef]);

  const anchors = useMemo(() => scanSourceBlockAnchors(content), [content]);

  const searchResult = useMemo(
    () => searchMarkdownDraft(content, query, anchors),
    [content, query, anchors]
  );

  // Scope Changes mode to current draft (all matches are from current draft)
  const matches = searchResult.matches;
  const totalMatches = searchResult.total;
  const safeActiveIndex =
    totalMatches > 0 ? Math.min(activeMatchIndex, totalMatches - 1) : 0;

  // Keep activeMatchIndex clamped when draft edits reduce match count
  useEffect(() => {
    if (totalMatches === 0 && activeMatchIndex !== 0) {
      setActiveMatchIndex(0);
    } else if (totalMatches > 0 && activeMatchIndex >= totalMatches) {
      setActiveMatchIndex(totalMatches - 1);
    }
  }, [totalMatches, activeMatchIndex]);

  const scrollToActiveMatch = useCallback(
    (match: NeuralFindMatch, smoothPreview = false) => {
      lockProgrammaticScroll(260);

      // 1. Scroll Markdown textarea via NeuralDiffEditorSurface
      setScrollToSearchMatchRequest((prev) => ({
        startOffset: match.startOffset,
        endOffset: match.endOffset,
        lineIndex: match.lineIndex,
        nonce: (prev?.nonce ?? 0) + 1,
      }));

      // Ensure textarea itself is visible inside editorPaneRef if editorPaneRef is scrolled
      const editorPane = editorPaneRef.current;
      const textarea = textareaRef.current;
      if (editorPane && textarea) {
        const paneRect = editorPane.getBoundingClientRect();
        const taRect = textarea.getBoundingClientRect();
        if (taRect.top < paneRect.top || taRect.bottom > paneRect.bottom) {
          editorPane.scrollTop = Math.max(
            0,
            taRect.top - paneRect.top + editorPane.scrollTop - 24
          );
        }
      }

      // 2. Scroll Preview pane if visible and in sync
      const previewEl = previewPaneRef.current;
      if (previewEl && (viewMode === 'preview' || viewMode === 'split')) {
        const res = applyPreviewHighlights({
          container: previewEl,
          query,
          matches,
          activeMatchIndex: match.index,
        });
        const useSmooth = smoothPreview && !prefersReducedMotion();
        if (res.activeRange) {
          const rect = res.activeRange.getBoundingClientRect();
          if (rect.height > 0 || rect.width > 0) {
            scrollContainerToTarget(previewEl, rect, useSmooth);
            return;
          }
        }
        const fallbackEl =
          res.activeTargetElement ?? findPreviewBlockElement(previewEl, match);
        if (fallbackEl) {
          scrollContainerToTarget(
            previewEl,
            fallbackEl.getBoundingClientRect(),
            useSmooth
          );
        }
      }
    },
    [
      lockProgrammaticScroll,
      editorPaneRef,
      textareaRef,
      previewPaneRef,
      viewMode,
      query,
      matches,
    ]
  );

  // When query changes, select and scroll to the first match
  useEffect(() => {
    if (prevQueryRef.current === query) return;
    prevQueryRef.current = query;

    if (!query || totalMatches === 0) {
      setActiveMatchIndex(0);
      clearPreviewHighlights(previewPaneRef.current);
      return;
    }

    setActiveMatchIndex(0);
    scrollToActiveMatch(matches[0], false);
  }, [query, totalMatches, matches, previewPaneRef, scrollToActiveMatch]);

  // Reapply Preview highlights when debounced preview catches up or viewMode changes
  const isPreviewInSync = content === debouncedContent;
  useEffect(() => {
    const previewEl = previewPaneRef.current;
    if (
      !query ||
      totalMatches === 0 ||
      (viewMode !== 'preview' && viewMode !== 'split')
    ) {
      clearPreviewHighlights(previewEl);
      return;
    }

    if (!isPreviewInSync) {
      // Prevent stale Preview mappings from being applied against a newer draft
      clearPreviewHighlights(previewEl);
      return;
    }

    applyPreviewHighlights({
      container: previewEl,
      query,
      matches,
      activeMatchIndex: safeActiveIndex,
    });
  }, [
    query,
    totalMatches,
    matches,
    safeActiveIndex,
    viewMode,
    isPreviewInSync,
    debouncedContent,
    previewPaneRef,
  ]);

  // Cleanup on unmount
  useEffect(() => {
    const previewEl = previewPaneRef.current;
    return () => {
      clearPreviewHighlights(previewEl);
    };
  }, [previewPaneRef]);

  const navigateMatch = useCallback(
    (delta: 1 | -1) => {
      if (totalMatches === 0) return;
      const nextIdx =
        (((safeActiveIndex + delta) % totalMatches) + totalMatches) %
        totalMatches;
      setActiveMatchIndex(nextIdx);
      scrollToActiveMatch(matches[nextIdx], true);
    },
    [totalMatches, safeActiveIndex, matches, scrollToActiveMatch]
  );

  const goToNext = useCallback(() => navigateMatch(1), [navigateMatch]);
  const goToPrevious = useCallback(() => navigateMatch(-1), [navigateMatch]);

  const clearSearch = useCallback(
    (restoreEditorFocus = true) => {
      setQuery('');
      setActiveMatchIndex(0);
      setScrollToSearchMatchRequest(null);
      prevQueryRef.current = '';
      clearPreviewHighlights(previewPaneRef.current);
      if (restoreEditorFocus && (viewMode === 'edit' || viewMode === 'split')) {
        textareaRef.current?.focus({ preventScroll: true });
      }
    },
    [previewPaneRef, viewMode, textareaRef]
  );

  const focusSearchInput = useCallback(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.select();
  }, []);

  return {
    inputRef,
    query,
    setQuery,
    matches,
    totalMatches,
    activeMatchIndex: safeActiveIndex,
    scrollToSearchMatchRequest,
    goToNext,
    goToPrevious,
    clearSearch,
    focusSearchInput,
  };
}
