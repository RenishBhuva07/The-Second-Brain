import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Layers, ListTree } from 'lucide-react';
import { resolveContentHeadingId, slugify, textOf } from '@/lib/text';
import {
  resolveActiveHeadingId,
  scrollToHeadingWithOffset,
  type HeadingPosition,
  type TocItem,
} from '@/lib/toc';

export type { TocItem, HeadingPosition };

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function useTableOfContents(content: ReactNode): TocItem[] {
  return useMemo(() => {
    const items: TocItem[] = [];

    function walk(node: ReactNode) {
      if (node === null || node === undefined || typeof node === 'boolean') return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (typeof node === 'object' && 'props' in (node as object)) {
        const element = node as { type: unknown; props?: { children?: ReactNode } };
        if (element.type === 'h2' || element.type === 'h3') {
          const text = textOf(element.props?.children);
          if (text) {
            items.push({
              id: resolveContentHeadingId(slugify(text)),
              text,
              level: element.type === 'h2' ? 2 : 3,
            });
          }
        }
        walk(element.props?.children);
      }
    }

    walk(content);
    return items;
  }, [content]);
}

const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

export function useActiveHeading(ids: string[]): string {
  const [activeId, setActiveId] = useState('');
  const idsKey = ids.join('|');
  const pinnedClickRef = useRef<{ id: string; expiresAt: number } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (!idsKey) {
      setActiveId('');
      pinnedClickRef.current = null;
      return;
    }

    const currentIds = idsKey.split('|').filter(Boolean);
    const idSet = new Set(currentIds);
    let rafId: number | null = null;

    const updateActiveHeading = () => {
      rafId = null;
      const scrollY = window.scrollY || document.documentElement.scrollTop || 0;
      const viewportHeight = window.innerHeight || document.documentElement.clientHeight || 0;
      const scrollHeight = document.documentElement.scrollHeight || 0;
      const maxScroll = Math.max(0, scrollHeight - viewportHeight);

      const pinned = pinnedClickRef.current;
      if (pinned) {
        if (!idSet.has(pinned.id)) {
          pinnedClickRef.current = null;
        } else if (Date.now() < pinned.expiresAt) {
          setActiveId((prev) => (prev === pinned.id ? prev : pinned.id));
          return;
        } else {
          const pinnedEl = document.getElementById(pinned.id);
          const isAtBottom = maxScroll <= 0 || maxScroll - scrollY <= 4;
          const pinnedTop = pinnedEl ? pinnedEl.getBoundingClientRect().top : -1;
          if (isAtBottom && pinnedEl && pinnedTop >= 0 && pinnedTop < viewportHeight) {
            setActiveId((prev) => (prev === pinned.id ? prev : pinned.id));
            return;
          }
          pinnedClickRef.current = null;
        }
      }

      const headings: HeadingPosition[] = [];
      for (const id of currentIds) {
        const el = document.getElementById(id);
        if (!el || el.getClientRects().length === 0) continue;
        headings.push({ id, top: el.getBoundingClientRect().top });
      }

      const nextId = resolveActiveHeadingId({
        headings,
        scrollY,
        viewportHeight,
        scrollHeight,
      });
      setActiveId((prev) => (prev === nextId ? prev : nextId));
    };

    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateActiveHeading);
    };

    const handleRevealHeading = (event: Event) => {
      const targetId = (event as CustomEvent<{ id?: string }>).detail?.id;
      if (!targetId || !idSet.has(targetId)) return;
      pinnedClickRef.current = { id: targetId, expiresAt: Date.now() + 900 };
      setActiveId((prev) => (prev === targetId ? prev : targetId));
    };

    const releasePinnedClick = () => {
      if (!pinnedClickRef.current) return;
      pinnedClickRef.current = null;
      scheduleUpdate();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (SCROLL_KEYS.has(event.key)) {
        releasePinnedClick();
      }
    };

    const handleScrollEnd = () => {
      if (!pinnedClickRef.current) return;
      pinnedClickRef.current.expiresAt = 0;
      scheduleUpdate();
    };

    updateActiveHeading();
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    window.addEventListener('second-brain:tabs-change', scheduleUpdate);
    window.addEventListener('second-brain:reveal-heading', handleRevealHeading);
    window.addEventListener('wheel', releasePinnedClick, { passive: true });
    window.addEventListener('touchstart', releasePinnedClick, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    if ('onscrollend' in window) {
      window.addEventListener('scrollend', handleScrollEnd, { passive: true });
    }

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && document.body) {
      resizeObserver = new ResizeObserver(() => {
        scheduleUpdate();
      });
      resizeObserver.observe(document.body);
    }

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('second-brain:tabs-change', scheduleUpdate);
      window.removeEventListener('second-brain:reveal-heading', handleRevealHeading);
      window.removeEventListener('wheel', releasePinnedClick);
      window.removeEventListener('touchstart', releasePinnedClick);
      window.removeEventListener('keydown', handleKeyDown);
      if ('onscrollend' in window) {
        window.removeEventListener('scrollend', handleScrollEnd);
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
    };
  }, [idsKey]);

  return activeId;
}

