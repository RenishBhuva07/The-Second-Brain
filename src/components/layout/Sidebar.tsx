import { useEffect, useState, useMemo, useCallback, useRef, memo } from "react";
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
  Star,
  Telescope,
  X,
  type LucideIcon,
} from "lucide-react";
import { useCategories } from "@/context/CategoryContext";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { KeyboardShortcut } from "@/components/ui/KeyboardShortcut";
import { SyncStatusIndicator } from "@/components/layout/SyncStatusIndicator";
import {
  getSingleKeyNavShortcutForPath,
  type ShortcutToken,
} from "@/lib/keyboardShortcuts";
import type { Category, Topic } from "@/types/content";
import { useSettings } from "@/context/SettingsContext";
import { useSearch } from "@/context/SearchContext";
import { useNotes } from "@/context/NotesContext";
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
  const { settings, updateSettings } = useSettings();
  const showSingleKeyNav = settings.singleKeyNavigation;

  const { notes, getNoteBySlug } = useNotes();
  const { activeCategories, isHydrated } = useCategories();

  const topicsByCategory = useMemo(() => {
    const map = new Map<string, Topic[]>();
    for (const category of activeCategories) {
      map.set(category.slug, []);
    }
    for (const note of notes) {
      if (note.meta.isArchived) continue;
      const list = map.get(note.meta.category);
      if (list) {
        list.push(note as Topic);
      }
    }
    return map;
  }, [notes, activeCategories]);

  // Manage single expanded category state (accordion: only one open at a time)
  const [expandedCategory, setExpandedCategory] = useState<string | null>(
    () => {
      const saved = readStorage<string[] | string | null>(
        STORAGE_EXPANDED_CATEGORIES_KEY,
        null,
      );
      if (Array.isArray(saved)) {
        return saved.length > 0 ? saved[0] : null;
      }
      return typeof saved === "string" ? saved : null;
    },
  );

  // Track active topic and parent category from current URL
  const { activeCategorySlug, activeTopicSlug } = useMemo(() => {
    if (pathname.startsWith("/notes/")) {
      const topicSlug = pathname.replace("/notes/", "").split("/")[0];
      const topic = getNoteBySlug(topicSlug);
      if (topic) {
        return {
          activeCategorySlug: topic.meta.category,
          activeTopicSlug: topicSlug,
        };
      }
    }
    if (pathname.startsWith("/categories/")) {
      const categorySlug = pathname.replace("/categories/", "").split("/")[0];
      const isKnownActive = activeCategories.some((c) => c.slug === categorySlug);
      return {
        activeCategorySlug: isKnownActive ? categorySlug : null,
        activeTopicSlug: null,
      };
    }
    return {
      activeCategorySlug: null,
      activeTopicSlug: null,
    };
  }, [pathname, getNoteBySlug, activeCategories]);

  // Prune stale expanded category state when a category becomes inactive
  useEffect(() => {
    if (!isHydrated || !expandedCategory) return;
    if (!activeCategories.some((c) => c.slug === expandedCategory)) {
      setExpandedCategory(null);
      writeStorage(STORAGE_EXPANDED_CATEGORIES_KEY, []);
      updateSettings({ sidebarExpandedCategories: [] });
    }
  }, [isHydrated, expandedCategory, activeCategories, updateSettings]);

  // Track the last auto-expanded route target so manual collapses are never undone
  const lastAutoExpandedTarget = useRef<string | null>(null);

  // Auto-expand category when actively navigating to a new note or category overview
  useEffect(() => {
    if (!activeCategorySlug) return;
    const routeKey = `${activeCategorySlug}:${activeTopicSlug ?? "__overview__"}`;
    if (lastAutoExpandedTarget.current !== routeKey) {
      lastAutoExpandedTarget.current = routeKey;
      setExpandedCategory((prev) => {
        if (prev === activeCategorySlug) return prev;
        const nextList = [activeCategorySlug];
        writeStorage(STORAGE_EXPANDED_CATEGORIES_KEY, nextList);
        updateSettings({ sidebarExpandedCategories: nextList });
        return activeCategorySlug;
      });
    }
  }, [activeTopicSlug, activeCategorySlug, updateSettings]);

  const toggleCategory = useCallback((slug: string) => {
    setExpandedCategory((prev) => {
      const next = prev === slug ? null : slug;
      const nextList = next ? [next] : [];
      writeStorage(STORAGE_EXPANDED_CATEGORIES_KEY, nextList);
      updateSettings({ sidebarExpandedCategories: nextList });
      return next;
    });
  }, [updateSettings]);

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
              <span className="font-brand text-xl font-semibold tracking-wide text-ink">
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

      {/* Search action button + Database sync status */}
      <div
        className={`flex items-center gap-2 px-3 pt-3 pb-2 ${
          collapsed ? "flex-col" : ""
        }`}
      >
        <button
          type="button"
          onClick={openSearch}
          aria-label="Search notes"
          className={`group relative flex items-center gap-2.5 rounded-xl border border-line bg-canvas text-sm text-muted transition hover:border-accent/40 hover:text-ink ${
            collapsed ? "h-9 w-full justify-center px-0" : "h-9 min-w-0 flex-1 px-3"
          }`}
        >
          <Search className="h-4 w-4 shrink-0 transition-colors group-hover:text-ink" aria-hidden="true" />
          {!collapsed && (
            <>
              <span className="flex-1 truncate text-left text-[13px]">Search notes</span>
              <KeyboardShortcut keys={["mod", "F"]} variant="elevated" />
            </>
          )}
          {collapsed && (
            <SidebarTooltip label="Search notes" shortcutKeys={["mod", "F"]} />
          )}
        </button>
        <SyncStatusIndicator />
      </div>

      {/* Main navigation list */}
      <nav
        aria-label="Main"
        className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-3 pt-1 pb-4"
      >
        <NavSection label="Library" collapsed={collapsed}>
          <NavItem
            to="/"
            end
            icon={LayoutDashboard}
            label="Dashboard"
            shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/")?.key : undefined}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <NavItem
            to="/notes"
            end
            icon={Library}
            label="All Notes"
            shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/notes")?.key : undefined}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <NavItem
            to="/bookmarks"
            icon={Bookmark}
            label="Bookmarks"
            shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/bookmarks")?.key : undefined}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <NavItem
            to="/favorites"
            icon={Star}
            label="Favorites"
            shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/favorites")?.key : undefined}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <NavItem
            to="/recent"
            icon={History}
            label="Recently Viewed"
            shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/recent")?.key : undefined}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        </NavSection>

        <NavSection label="Knowledge" collapsed={collapsed}>
          <NavItem
            to="/neural-goals"
            icon={Telescope}
            label="Neural Goals"
            shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/neural-goals")?.key : undefined}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <NavItem
            to="/categories"
            end
            icon={FolderTree}
            label="Categories"
            shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/categories")?.key : undefined}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          {activeCategories.map((category) => (
            <CategoryNavItem
              key={category.slug}
              category={category}
              topics={topicsByCategory.get(category.slug) ?? []}
              collapsed={collapsed}
              isExpanded={expandedCategory === category.slug}
              isCategoryActive={activeCategorySlug === category.slug}
              activeTopicSlug={activeTopicSlug}
              onToggle={toggleCategory}
              onNavigate={onNavigate}
            />
          ))}
        </NavSection>
      </nav>

      {/* Footer */}
      <div className="space-y-1.5 border-t border-line p-3">
        <NavItem
          to="/settings"
          icon={Settings}
          label="Settings"
          shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/settings")?.key : undefined}
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
        {onToggleCollapsed && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={`group relative flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-ink ${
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
                <KeyboardShortcut keys={["mod", "B"]} variant="elevated" />
              </>
            )}
            {collapsed && (
              <SidebarTooltip
                label="Expand sidebar"
                shortcutKeys={["mod", "B"]}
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
        label !== "Library" ? (
          <div className="mx-2 mb-2 h-px bg-line" aria-hidden="true" />
        ) : null
      ) : (
        <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted/80">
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
  shortcut?: string;
  collapsed: boolean;
  end?: boolean;
  onNavigate?: () => void;
}

function NavItem({
  to,
  label,
  icon: Icon,
  iconColor,
  shortcut,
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
        `group relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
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
          {!collapsed && (
            <>
              <span className="relative flex-1 truncate">{label}</span>
              {shortcut && (
                <KeyboardShortcut
                  keys={[shortcut]}
                  fixedWidth
                  className="relative ml-auto"
                />
              )}
            </>
          )}
          {collapsed && (
            <SidebarTooltip
              label={label}
              shortcutKeys={shortcut ? [shortcut] : undefined}
            />
          )}
        </>
      )}
    </NavLink>
  );
}

