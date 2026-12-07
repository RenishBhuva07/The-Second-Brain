import {
  Children,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { motion } from 'framer-motion';
import { Layers } from 'lucide-react';
import { NoteRenderContext } from './NoteRenderContext.tsx';
import { findTabIdForHeading, resolveUniqueTabId } from '../../lib/neuralTabs.ts';
import { scrollToHeadingWithOffset } from '../../lib/toc.ts';
import type { ContentBlock } from '../../types/structuredContent.ts';

export interface TabItemProps {
  id?: string;
  label: string;
  children?: ReactNode;
}

/**
 * Declarative child tab component for `<NeuralTabs>` in MDX/Markdown.
 */
export function TabItem({ children }: TabItemProps) {
  return <>{children}</>;
}

export interface NeuralTabsRenderItem {
  id: string;
  label: string;
  contentBlocks?: ContentBlock[];
  headingIds?: string[];
  content?: ReactNode;
  renderContent?: () => ReactNode;
  diffStatus?: 'unchanged' | 'added' | 'modified';
}

export interface NeuralTabsProps {
  items?: NeuralTabsRenderItem[];
  children?: ReactNode;
  ariaLabel?: string;
  renderBlocks?: (blocks: ContentBlock[]) => ReactNode;
}

function getHashTargetId(): string {
  if (typeof window === 'undefined' || !window.location.hash) return '';
  try {
    return decodeURIComponent(window.location.hash.slice(1));
  } catch {
    return window.location.hash.slice(1);
  }
}

function getScrollParent(element: HTMLElement | null): HTMLElement | null {
  if (typeof window === 'undefined' || !element) return null;
  let parent = element.parentElement;
  while (parent) {
    const { overflowY } = window.getComputedStyle(parent);
    if (overflowY === 'auto' || overflowY === 'scroll') {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
}

function getStickyTopOffset(isPreview: boolean): number {
  if (isPreview) return 0;
  return typeof window !== 'undefined' && window.innerWidth >= 1024 ? 0 : 56; // MobileTopBar is h-14 (56px)
}

export function NeuralTabs({
  items,
  children,
  ariaLabel = 'Content tabs',
  renderBlocks,
}: NeuralTabsProps) {
  const baseId = useId();
  const indicatorId = useId();
  const { isPreview, revealTabId } = useContext(NoteRenderContext);
  const tabButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const sectionRef = useRef<HTMLElement>(null);
  const stickyNavRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [isStuck, setIsStuck] = useState(false);

  const resolvedItems = useMemo<NeuralTabsRenderItem[]>(() => {
    if (Array.isArray(items) && items.length > 0) {
      return items;
    }

    const extracted: NeuralTabsRenderItem[] = [];
    const usedIds = new Set<string>();
    Children.forEach(children, (child) => {
      if (!isValidElement<TabItemProps>(child)) return;
      const rawLabel = typeof child.props.label === 'string' ? child.props.label.trim() : '';
      const label = rawLabel || `Tab ${extracted.length + 1}`;
      const id = resolveUniqueTabId(child.props.id, label, extracted.length, usedIds);
      extracted.push({
        id,
        label,
        content: child.props.children,
      });
    });
    return extracted;
  }, [items, children]);

  const [selectedTabId, setSelectedTabId] = useState<string>(() => {
    const hashId = getHashTargetId();
    if (hashId) {
      const matched = findTabIdForHeading(resolvedItems, hashId);
      if (matched) return matched;
    }
    if (revealTabId && resolvedItems.some((item) => item.id === revealTabId)) {
      return revealTabId;
    }
    return resolvedItems[0]?.id ?? '';
  });

  // Ensure selectedTabId always resolves to an existing tab even while editing in live preview
  const activeTabId = useMemo(() => {
    if (resolvedItems.some((item) => item.id === selectedTabId)) {
      return selectedTabId;
    }
    return resolvedItems[0]?.id ?? '';
  }, [resolvedItems, selectedTabId]);

  const activeItem = useMemo(
    () => resolvedItems.find((item) => item.id === activeTabId) ?? resolvedItems[0],
    [resolvedItems, activeTabId]
  );

  // Sync if search navigation requests revealing a specific tab
  useEffect(() => {
    if (revealTabId && resolvedItems.some((item) => item.id === revealTabId)) {
      setSelectedTabId(revealTabId);
    }
  }, [revealTabId, resolvedItems]);

  // Notify TOC scrollspy when active tab content mounts or changes
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('second-brain:tabs-change'));
    }
  }, [activeTabId]);

  // Detect whether the sticky tab navigation is currently stuck
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let rafId: number | null = null;
    const scrollContainer = getScrollParent(sectionRef.current);

    const updateStuckState = () => {
      rafId = null;
      const navEl = stickyNavRef.current;
      const sectionEl = sectionRef.current;
      if (!navEl || !sectionEl) return;

      const stickyTopOffset = getStickyTopOffset(isPreview);
      const containerTop = scrollContainer ? scrollContainer.getBoundingClientRect().top : 0;
      const stickyBoundaryTop = containerTop + stickyTopOffset;
      const navRect = navEl.getBoundingClientRect();
      const sectionRect = sectionEl.getBoundingClientRect();

      const stuck =
        navRect.top <= stickyBoundaryTop + 1 &&
        sectionRect.bottom > stickyBoundaryTop + navRect.height + 8;

      setIsStuck((prev) => (prev === stuck ? prev : stuck));
    };

    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateStuckState);
    };

    updateStuckState();
    const scrollTarget: Window | HTMLElement = scrollContainer ?? window;
    scrollTarget.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      scrollTarget.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
    };
  }, [isPreview]);

  const handleSelectTab = useCallback(
    (tabId: string) => {
      setSelectedTabId(tabId);
      if (isStuck && typeof window !== 'undefined' && panelRef.current) {
        const prefersReduced =
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const stickyTopOffset = getStickyTopOffset(isPreview);
        const navHeight = stickyNavRef.current?.getBoundingClientRect().height ?? 44;
        const scrollContainer = getScrollParent(sectionRef.current);

        window.requestAnimationFrame(() => {
          if (!panelRef.current) return;
          if (scrollContainer) {
            const panelTop =
              panelRef.current.getBoundingClientRect().top -
              scrollContainer.getBoundingClientRect().top +
              scrollContainer.scrollTop;
            const targetY = Math.max(0, panelTop - stickyTopOffset - navHeight - 8);
            scrollContainer.scrollTo({
              top: targetY,
              behavior: prefersReduced ? 'auto' : 'smooth',
            });
          } else {
            const panelTop = panelRef.current.getBoundingClientRect().top + window.scrollY;
            const targetY = Math.max(0, panelTop - stickyTopOffset - navHeight - 8);
            window.scrollTo({
              top: targetY,
              behavior: prefersReduced ? 'auto' : 'smooth',
            });
          }
        });
      }
    },
    [isStuck, isPreview]
  );

  const revealHeadingIfInsideTab = useCallback(
    (headingId: string, shouldScroll: boolean) => {
      if (!headingId) return;
      const matchedTabId = findTabIdForHeading(resolvedItems, headingId);
      if (!matchedTabId) return;

      setSelectedTabId(matchedTabId);
      if (shouldScroll && typeof window !== 'undefined' && typeof document !== 'undefined') {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            scrollToHeadingWithOffset(headingId);
          });
        });
      }
    },
    [resolvedItems]
  );

  // Reveal tab containing target heading on initial hash, hashchange, or TOC click
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const initialHash = getHashTargetId();
    if (initialHash) {
      revealHeadingIfInsideTab(initialHash, true);
    }

    const handleHashChange = () => {
      const id = getHashTargetId();
      if (id) revealHeadingIfInsideTab(id, true);
    };

    const handleRevealHeadingEvent = (event: Event) => {
      const custom = event as CustomEvent<{ id?: string }>;
      if (custom.detail?.id) {
        revealHeadingIfInsideTab(custom.detail.id, true);
      }
    };

    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('second-brain:reveal-heading', handleRevealHeadingEvent);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('second-brain:reveal-heading', handleRevealHeadingEvent);
    };
  }, [revealHeadingIfInsideTab]);

  const focusAndSelectTab = (index: number) => {
    const target = resolvedItems[index];
    if (!target) return;
    handleSelectTab(target.id);
    const btn = tabButtonRefs.current.get(target.id);
    if (btn) {
      btn.focus();
      btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    if (resolvedItems.length === 0) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      focusAndSelectTab((currentIndex + 1) % resolvedItems.length);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focusAndSelectTab((currentIndex - 1 + resolvedItems.length) % resolvedItems.length);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusAndSelectTab(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusAndSelectTab(resolvedItems.length - 1);
    }
  };

  if (resolvedItems.length === 0) {
    return (
      <div className="my-8 border-y border-dashed border-line py-4 text-sm text-muted">
        No tabs configured yet. Add{' '}
        <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs text-ink">
          &lt;TabItem label=&quot;Tab 1&quot;&gt;
        </code>{' '}
        blocks inside{' '}
        <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs text-ink">
          &lt;NeuralTabs&gt;
        </code>
        .
      </div>
    );
  }

  const activeTabButtonId = `${baseId}-tab-${activeItem.id}`;
  const activePanelId = `${baseId}-panel-${activeItem.id}`;

  let panelBody: ReactNode = null;
  if (activeItem.renderContent) {
    panelBody = activeItem.renderContent();
  } else if (activeItem.contentBlocks && activeItem.contentBlocks.length > 0 && renderBlocks) {
    panelBody = renderBlocks(activeItem.contentBlocks);
  } else if (activeItem.content !== undefined && activeItem.content !== null) {
    panelBody = activeItem.content;
  } else {
    panelBody = (
      <p className="text-sm italic text-muted">
        This tab has no content yet.
      </p>
    );
  }

  const viewCountLabel = `${resolvedItems.length} ${resolvedItems.length === 1 ? 'view' : 'views'}`;

  return (
    <section
      ref={sectionRef}
      data-neural-tabs-group=""
      data-active-tab-id={activeItem.id}
      className="neural-tabs my-8 w-full min-w-0"
      aria-label={ariaLabel}
    >
      {/* Neural Tabs Starting Boundary */}
      <div
        aria-hidden="true"
        className="mb-2 flex items-center gap-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-accent"
      >
        <span className="inline-flex shrink-0 items-center gap-1.5">
          <Layers className="h-3.5 w-3.5" />
          <span>Neural Tabs</span>
        </span>
        <span className="h-px flex-1 bg-accent/25" />
        <span className="shrink-0 font-medium normal-case tracking-normal text-muted">
          {viewCountLabel}
        </span>
      </div>

      {/* Container-scoped sticky, borderless, full-width horizontal tab navigation */}
      <div
        ref={stickyNavRef}
        data-neural-tabs-sticky=""
        className={`sticky ${isPreview ? 'top-0' : 'top-14 lg:top-0'} z-10 border-b bg-canvas transition-shadow duration-150 ${
          isStuck
            ? 'border-accent/25 shadow-[0_4px_12px_-4px_rgba(0,0,0,0.08)] dark:shadow-[0_4px_12px_-4px_rgba(0,0,0,0.3)]'
            : 'border-line'
        }`}
      >
        <div
          role="tablist"
          aria-label={ariaLabel}
          className="scrollbar-thin -mb-px flex items-center gap-2 overflow-x-auto sm:gap-4"
        >
          {resolvedItems.map((item, idx) => {
            const isActive = item.id === activeItem.id;
            const tabId = `${baseId}-tab-${item.id}`;
            const controlsId = `${baseId}-panel-${item.id}`;

            return (
              <button
                key={item.id}
                ref={(el) => {
                  if (el) {
                    tabButtonRefs.current.set(item.id, el);
                  } else {
                    tabButtonRefs.current.delete(item.id);
                  }
                }}
                id={tabId}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={controlsId}
                tabIndex={isActive ? 0 : -1}
                onClick={() => handleSelectTab(item.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`relative shrink-0 whitespace-nowrap rounded-t-md px-2.5 py-2.5 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent sm:text-[15px] ${
                  isActive
                    ? 'bg-accent/[0.07] font-semibold text-accent'
                    : 'bg-transparent font-medium text-muted hover:bg-surface-2/60 hover:text-ink'
                }`}
              >
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  {item.label}
                  {item.diffStatus && item.diffStatus !== 'unchanged' && (
                    <span
                      aria-label={item.diffStatus === 'added' ? 'Tab added' : 'Tab modified'}
                      title={item.diffStatus === 'added' ? 'Added content in tab' : 'Modified content in tab'}
                      className="inline-block h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor:
                          item.diffStatus === 'added'
                            ? 'rgb(var(--nd-added-gutter))'
                            : 'rgb(var(--nd-modified-gutter))',
                      }}
                    />
                  )}
                </span>
                {isActive && (
                  <motion.span
                    layoutId={indicatorId}
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-accent"
                    transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Full-width active tab content with continuous accent rail */}
      <div
        ref={panelRef}
        id={activePanelId}
        role="tabpanel"
        aria-labelledby={activeTabButtonId}
        tabIndex={0}
        className="brain-prose min-w-0 border-l-2 border-accent/25 pl-3 pt-4 focus-visible:outline-none sm:pl-4 [&>*:first-child]:mt-0 [&>.brain-prose>*:first-child]:mt-0"
      >
        <div
          aria-hidden="true"
          className="mb-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-accent/80"
        >
          Reading · {activeItem.label}
        </div>
        {panelBody}
      </div>

      {/* Neural Tabs Ending Boundary */}
      <div
        aria-hidden="true"
        className="mt-6 flex items-center gap-3 text-[11px] font-medium uppercase tracking-[0.14em] text-muted/80"
      >
        <span className="h-px flex-1 bg-accent/20" />
        <span className="shrink-0">End of Neural Tabs</span>
        <span className="h-px flex-1 bg-accent/20" />
      </div>
    </section>
  );
}
