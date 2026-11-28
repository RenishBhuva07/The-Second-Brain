import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  Bookmark,
  ChevronRight,
  FolderTree,
  History,
  Library,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  X,
  type LucideIcon,
} from "lucide-react";
import { categories } from "@/data/categories";
import { BrandLogo } from "@/components/ui/BrandLogo";
import type { Category } from "@/types/content";
import { useSettings } from "@/context/SettingsContext";
import { useSearch } from "@/context/SearchContext";
import { getTopic, getTopicsForCategory } from "@/lib/contentRegistry";
import { readStorage, writeStorage } from "@/lib/storage";

const STORAGE_EXPANDED_CATEGORIES_KEY =
  "second-brain.sidebar-expanded-categories";

interface SidebarProps {
  drawerOpen: boolean;
  onCloseDrawer: () => void;
}

export function Sidebar({ drawerOpen, onCloseDrawer }: SidebarProps) {
  const { settings, updateSettings } = useSettings();
  const collapsed = settings.sidebarCollapsed;

  // Escape key listener for mobile drawer
  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseDrawer();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, onCloseDrawer]);

  // Global keyboard shortcut to toggle sidebar collapse: ⌘B (Mac) or Ctrl+B (Windows/Linux)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        updateSettings({ sidebarCollapsed: !collapsed });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [collapsed, updateSettings]);

  return (
    <>
      <aside
        aria-label="Primary"
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-surface transition-[width] duration-300 ease-out lg:flex ${
          collapsed ? "w-[76px]" : "w-[264px]"
        }`}
      >
        <SidebarContent
          collapsed={collapsed}
          onToggleCollapsed={() =>
            updateSettings({ sidebarCollapsed: !collapsed })
          }
        />
      </aside>

      <AnimatePresence>
        {drawerOpen && (
          <>
            <motion.div
              key="drawer-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onCloseDrawer}
              aria-hidden="true"
              className="fixed inset-0 z-40 bg-ink/35 backdrop-blur-[2px] lg:hidden"
            />
            <motion.aside
              key="drawer-panel"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 34 }}
              aria-label="Navigation"
              className="fixed inset-y-0 left-0 z-50 flex w-[280px] max-w-[85vw] flex-col border-r border-line bg-surface shadow-lift lg:hidden"
            >
              <SidebarContent
                collapsed={false}
                onNavigate={onCloseDrawer}
                onClose={onCloseDrawer}
              />
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

interface SidebarContentProps {
  collapsed: boolean;
  onNavigate?: () => void;
  onClose?: () => void;
  onToggleCollapsed?: () => void;
}

function SidebarContent({
  collapsed,
  onNavigate,
  onClose,
  onToggleCollapsed,
}: SidebarContentProps) {
  const { openSearch } = useSearch();
  const { pathname } = useLocation();

  const isMac =
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad/.test(navigator.platform);
  const searchShortcut = isMac ? "⌘F" : "Ctrl F";
  const toggleShortcut = isMac ? "⌘B" : "Ctrl B";

  // Manage expanded category state with persistence in localStorage
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(
    () => {
      const saved = readStorage<string[]>(STORAGE_EXPANDED_CATEGORIES_KEY, []);
      return new Set(Array.isArray(saved) ? saved : []);
    },
  );

  // Track active topic and parent category from current URL
  const { activeCategorySlug, activeTopicSlug } = useMemo(() => {
    if (pathname.startsWith("/notes/")) {
      const topicSlug = pathname.replace("/notes/", "").split("/")[0];
      const topic = getTopic(topicSlug);
      if (topic) {
        return {
          activeCategorySlug: topic.meta.category,
          activeTopicSlug: topicSlug,
        };
      }
    }
    if (pathname.startsWith("/categories/")) {
      const categorySlug = pathname.replace("/categories/", "").split("/")[0];
      return {
        activeCategorySlug: categorySlug || null,
        activeTopicSlug: null,
      };
    }
    return {
      activeCategorySlug: null,
      activeTopicSlug: null,
    };
  }, [pathname]);

  // Track the last auto-expanded topic so manual collapses are never undone
  const lastAutoExpandedTopic = useRef<string | null>(null);

  // Auto-expand category ONLY when actively navigating to a new note
  useEffect(() => {
    if (
      activeTopicSlug &&
      activeCategorySlug &&
      lastAutoExpandedTopic.current !== activeTopicSlug
    ) {
      lastAutoExpandedTopic.current = activeTopicSlug;
      setExpandedCategories((prev) => {
        if (prev.has(activeCategorySlug)) return prev;
        const next = new Set(prev);
        next.add(activeCategorySlug);
        writeStorage(STORAGE_EXPANDED_CATEGORIES_KEY, Array.from(next));
        return next;
      });
    }
  }, [activeTopicSlug, activeCategorySlug]);

  const toggleCategory = useCallback((slug: string) => {
    setExpandedCategories((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) {
        next.delete(slug);
      } else {
        next.add(slug);
      }
      writeStorage(STORAGE_EXPANDED_CATEGORIES_KEY, Array.from(next));
      return next;
    });
  }, []);

  return (
    <div className="flex h-full flex-col">
      {/* Brand Header */}
      <div
        className={`flex h-16 shrink-0 items-center border-b border-line px-4 ${collapsed ? "justify-center" : "justify-between"}`}
      >
        <Link
          to="/"
          onClick={onNavigate}
          aria-label="The Second Brain home"
          className="group relative flex items-center gap-3 rounded-xl"
        >
          <BrandLogo className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-soft transition-transform duration-200 group-hover:scale-105" />
          {!collapsed && (
            <span className="flex flex-col leading-none">
              <span className="font-brand text-lg font-bold tracking-wide text-ink">
                The Second Brain
              </span>
              <span className="mt-1 text-[11px] text-muted">
                Your Knowledge. Your Rules.
              </span>
            </span>
          )}
          {collapsed && <SidebarTooltip label="The Second Brain" />}
        </Link>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="rounded-lg p-2 text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Search notes command trigger */}
      <div className="p-3">
        <button
          type="button"
          onClick={openSearch}
          aria-label="Search notes"
          className={`group relative flex w-full items-center gap-3 rounded-xl border border-line bg-canvas px-3 py-2.5 text-sm text-muted transition hover:border-accent/40 hover:text-ink ${
            collapsed ? "justify-center" : ""
          }`}
        >
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">Search notes</span>
              <kbd className="rounded-md border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] text-muted">
                {searchShortcut}
              </kbd>
            </>
          )}
          {collapsed && (
            <SidebarTooltip label="Search notes" shortcut={searchShortcut} />
          )}
        </button>
      </div>

      {/* Main navigation list */}
      <nav
        aria-label="Main"
        className="scrollbar-thin flex-1 space-y-6 overflow-y-auto px-3 pb-4"
      >
        <NavSection label="Library" collapsed={collapsed}>
          <NavItem
            to="/"
            end
            icon={LayoutDashboard}
            label="Dashboard"
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <NavItem
            to="/notes"
            icon={Library}
            label="All Notes"
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <NavItem
            to="/bookmarks"
            icon={Bookmark}
            label="Bookmarks"
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <NavItem
            to="/recent"
            icon={History}
            label="Recently Viewed"
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        </NavSection>

        <NavSection label="Technology" collapsed={collapsed}>
          <NavItem
            to="/categories"
            end
            icon={FolderTree}
            label="Categories"
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          {categories.map((category) => (
            <CategoryNavItem
              key={category.slug}
              category={category}
              collapsed={collapsed}
              isExpanded={expandedCategories.has(category.slug)}
              isCategoryActive={activeCategorySlug === category.slug}
              activeTopicSlug={activeTopicSlug}
              onToggleExpand={() => toggleCategory(category.slug)}
              onNavigate={onNavigate}
            />
          ))}
        </NavSection>
      </nav>

      {/* Footer */}
      <div className="space-y-1 border-t border-line p-3">
        <NavItem
          to="/settings"
          icon={Settings}
          label="Settings"
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
        {onToggleCollapsed && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-ink ${
              collapsed ? "justify-center" : ""
            }`}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-[18px] w-[18px]" />
            ) : (
              <PanelLeftClose className="h-[18px] w-[18px]" />
            )}
            {!collapsed && (
              <>
                <span className="flex-1 text-left">Collapse sidebar</span>
                <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px] text-muted">
                  {toggleShortcut}
                </kbd>
              </>
            )}
            {collapsed && (
              <SidebarTooltip
                label="Expand sidebar"
                shortcut={toggleShortcut}
              />
            )}
          </button>
        )}
      </div>
    </div>
  );
}

