import { useId, useRef, type KeyboardEvent } from 'react';
import { motion } from 'framer-motion';
import { Link2, NotebookText, Route } from 'lucide-react';

export type CategoryPageTabId = 'notes' | 'roadmap' | 'references';

export interface CategoryPageTabsProps {
  activeTab: CategoryPageTabId;
  onSelectTab: (tab: CategoryPageTabId) => void;
  accent: string;
  notesCount: number;
  roadmapTopicCount?: number;
  referencesCount?: number;
  panelIds: {
    notes: string;
    roadmap: string;
    references: string;
  };
  tabIds: {
    notes: string;
    roadmap: string;
    references: string;
  };
}

const TABS: Array<{
  id: CategoryPageTabId;
  label: string;
  Icon: typeof NotebookText;
}> = [
  { id: 'notes', label: 'All Notes', Icon: NotebookText },
  { id: 'roadmap', label: 'Neural Roadmap', Icon: Route },
  { id: 'references', label: 'Neural References', Icon: Link2 },
];

/**
 * Clean, borderless category tab navigation positioned directly below CategoryHero.
 * Follows NeuralTabs visual language with an active underline tinted by category.accent.
 */
export function CategoryPageTabs({
  activeTab,
  onSelectTab,
  accent,
  notesCount,
  roadmapTopicCount,
  referencesCount,
  panelIds,
  tabIds,
}: CategoryPageTabsProps) {
  const indicatorId = useId();
  const buttonRefs = useRef<Record<CategoryPageTabId, HTMLButtonElement | null>>({
    notes: null,
    roadmap: null,
    references: null,
  });

  const focusAndSelect = (index: number) => {
    const target = TABS[index];
    if (!target) return;
    onSelectTab(target.id);
    const btn = buttonRefs.current[target.id];
    if (btn) {
      btn.focus();
      btn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusAndSelect((currentIndex + 1) % TABS.length);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusAndSelect((currentIndex - 1 + TABS.length) % TABS.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      focusAndSelect(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      focusAndSelect(TABS.length - 1);
    }
  };

  return (
    <nav
      aria-label="Category views"
      className="-mt-6 mb-4 w-full min-w-0 max-w-full border-b border-line sm:mb-7 sm:w-auto"
    >
      <div
        role="tablist"
        aria-label="Category sections"
        className="scrollbar-thin -mb-px flex items-center gap-5 overflow-x-auto sm:gap-7"
      >
        {TABS.map(({ id, label, Icon }, idx) => {
          const isActive = activeTab === id;
          const badgeCount =
            id === 'notes'
              ? notesCount
              : id === 'roadmap'
              ? typeof roadmapTopicCount === 'number' && roadmapTopicCount > 0
                ? roadmapTopicCount
                : null
              : typeof referencesCount === 'number' && referencesCount > 0
              ? referencesCount
              : null;

          return (
            <button
              key={id}
              ref={(el) => {
                buttonRefs.current[id] = el;
              }}
              id={tabIds[id]}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={panelIds[id]}
              tabIndex={isActive ? 0 : -1}
              onClick={() => onSelectTab(id)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={`relative inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-sm px-0 py-3 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent sm:text-[15px] ${
                isActive ? 'font-semibold text-ink' : 'font-medium text-muted hover:text-ink'
              }`}
              style={isActive ? { color: accent } : undefined}
            >
              <Icon
                className="h-4 w-4 shrink-0"
                style={{ color: isActive ? accent : undefined }}
                aria-hidden="true"
              />
              <span className="relative z-10">{label}</span>
              {badgeCount !== null && (
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                    isActive ? 'text-ink' : 'bg-surface-2 text-muted'
                  }`}
                  style={
                    isActive
                      ? { backgroundColor: `${accent}1c`, color: accent }
                      : undefined
                  }
                >
                  {badgeCount}
                </span>
              )}
              {isActive && (
                <motion.span
                  layoutId={indicatorId}
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] rounded-full"
                  style={{ backgroundColor: accent }}
                  transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
