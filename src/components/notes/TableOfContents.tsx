import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Layers, ListTree } from 'lucide-react';
import { resolveContentHeadingId, slugify, textOf } from '@/lib/text';
import { resolveActiveHeadingId, type HeadingPosition, type TocItem } from '@/lib/toc';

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

export function TableOfContents({ items, activeId }: { items: TocItem[]; activeId: string }) {
  const navRef = useRef<HTMLElement>(null);
  const linkRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());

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
      <ul className="space-y-1 border-l border-line">
        {items.map((item, idx) => {
          const prev = idx > 0 ? items[idx - 1] : null;
          const isNewTabHeader =
            item.tabGroupIndex !== undefined &&
            item.tabId &&
            (prev?.tabGroupIndex !== item.tabGroupIndex || prev?.tabId !== item.tabId);

          const isHiddenInactiveHeading =
            item.tabGroupIndex !== undefined && item.isActiveTab === false;

          const isActive = item.id === activeId;

          return (
            <li key={item.id}>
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
                  className={`-ml-px flex w-full items-center gap-1.5 border-l-2 py-1 pl-3 text-left text-xs transition-colors ${
                    item.isActiveTab
                      ? 'border-accent/60 font-semibold text-accent'
                      : 'border-transparent font-medium text-muted hover:border-line hover:text-ink'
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
                  onClick={(event) => {
                    if (typeof window === 'undefined') return;
                    window.dispatchEvent(
                      new CustomEvent('second-brain:reveal-heading', { detail: { id: item.id } })
                    );

                    const target = document.getElementById(item.id);
                    if (target) {
                      event.preventDefault();
                      target.scrollIntoView({
                        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
                        block: 'start',
                      });
                      if (window.location.hash !== `#${item.id}`) {
                        window.history.replaceState(null, '', `#${item.id}`);
                      }
                    }
                  }}
                  aria-current={isActive ? 'location' : undefined}
                  className={`-ml-px block border-l-2 py-1.5 text-sm leading-snug transition-colors ${
                    item.tabGroupIndex !== undefined
                      ? item.level === 3
                        ? 'pl-10'
                        : 'pl-6'
                      : item.level === 3
                        ? 'pl-8'
                        : 'pl-4'
                  } ${
                    isActive
                      ? 'border-accent font-medium text-accent'
                      : 'border-transparent text-muted hover:border-line hover:text-ink'
                  }`}
                >
                  {item.text}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
