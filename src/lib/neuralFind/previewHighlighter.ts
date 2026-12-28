import type { NeuralFindMatch } from './types.ts';

const HIGHLIGHT_NORMAL_KEY = 'nf-match';
const HIGHLIGHT_ACTIVE_KEY = 'nf-active';
const FALLBACK_ACTIVE_CLASS = 'nf-preview-block-active';

export function supportsCssCustomHighlights(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof CSS !== 'undefined' &&
    'highlights' in CSS &&
    typeof Highlight !== 'undefined'
  );
}

export function clearPreviewHighlights(container?: HTMLElement | null): void {
  if (supportsCssCustomHighlights()) {
    CSS.highlights.delete(HIGHLIGHT_NORMAL_KEY);
    CSS.highlights.delete(HIGHLIGHT_ACTIVE_KEY);
  }
  if (container) {
    const activeEls = container.querySelectorAll(`.${FALLBACK_ACTIVE_CLASS}`);
    activeEls.forEach((el) => el.classList.remove(FALLBACK_ACTIVE_CLASS));
  }
}

interface TextChunk {
  node: Text;
  start: number;
  end: number;
}

function collectTextChunks(root: HTMLElement): { fullText: string; chunks: TextChunk[] } {
  const chunks: TextChunk[] = [];
  const parts: string[] = [];
  let cursor = 0;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      const tag = parent.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') {
        return NodeFilter.FILTER_REJECT;
      }
      if (
        parent.closest('[aria-hidden="true"], .sr-only, .katex-mathml')
      ) {
        return NodeFilter.FILTER_REJECT;
      }
      if (!node.nodeValue) return NodeFilter.FILTER_SKIP;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let current = walker.nextNode();
  while (current) {
    const textNode = current as Text;
    const val = textNode.nodeValue ?? '';
    if (val.length > 0) {
      chunks.push({
        node: textNode,
        start: cursor,
        end: cursor + val.length,
      });
      parts.push(val);
      cursor += val.length;
    }
    current = walker.nextNode();
  }

  return { fullText: parts.join(''), chunks };
}

function findChunkAtOffset(chunks: readonly TextChunk[], offset: number): TextChunk | null {
  let lo = 0;
  let hi = chunks.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = chunks[mid];
    if (offset < c.start) {
      hi = mid - 1;
    } else if (offset >= c.end) {
      lo = mid + 1;
    } else {
      return c;
    }
  }
  return null;
}

function createRangeForSpan(
  chunks: readonly TextChunk[],
  startOffset: number,
  endOffset: number
): Range | null {
  if (endOffset <= startOffset) return null;
  const startChunk = findChunkAtOffset(chunks, startOffset);
  const endChunk = findChunkAtOffset(chunks, endOffset - 1);
  if (!startChunk || !endChunk) return null;

  try {
    const range = document.createRange();
    range.setStart(startChunk.node, startOffset - startChunk.start);
    range.setEnd(endChunk.node, endOffset - endChunk.start);
    return range;
  } catch {
    return null;
  }
}

export function findPreviewBlockElement(
  container: HTMLElement,
  match: NeuralFindMatch
): HTMLElement | null {
  if (match.blockId) {
    const byId = container.querySelector<HTMLElement>(
      `[data-nf-block-id="${match.blockId}"]`
    );
    if (byId) return byId;
  }

  // Fallback: find closest element whose [data-nf-line-start, data-nf-line-end] covers match.lineIndex
  const anchored = container.querySelectorAll<HTMLElement>('[data-nf-line-start]');
  let best: HTMLElement | null = null;
  let bestSpan = Infinity;
  anchored.forEach((el) => {
    const s = Number(el.dataset.nfLineStart);
    const e = Number(el.dataset.nfLineEnd ?? s);
    if (!Number.isNaN(s) && match.lineIndex >= s && match.lineIndex <= e) {
      const span = e - s;
      if (span <= bestSpan) {
        bestSpan = span;
        best = el;
      }
    }
  });
  return best;
}

export interface ApplyPreviewHighlightsOptions {
  container: HTMLElement | null;
  query: string;
  matches: readonly NeuralFindMatch[];
  activeMatchIndex: number | null;
}

export interface ApplyPreviewHighlightsResult {
  activeTargetElement: HTMLElement | null;
  activeRange: Range | null;
}