interface CategoryNavItemProps {
  category: Category;
  topics: Topic[];
  collapsed: boolean;
  isExpanded: boolean;
  isCategoryActive: boolean;
  activeTopicSlug: string | null;
  onToggle: (slug: string) => void;
  onNavigate?: () => void;
}

const CategoryNavItem = memo(function CategoryNavItem({
  category,
  topics,
  collapsed,
  isExpanded,
  isCategoryActive,
  activeTopicSlug,
  onToggle,
  onNavigate,
}: CategoryNavItemProps) {
  const Icon = category.icon;
  const hasTopics = topics.length > 0;

  // In collapsed mode: simple icon button with tooltip
  if (collapsed) {
    return (
      <NavLink
        to={`/categories/${category.slug}`}
        onClick={onNavigate}
        className={`group relative flex items-center justify-center rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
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

  const handleToggle = () => {
    onToggle(category.slug);
  };

  return (
    <div
      className={`transition-all duration-200 ${
        isExpanded
          ? "rounded-2xl border p-1 shadow-xs my-1 bg-surface-2/50"
          : "rounded-xl"
      }`}
      style={
        isExpanded
          ? {
              borderColor: `${category.accent}45`,
              backgroundColor: `color-mix(in srgb, ${category.accent} 7%, rgb(var(--color-surface-2)))`,
            }
          : undefined
      }
    >
      {/* Category Row: clicking the entire row toggles expansion */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        onClick={handleToggle}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            handleToggle();
          }
        }}
        className={`group relative flex w-full cursor-pointer select-none items-center justify-between rounded-xl transition-colors ${
          isExpanded
            ? "px-2.5 py-2 hover:bg-surface/50"
            : "px-3 py-2 hover:bg-surface-2/60"
        } ${
          isCategoryActive
            ? "text-accent font-semibold"
            : isExpanded
              ? "text-ink font-semibold"
              : "text-muted hover:text-ink"
        }`}
      >
        {isCategoryActive && !isExpanded && (
          <span className="absolute inset-0 rounded-xl bg-accent/10" />
        )}

        {/* Category Icon + Title */}
        <div className="relative flex flex-1 items-center gap-2.5 truncate">
          <Icon
            className="h-[18px] w-[18px] shrink-0 transition-transform duration-200 group-hover:scale-110"
            style={{ color: category.accent }}
            aria-hidden="true"
          />
          <span className="truncate">{category.title}</span>
        </div>

        {/* Note count pill & subtle expand/collapse chevron */}
        <div className="relative ml-2 flex items-center gap-1.5">
          {hasTopics && isExpanded && (
            <span
              className="rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold"
              style={{
                backgroundColor: `${category.accent}1f`,
                color: category.accent,
              }}
            >
              {topics.length}
            </span>
          )}
          <span className="rounded-md p-0.5 text-muted/60 transition group-hover:text-ink">
            <ChevronRight
              className={`h-4 w-4 transition-transform duration-150 ${
                isExpanded ? "rotate-90 text-ink" : ""
              }`}
            />
          </span>
        </div>
      </div>

      {/* Expandable subcategories/topics list */}
      <AnimatePresence initial={false}>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            className="overflow-hidden"
          >
            {/* Guide rail container */}
            <div
              className="ml-4 pl-3 my-1 border-l-2 space-y-0.5 pb-0.5"
              style={{ borderColor: `${category.accent}45` }}
            >
              {/* Overview link for category hub */}
              <NavLink
                to={`/categories/${category.slug}`}
                end
                onClick={onNavigate}
                className={({ isActive }) =>
                  `group relative flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
                    isActive
                      ? "bg-accent/15 text-accent font-semibold"
                      : "text-muted hover:bg-surface/80 hover:text-ink"
                  }`
                }
              >
                <span className="h-1.5 w-1.5 rounded-full bg-muted/40 group-hover:bg-muted" />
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
                    className={`group relative flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors ${
                      isTopicActive
                        ? "bg-accent/15 text-accent font-semibold shadow-xs"
                        : "text-muted hover:bg-surface/80 hover:text-ink"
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
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

function SidebarTooltip({
  label,
  shortcutKeys,
}: {
  label: string;
  shortcutKeys?: readonly ShortcutToken[];
}) {
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 hidden -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink shadow-lift group-hover:flex"
    >
      <span>{label}</span>
      {shortcutKeys && shortcutKeys.length > 0 && (
        <KeyboardShortcut keys={shortcutKeys} variant="elevated" />
      )}
    </span>
  );
}