function NavSection({
  label,
  collapsed,
  children,
}: {
  label: string;
  collapsed: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      {collapsed ? (
        <div className="mx-3 mb-2 h-px bg-line" aria-hidden="true" />
      ) : (
        <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
          {label}
        </p>
      )}
      <div className="space-y-1">{children}</div>
    </div>
  );
}

interface NavItemProps {
  to: string;
  label: string;
  icon: LucideIcon;
  iconColor?: string;
  collapsed: boolean;
  end?: boolean;
  onNavigate?: () => void;
}

function NavItem({
  to,
  label,
  icon: Icon,
  iconColor,
  collapsed,
  end,
  onNavigate,
}: NavItemProps) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      className={({ isActive }) =>
        `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
          isActive ? "text-accent" : "text-muted hover:text-ink"
        } ${collapsed ? "justify-center" : ""}`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span
              layoutId="sidebar-active-indicator"
              className="absolute inset-0 rounded-xl bg-accent/10"
              transition={{ type: "spring", stiffness: 400, damping: 35 }}
            />
          )}
          <Icon
            className="relative h-[18px] w-[18px] shrink-0 transition-transform duration-200 group-hover:scale-110"
            style={iconColor ? { color: iconColor } : undefined}
            aria-hidden="true"
          />
          {!collapsed && <span className="relative truncate">{label}</span>}
          {collapsed && <SidebarTooltip label={label} />}
        </>
      )}
    </NavLink>
  );
}

