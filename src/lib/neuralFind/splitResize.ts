export const MIN_SPLIT_RATIO = 0.3;
export const MAX_SPLIT_RATIO = 0.7;
export const DEFAULT_SPLIT_RATIO = 0.5;

export function clampSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return DEFAULT_SPLIT_RATIO;
  return Math.max(MIN_SPLIT_RATIO, Math.min(MAX_SPLIT_RATIO, ratio));
}

export function stepSplitRatio(currentRatio: number, delta: number): number {
  return clampSplitRatio(Math.round((currentRatio + delta) * 100) / 100);
}

export function computePreviewScrollBoundaries(el: {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}) {
  const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
  const hasOverflow = maxScroll > 8;
  const atTop = el.scrollTop <= 2;
  const atBottom = maxScroll - el.scrollTop <= 2;
  return {
    hasOverflow,
    canScrollUp: hasOverflow && !atTop,
    canScrollDown: hasOverflow && !atBottom,
    maxScroll,
  };
}