export function TableOfContents({
  items,
  activeId,
  onSelectHeading,
}: {
  items: TocItem[];
  activeId: string;
  onSelectHeading?: () => void;
}) {
  const navRef = useRef<HTMLElement>(null);
  const linkRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());

  // Count tabs per Neural Tabs group
  const tabCountByGroup = useMemo(() => {
    const tabsPerGroup = new Map<number, Set<string>>();
    for (const item of items) {
      if (item.tabGroupIndex !== undefined && item.tabId) {
        let set = tabsPerGroup.get(item.tabGroupIndex);
        if (!set) {
          set = new Set<string>();
          tabsPerGroup.set(item.tabGroupIndex, set);
        }
        set.add(item.tabId);
      }
    }
    const counts = new Map<number, number>();
    tabsPerGroup.forEach((set, groupIdx) => counts.set(groupIdx, set.size));
    return counts;
  }, [items]);

  useEffect(() => {
    if (!activeId || typeof window === 'undefined') return;
    const activeLink = linkRefs.current.get(activeId);
    if (!activeLink) return;

    // Only scroll the TOC's own scrollable container (aside), never the main window.
    let container = navRef.current?.parentElement ?? null;
    while (container) {
      const style = window.getComputedStyle(container);
      const isScrollableY = style.overflowY === 'auto' || style.overflowY === 'scroll';
      if (isScrollableY && container.scrollHeight > container.clientHeight) {
        break;
      }
      container = container.parentElement;
    }
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    const itemRect = activeLink.getBoundingClientRect();
    const padding = 8;
    const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';

    if (itemRect.top < containerRect.top + padding) {
      container.scrollTo({
        top: Math.max(0, container.scrollTop + (itemRect.top - containerRect.top) - padding),
        behavior,
      });
    } else if (itemRect.bottom > containerRect.bottom - padding) {
      container.scrollTo({
        top: container.scrollTop + (itemRect.bottom - containerRect.bottom) + padding,
        behavior,
      });
    }
  }, [activeId]);

  if (items.length === 0) return null;
  return (
    <nav ref={navRef} aria-label="Table of contents">
      <p className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted">
        <ListTree className="h-4 w-4" aria-hidden="true" />
        On this page
      </p>
      <ul className="space-y-0.5 border-l border-line">
        {items.map((item, idx) => {
          const prev = idx > 0 ? items[idx - 1] : null;
          const isNewTabGroup =
            item.tabGroupIndex !== undefined && prev?.tabGroupIndex !== item.tabGroupIndex;
          const isNewTabHeader =
            item.tabGroupIndex !== undefined &&
            item.tabId &&
            (prev?.tabGroupIndex !== item.tabGroupIndex || prev?.tabId !== item.tabId);
          const groupTabCount =
            item.tabGroupIndex !== undefined ? (tabCountByGroup.get(item.tabGroupIndex) ?? 0) : 0;

          const isHiddenInactiveHeading =
            item.tabGroupIndex !== undefined && item.isActiveTab === false;

          const isActive = item.id === activeId;

          return (
            <li key={item.id}>
              {isNewTabGroup && (
                <div className="mb-1 mt-2.5 flex items-center justify-between gap-2 pl-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                  <span className="inline-flex items-center gap-1">
                    <Layers className="h-3 w-3 text-info" aria-hidden="true" />
                    <span>Neural Tabs</span>
                  </span>
                  <span className="font-medium normal-case tracking-normal text-muted/80">
                    {groupTabCount} {groupTabCount === 1 ? 'view' : 'views'}
                  </span>
                </div>
              )}
              {isNewTabHeader && (
                <button
                  type="button"
                  onClick={() => {
                    if (typeof window === 'undefined') return;
                    window.dispatchEvent(
                      new CustomEvent('second-brain:reveal-heading', { detail: { id: item.id } })
                    );
                  }}
                  aria-expanded={item.isActiveTab !== false}
                  className={`my-0.5 ml-2 flex w-[calc(100%-0.5rem)] items-center gap-1.5 rounded-md border px-2 py-1 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                    item.isActiveTab
                      ? 'border-info/30 bg-info/10 font-semibold text-info'
                      : 'border-transparent bg-surface-2/50 font-medium text-muted hover:bg-surface-2 hover:text-ink'
                  }`}
                >
                  <Layers className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.tabLabel}</span>
                </button>
              )}
              {!isHiddenInactiveHeading && (
                <a
                  ref={(el) => {
                    if (el) {
                      linkRefs.current.set(item.id, el);
                    } else {
                      linkRefs.current.delete(item.id);
                    }
                  }}
                  href={`#${item.id}`}
                  title={item.text}
                  onClick={(event) => {
                    if (typeof window === 'undefined') return;
                    window.dispatchEvent(
                      new CustomEvent('second-brain:reveal-heading', { detail: { id: item.id } })
                    );

                    if (scrollToHeadingWithOffset(item.id)) {
                      event.preventDefault();
                    }
                    onSelectHeading?.();
                  }}
                  aria-current={isActive ? 'location' : undefined}
                  className={`-ml-px block border-l-2 py-1.5 text-sm leading-snug transition-colors ${
                    item.tabGroupIndex !== undefined
                      ? item.level === 3
                        ? 'pl-9'
                        : 'pl-5'
                      : item.level === 3
                        ? 'pl-8'
                        : 'pl-4'
                  } ${
                    isActive
                      ? 'border-accent font-medium text-accent'
                      : 'border-transparent text-muted hover:border-line hover:text-ink'
                  }`}
                >
                  <span className="line-clamp-2">{item.text}</span>
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function MobileTableOfContents({
  items,
  activeId,
}: {
  items: TocItem[];
  activeId: string;
}) {
  const [isOpen, setIsOpen] = useState(false);

  if (items.length === 0) return null;

  const activeItem = items.find((item) => item.id === activeId);

  return (
    <div className="mb-6 rounded-xl border border-line bg-surface/60 xl:hidden">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-surface-2/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <span className="flex min-w-0 items-center gap-2">
          <ListTree className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
          <span className="shrink-0 font-semibold uppercase tracking-[0.12em] text-muted">
            On this page
          </span>
          {activeItem && (
            <span className="truncate font-medium text-ink">
              · {activeItem.text}
            </span>
          )}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-muted transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>
      {isOpen && (
        <div className="border-t border-line px-3.5 py-3">
          <TableOfContents
            items={items}
            activeId={activeId}
            onSelectHeading={() => setIsOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