interface CategoryNavItemProps {
  category: Category;
  collapsed: boolean;
  isExpanded: boolean;
  isCategoryActive: boolean;
  activeTopicSlug: string | null;
  onToggleExpand: () => void;
  onNavigate?: () => void;
}

function CategoryNavItem({
  category,
  collapsed,
  isExpanded,
  isCategoryActive,
  activeTopicSlug,
  onToggleExpand,
  onNavigate,
}: CategoryNavItemProps) {
  const Icon = category.icon;
  const topics = getTopicsForCategory(category.slug);
  const hasTopics = topics.length > 0;

  // In collapsed mode: simple icon button with tooltip
  if (collapsed) {
    return (
      <NavLink
        to={`/categories/${category.slug}`}
        onClick={onNavigate}
        className={`group relative flex items-center justify-center rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
          isCategoryActive ? "text-accent" : "text-muted hover:text-ink"
        }`}
      >
        {isCategoryActive && (
          <span className="absolute inset-0 rounded-xl bg-accent/10" />
        )}
        <Icon
          className="relative h-[18px] w-[18px] shrink-0 transition-transform duration-200 group-hover:scale-110"
          style={{ color: category.accent }}
          aria-hidden="true"
        />
        <SidebarTooltip label={category.title} />
      </NavLink>
    );
  }

  return (
    <div className="space-y-0.5">
      {/* Category Row: clicking the entire row toggles expansion */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        onClick={onToggleExpand}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onToggleExpand();
          }
        }}
        className={`group relative flex w-full cursor-pointer select-none items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
          isCategoryActive && !isExpanded
            ? "text-accent"
            : isCategoryActive
              ? "text-accent font-semibold"
              : "text-muted hover:text-ink hover:bg-surface-2/60"
        }`}
      >
        {isCategoryActive && !isExpanded && (
          <span className="absolute inset-0 rounded-xl bg-accent/10" />
        )}

        {/* Category Icon + Title */}
        <div className="relative flex flex-1 items-center gap-3 truncate">
          <Icon
            className="h-[18px] w-[18px] shrink-0 transition-transform duration-200 group-hover:scale-110"
            style={{ color: category.accent }}
            aria-hidden="true"
          />
          <span className="truncate">{category.title}</span>
        </div>

        {/* Subtle expand/collapse chevron */}
        {hasTopics && (
          <span className="relative ml-2 rounded-md p-0.5 text-muted/60 transition group-hover:text-ink">
            <ChevronRight
              className={`h-4 w-4 transition-transform duration-200 ${
                isExpanded ? "rotate-90 text-ink" : ""
              }`}
            />
          </span>
        )}
      </div>

      {/* Expandable subcategories/topics list */}
      <AnimatePresence initial={false}>
        {isExpanded && hasTopics && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="overflow-hidden space-y-0.5 pl-6 pr-1"
          >
            {/* Overview link for category hub */}
            <NavLink
              to={`/categories/${category.slug}`}
              onClick={onNavigate}
              className={({ isActive }) =>
                `group relative flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors ${
                  isActive
                    ? "bg-accent/10 text-accent font-semibold"
                    : "text-muted/70 hover:bg-surface-2/60 hover:text-ink"
                }`
              }
            >
              <span className="h-1 w-1 rounded-full bg-muted/40 group-hover:bg-muted" />
              <span className="truncate">Overview</span>
            </NavLink>

            {/* Subcategories / Topics */}
            {topics.map((topic) => {
              const isTopicActive = activeTopicSlug === topic.meta.slug;
              return (
                <NavLink
                  key={topic.meta.slug}
                  to={`/notes/${topic.meta.slug}`}
                  onClick={onNavigate}
                  className={`group relative flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-[13.5px] font-medium transition-colors ${
                    isTopicActive
                      ? "bg-accent/10 text-accent font-semibold"
                      : "text-muted hover:bg-surface-2/60 hover:text-ink"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full transition-colors ${
                      isTopicActive
                        ? "bg-accent"
                        : "bg-muted/40 group-hover:bg-muted"
                    }`}
                  />
                  <span className="truncate">{topic.meta.title}</span>
                </NavLink>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function SidebarTooltip({
  label,
  shortcut,
}: {
  label: string;
  shortcut?: string;
}) {
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 hidden -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink shadow-lift group-hover:flex"
    >
      <span>{label}</span>
      {shortcut && (
        <kbd className="rounded border border-line bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-muted">
          {shortcut}
        </kbd>
      )}
    </span>
  );
}
