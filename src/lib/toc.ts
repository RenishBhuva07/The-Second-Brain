import { resolveContentHeadingId, SUPPLEMENTAL_SECTION_IDS } from './text.ts';
import type { ContentBlock } from '../types/structuredContent.ts';

export interface TocItem {
  id: string;
  text: string;
  level: 2 | 3;
  tabGroupIndex?: number;
  tabId?: string;
  tabLabel?: string;
  isActiveTab?: boolean;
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
      ...(item.tabGroupIndex !== undefined ? { tabGroupIndex: item.tabGroupIndex } : {}),
      ...(item.tabId ? { tabId: item.tabId } : {}),
      ...(item.tabLabel ? { tabLabel: item.tabLabel } : {}),
      ...(item.isActiveTab !== undefined ? { isActiveTab: item.isActiveTab } : {}),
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

/**
 * Extracts TOC items from structured contentBlocks, annotating headings
 * inside `neuralTabs` blocks with their tab group index, tab ID, and label.
 */
export function buildContentTocFromBlocks(
  blocks: ContentBlock[] | undefined,
  activeTabsByGroup: Record<number, string> = {}
): TocItem[] {
  if (!Array.isArray(blocks) || blocks.length === 0) return [];
  const items: TocItem[] = [];
  let tabGroupCounter = 0;
  let interviewCounter = 0;

  for (const block of blocks) {
    if (block.type === 'heading') {
      const level = block.level === 3 ? 3 : block.level === 2 ? 2 : null;
      if (level && block.id) {
        items.push({
          id: block.id,
          text: block.text,
          level,
        });
      }
    } else if (block.type === 'neuralInterview') {
      if (Array.isArray(block.questions) && block.questions.length > 0) {
        interviewCounter++;
        const anchorId =
          block.id && block.id.trim()
            ? block.id.trim()
            : interviewCounter === 1
              ? 'neural-interview'
              : `neural-interview-${interviewCounter}`;
        items.push({
          id: anchorId,
          text:
            interviewCounter === 1
              ? 'Neural Interview'
              : `Neural Interview (${interviewCounter})`,
          level: 2,
        });
      }
    } else if (block.type === 'neuralTabs' && Array.isArray(block.items)) {
      const groupIndex = tabGroupCounter++;
      const activeTabId = activeTabsByGroup[groupIndex] ?? block.items[0]?.id ?? '';
      for (const tab of block.items) {
        const isActiveTab = tab.id === activeTabId;
        if (Array.isArray(tab.contentBlocks)) {
          for (const child of tab.contentBlocks) {
            if (child.type === 'heading') {
              const level = child.level === 3 ? 3 : child.level === 2 ? 2 : null;
              if (level && child.id) {
                items.push({
                  id: child.id,
                  text: child.text,
                  level,
                  tabGroupIndex: groupIndex,
                  tabId: tab.id,
                  tabLabel: tab.label,
                  isActiveTab,
                });
              }
            }
          }
        }
      }
    }
  }

  return items;
}

/**
 * Dynamically calculates sticky header + sticky Neural Tabs heights and scrolls
 * smoothly (respecting reduced motion) to the target heading without overlap.
 */
export function scrollToHeadingWithOffset(
  headingId: string,
  options: { updateHash?: boolean } = {}
): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !headingId) {
    return false;
  }
  const target = document.getElementById(headingId);
  if (!target) return false;

  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let offset = 16; // comfortable top breathing room
  if (window.innerWidth < 1024) {
    const mobileHeader = document.querySelector('header');
    if (mobileHeader) {
      const headerRect = mobileHeader.getBoundingClientRect();
      if (headerRect.height > 0 && headerRect.top <= 1) {
        offset += headerRect.height;
      }
    }
  }

  const tabsGroup = target.closest('[data-neural-tabs-group]');
  if (tabsGroup) {
    const stickyNav = tabsGroup.querySelector('[data-neural-tabs-sticky]');
    if (stickyNav) {
      const navHeight = stickyNav.getBoundingClientRect().height;
      if (navHeight > 0) {
        offset += navHeight;
      }
    }
  }

  const targetTop = target.getBoundingClientRect().top + window.scrollY;
  window.scrollTo({
    top: Math.max(0, targetTop - offset),
    behavior: prefersReduced ? 'auto' : 'smooth',
  });

  if (options.updateHash !== false && window.location.hash !== `#${headingId}`) {
    window.history.replaceState(null, '', `#${headingId}`);
  }

  return true;
}