export function applyPreviewHighlights({
  container,
  query,
  matches,
  activeMatchIndex,
}: ApplyPreviewHighlightsOptions): ApplyPreviewHighlightsResult {
  clearPreviewHighlights(container);

  if (!container || !query || matches.length === 0) {
    return { activeTargetElement: null, activeRange: null };
  }

  const activeMatch =
    activeMatchIndex !== null && activeMatchIndex >= 0 && activeMatchIndex < matches.length
      ? matches[activeMatchIndex]
      : null;

  // Source-only active match: highlight/scroll containing Preview component without highlighting unrelated text
  if (activeMatch && activeMatch.classification === 'source-only') {
    const blockEl = findPreviewBlockElement(container, activeMatch);
    if (blockEl) {
      blockEl.classList.add(FALLBACK_ACTIVE_CLASS);
    }
    return { activeTargetElement: blockEl, activeRange: null };
  }

  const root = container.querySelector<HTMLElement>('.brain-prose') ?? container;
  const queryLower = query.toLowerCase();
  if (!queryLower) {
    return { activeTargetElement: null, activeRange: null };
  }

  const { fullText, chunks } = collectTextChunks(root);
  const fullLower = fullText.toLowerCase();
  const allRanges: Range[] = [];

  // Only build DOM ranges if lengths match 1:1 (true for standard Unicode)
  if (fullLower.length === fullText.length && chunks.length > 0) {
    let pos = 0;
    while (pos <= fullLower.length - queryLower.length) {
      const hit = fullLower.indexOf(queryLower, pos);
      if (hit === -1) break;
      const range = createRangeForSpan(chunks, hit, hit + queryLower.length);
      if (range) {
        allRanges.push(range);
      }
      pos = hit + Math.max(1, queryLower.length);
    }
  }

  // Determine which DOM range corresponds to activeMatch
  let activeDomIndex = -1;
  if (activeMatch && allRanges.length > 0) {
    // Count rendered matches up to activeMatchIndex
    const renderedMatchesBefore = matches
      .slice(0, activeMatch.index + 1)
      .filter((m) => m.classification !== 'source-only');
    const targetOrdinal = Math.max(0, renderedMatchesBefore.length - 1);

    // Prefer a range inside the activeMatch's block element if available
    const activeBlockEl = findPreviewBlockElement(container, activeMatch);
    if (activeBlockEl) {
      const blockRanges: number[] = [];
      allRanges.forEach((r, idx) => {
        if (activeBlockEl.contains(r.startContainer)) {
          blockRanges.push(idx);
        }
      });
      if (blockRanges.length > 0) {
        const sameBlockRendered = matches
          .slice(0, activeMatch.index + 1)
          .filter(
            (m) =>
              m.classification !== 'source-only' &&
              m.blockId === activeMatch.blockId
          ).length;
        const inBlockIdx = Math.min(
          Math.max(0, sameBlockRendered - 1),
          blockRanges.length - 1
        );
        activeDomIndex = blockRanges[inBlockIdx];
      }
    }

    if (activeDomIndex === -1 && targetOrdinal < allRanges.length) {
      activeDomIndex = targetOrdinal;
    }
  }

  const activeRange = activeDomIndex >= 0 ? allRanges[activeDomIndex] : null;
  const activeTargetElement = activeRange
    ? activeRange.startContainer.parentElement
    : activeMatch
      ? findPreviewBlockElement(container, activeMatch)
      : null;

  if (supportsCssCustomHighlights() && allRanges.length > 0) {
    const normalRanges = allRanges.filter((_, idx) => idx !== activeDomIndex);
    if (normalRanges.length > 0) {
      CSS.highlights.set(HIGHLIGHT_NORMAL_KEY, new Highlight(...normalRanges));
    }
    if (activeRange) {
      CSS.highlights.set(HIGHLIGHT_ACTIVE_KEY, new Highlight(activeRange));
    }
  } else if (activeTargetElement) {
    // Safe fallback for browsers without CSS Custom Highlight API
    const blockFallback = activeMatch
      ? findPreviewBlockElement(container, activeMatch)
      : activeTargetElement;
    (blockFallback ?? activeTargetElement).classList.add(FALLBACK_ACTIVE_CLASS);
  }

  return { activeTargetElement, activeRange };
}
