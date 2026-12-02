import { resolveContentHeadingId, SUPPLEMENTAL_SECTION_IDS } from './text.ts';

export interface TocItem {
  id: string;
  text: string;
  level: 2 | 3;
}

export interface BuildTopicTocOptions {
  contentToc: TocItem[];
  hasChallenges: boolean;
  hasBacklinks: boolean;
}

export interface HeadingPosition {
  id: string;
  top: number;
}

export interface ResolveActiveHeadingOptions {
  headings: HeadingPosition[];
  scrollY: number;
  viewportHeight: number;
  scrollHeight: number;
}

/**
 * Combines parsed note headings with runtime-derived supplemental sections
 * (`Neural Challenges` and `Neural Links`) in rendered page order.
 */
export function buildTopicTocItems({
  contentToc,
  hasChallenges,
  hasBacklinks,
}: BuildTopicTocOptions): TocItem[] {
  const items: TocItem[] = [];
  const seenIds = new Set<string>([
    SUPPLEMENTAL_SECTION_IDS.neuralChallenges,
    SUPPLEMENTAL_SECTION_IDS.neuralLinks,
  ]);

  for (const item of contentToc) {
    const rawId = typeof item.id === 'string' ? item.id.trim() : '';
    const text = typeof item.text === 'string' ? item.text.trim() : '';
    if (!rawId || !text) continue;

    let resolvedId = resolveContentHeadingId(rawId);
    if (seenIds.has(resolvedId)) {
      let suffix = 2;
      while (seenIds.has(`${resolvedId}-${suffix}`)) {
        suffix++;
      }
      resolvedId = `${resolvedId}-${suffix}`;
    }
    seenIds.add(resolvedId);

    items.push({
      id: resolvedId,
      text,
      level: item.level === 3 ? 3 : 2,
    });
  }

  if (hasChallenges) {
    items.push({
      id: SUPPLEMENTAL_SECTION_IDS.neuralChallenges,
      text: 'Neural Challenges',
      level: 2,
    });
  }

  if (hasBacklinks) {
    items.push({
      id: SUPPLEMENTAL_SECTION_IDS.neuralLinks,
      text: 'Neural Links',
      level: 2,
    });
  }

  return items;
}

/**
 * Resolves the single active TOC heading ID from live viewport positions,
 * sweeping smoothly through bottom-of-page sections when remaining scroll
 * cannot bring them to the normal top activation threshold.
 */
export function resolveActiveHeadingId({
  headings,
  scrollY,
  viewportHeight,
  scrollHeight,
}: ResolveActiveHeadingOptions): string {
  if (headings.length === 0 || viewportHeight <= 0) return '';

  const normalThreshold = Math.max(120, Math.min(260, viewportHeight * 0.28));
  const maxScroll = Math.max(0, scrollHeight - viewportHeight);

  let threshold = normalThreshold;
  if (maxScroll > 0) {
    const remainingScroll = Math.max(0, maxScroll - Math.max(0, scrollY));
    const bottomZone = Math.max(0, viewportHeight - normalThreshold);
    const effectiveBottomSpan = Math.min(bottomZone, maxScroll);

    if (remainingScroll <= 2) {
      threshold = viewportHeight - 1;
    } else if (effectiveBottomSpan > 0 && remainingScroll < effectiveBottomSpan) {
      const progress = 1 - remainingScroll / effectiveBottomSpan;
      threshold = normalThreshold + (viewportHeight - 1 - normalThreshold) * progress;
    }
  }

  let active = '';
  for (const heading of headings) {
    if (heading.top <= threshold) {
      active = heading.id;
    }
  }
  return active;
}
