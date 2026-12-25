import {
  useEffect,
  useLayoutEffect,
  useState,
  useMemo,
  useCallback,
  useRef,
  useId,
  memo,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { NavLink, useLocation } from "react-router-dom";
import {
  Bookmark,
  ChevronRight,
  FolderTree,
  History,
  Library,
  LayoutDashboard,
  MessagesSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Star,
  Telescope,
  type LucideIcon,
} from "lucide-react";
import { useCategories } from "@/context/CategoryContext";
import { KeyboardShortcut } from "@/components/ui/KeyboardShortcut";
import { NeuralIdentityPanel } from "@/components/layout/sidebar/NeuralIdentityPanel";
import { NeuralCommandBar } from "@/components/layout/sidebar/NeuralCommandBar";
import { NeuralLibraryPanel } from "@/components/layout/sidebar/NeuralLibraryPanel";
import { NeuralMasteryPanel } from "@/components/layout/sidebar/NeuralMasteryPanel";
import { NeuralKnowledgePanel } from "@/components/layout/sidebar/NeuralKnowledgePanel";
import { NeuralSettingsPanel } from "@/components/layout/sidebar/NeuralSettingsPanel";
import { CategoryIdentityWatermark } from "@/components/layout/sidebar/CategoryIdentityWatermark";
import { NeuralEnergyArtwork } from "@/components/layout/sidebar/NeuralEnergyArtwork";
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

/**
 * Derives an accessible Neural Energy gradient and shadow from a category's
 * configured accent hex without mutating stored category metadata.
 */
function getCategoryEnergyStyle(accent: string): CSSProperties {
  return {
    background: `linear-gradient(135deg, color-mix(in srgb, ${accent} 80%, #111827) 0%, color-mix(in srgb, ${accent} 64%, #090d16) 100%)`,
    border: `1px solid color-mix(in srgb, ${accent} 45%, rgba(255, 255, 255, 0.35))`,
    boxShadow: `0 5px 14px -6px color-mix(in srgb, ${accent} 55%, transparent), inset 0 1px 0 rgba(255, 255, 255, 0.24)`,
    color: "#ffffff",
  };
}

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
        className={`ncd-sidebar-container fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-surface transition-[width] duration-300 ease-out lg:flex ${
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
              className="ncd-sidebar-container fixed inset-y-0 left-0 z-50 flex w-[280px] max-w-[85vw] flex-col border-r border-line bg-surface shadow-lift lg:hidden"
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
      <NeuralIdentityPanel
        collapsed={collapsed}
        onNavigate={onNavigate}
        onClose={onClose}
        collapsedTooltip={<SidebarTooltip label="The Second Brain" />}
      />

      <NeuralCommandBar
        collapsed={collapsed}
        onOpenSearch={openSearch}
        collapsedSearchTooltip={
          <SidebarTooltip label="Search notes" shortcutKeys={["mod", "F"]} />
        }
      />

      {/* Main navigation list */}
      <nav
        aria-label="Main"
        className="scrollbar-thin flex-1 space-y-2.5 overflow-y-auto px-2.5 pt-1 pb-2.5"
      >
        <NeuralLibraryPanel collapsed={collapsed}>
          <NavItem
            to="/"
            end
            icon={LayoutDashboard}
            label="Dashboard"
            surface="panel"
            shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/")?.key : undefined}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <NavItem
            to="/notes"
            end
            icon={Library}
            label="All Notes"
            surface="panel"
            shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/notes")?.key : undefined}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <NavItem
            to="/bookmarks"
            icon={Bookmark}
            label="Bookmarks"
            surface="panel"
            shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/bookmarks")?.key : undefined}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <NavItem
            to="/favorites"
            icon={Star}
            label="Favorites"
            surface="panel"
            shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/favorites")?.key : undefined}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <NavItem
            to="/recent"
            icon={History}
            label="Recently Viewed"
            surface="panel"
            shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/recent")?.key : undefined}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        </NeuralLibraryPanel>

        <NeuralMasteryPanel collapsed={collapsed}>
          <NavItem
            to="/neural-goals"
            icon={Telescope}
            label="Neural Goals"
            surface="panel"
            shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/neural-goals")?.key : undefined}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          <NavItem
            to="/neural-interview"
            icon={MessagesSquare}
            label="Neural Interview"
            surface="panel"
            shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/neural-interview")?.key : undefined}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        </NeuralMasteryPanel>

        <NeuralKnowledgePanel collapsed={collapsed}>
          <NavItem
            to="/categories"
            end
            icon={FolderTree}
            label="Categories"
            shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/categories")?.key : undefined}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
          {!collapsed && activeCategories.length > 0 && (
            <div className="mx-2 my-1 h-px bg-line/65" aria-hidden="true" />
          )}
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
        </NeuralKnowledgePanel>
      </nav>

      {/* Neural Core Settings & Collapse Utility Dock */}
      <NeuralSettingsPanel collapsed={collapsed}>
        <NavItem
          to="/settings"
          icon={Settings}
          iconClassName="duration-300 group-hover:rotate-45 motion-reduce:transition-none motion-reduce:group-hover:rotate-0"
          label="Settings"
          shortcut={showSingleKeyNav ? getSingleKeyNavShortcutForPath("/settings")?.key : undefined}
          collapsed={collapsed}
          onNavigate={onNavigate}
        />
        {onToggleCollapsed && (
          <>
            {!collapsed && (
              <div className="mx-2 my-0.5 h-px bg-line/55" aria-hidden="true" />
            )}
            <button
              type="button"
              onClick={onToggleCollapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className={`group relative flex items-center gap-2.5 rounded-[11px] text-sm font-medium text-muted transition-colors duration-150 hover:bg-surface/80 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 active:scale-[0.99] ${
                collapsed ? "h-10 w-10 justify-center px-0" : "ncd-nav-item min-h-[34px] w-full px-2.5 py-1"
              }`}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
              ) : (
                <PanelLeftClose className="h-[18px] w-[18px] shrink-0 transition-transform duration-150 group-hover:scale-105" aria-hidden="true" />
              )}
              {!collapsed && (
                <>
                  <span className="ncd-nav-text flex-1 truncate whitespace-nowrap text-left">
                    Collapse sidebar
                  </span>
                  <KeyboardShortcut
                    keys={["mod", "B"]}
                    variant="elevated"
                    className="ncd-nav-kbd shrink-0"
                  />
                </>
              )}
              {collapsed && (
                <SidebarTooltip
                  label="Expand sidebar"
                  shortcutKeys={["mod", "B"]}
                />
              )}
            </button>
          </>
        )}
      </NeuralSettingsPanel>
    </div>
  );
}



interface NavItemProps {
  to: string;
  label: string;
  icon: LucideIcon;
  iconColor?: string;
  iconClassName?: string;
  shortcut?: string;
  surface?: "panel" | "default";
  collapsed: boolean;
  end?: boolean;
  onNavigate?: () => void;
}

function NavItem({
  to,
  label,
  icon: Icon,
  iconColor,
  iconClassName,
  shortcut,
  surface = "default",
  collapsed,
  end,
  onNavigate,
}: NavItemProps) {
  const isPanel = surface === "panel";

  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      style={({ isActive }) => {
        if (isActive) {
          return { color: "var(--ncd-energy-ink)" };
        }
        if (isPanel) {
          return { color: "var(--ncd-panel-item)" };
        }
        return undefined;
      }}
      className={({ isActive }) => {
        const sizeClasses = collapsed
          ? "h-10 w-10 justify-center px-0"
          : "ncd-nav-item min-h-[44px] lg:min-h-[36px] px-2.5 py-1";

        if (isPanel) {
          return `group relative flex items-center gap-2.5 rounded-[11px] text-sm font-medium transition-colors duration-150 active:scale-[0.99] ${sizeClasses} ${
            isActive
              ? "font-semibold"
              : "hover:bg-[color:var(--ncd-panel-item-hover-bg)] hover:text-[color:var(--ncd-panel-item-hover-ink)]"
          }`;
        }

        return `group relative flex items-center gap-2.5 rounded-[11px] text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 active:scale-[0.99] ${sizeClasses} ${
          isActive
            ? "font-semibold"
            : "text-muted hover:bg-surface/75 hover:text-ink"
        }`;
      }}
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <span
              data-testid="neural-energy-active"
              className="pointer-events-none absolute inset-0 overflow-hidden rounded-[11px]"
              style={{
                background: "var(--ncd-energy-bg)",
                border: "1px solid var(--ncd-energy-border)",
                boxShadow: "var(--ncd-energy-shadow)",
              }}
            >
              {!collapsed && <NeuralEnergyArtwork />}
            </span>
          )}

          <Icon
            className={`relative h-[18px] w-[18px] shrink-0 transition-transform duration-150 group-hover:scale-105 ${iconClassName ?? ""}`}
            style={!isActive && iconColor ? { color: iconColor } : undefined}
            aria-hidden="true"
          />

          {!collapsed && (
            <>
              <span className="ncd-nav-text relative min-w-0 flex-1 truncate whitespace-nowrap">
                {label}
              </span>
              {shortcut && (
                <KeyboardShortcut
                  keys={[shortcut]}
                  fixedWidth
                  variant={isActive ? "onAccent" : isPanel ? "onPanel" : "default"}
                  className="ncd-nav-kbd relative ml-auto shrink-0"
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
        className={`group relative flex h-10 w-10 items-center justify-center rounded-xl text-sm font-medium transition-colors duration-150 ${
          isCategoryActive ? "text-accent" : "text-muted hover:bg-surface/75 hover:text-ink"
        }`}
      >
        {isCategoryActive && (
          <span
            className="pointer-events-none absolute inset-0 rounded-xl"
            style={{
              backgroundColor: `${category.accent}1a`,
              border: `1px solid ${category.accent}45`,
            }}
          />
        )}
        <Icon
          className="relative h-[18px] w-[18px] shrink-0 transition-transform duration-150 group-hover:scale-105"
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
      className={`relative overflow-hidden transition-all duration-200 ${
        isExpanded
          ? "my-0.5 rounded-[14px] border p-1"
          : "rounded-[10px]"
      }`}
      style={
        isExpanded
          ? {
              borderColor: `${category.accent}32`,
              backgroundColor: `color-mix(in srgb, ${category.accent} 5.5%, rgb(var(--color-surface)))`,
            }
          : undefined
      }
    >
      <CategoryIdentityWatermark
        icon={category.icon}
        accent={category.accent}
        isExpanded={isExpanded}
      />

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
        title={category.title}
        className={`ncd-category-row group relative z-10 flex min-h-[35px] w-full cursor-pointer select-none items-center justify-between rounded-[10px] px-2 py-1 transition-colors duration-150 active:scale-[0.99] ${
          isExpanded ? "hover:bg-surface/70" : "hover:bg-surface/75"
        } ${
          isCategoryActive && !activeTopicSlug
            ? "font-semibold"
            : isExpanded
              ? "text-ink font-medium"
              : "text-muted hover:text-ink"
        }`}
        style={
          isCategoryActive && !activeTopicSlug
            ? { color: category.accent }
            : undefined
        }
      >
        {isCategoryActive && !isExpanded && (
          <span
            className="pointer-events-none absolute inset-0 rounded-[10px]"
            style={{
              backgroundColor: `${category.accent}14`,
              border: `1px solid ${category.accent}30`,
            }}
          />
        )}

        {/* Category Icon Container + Title */}
        <div className="ncd-category-main relative flex min-w-0 flex-1 items-center gap-2">
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] transition-transform duration-150 group-hover:scale-105"
            style={{
              backgroundColor: `${category.accent}16`,
              border: `1px solid ${category.accent}26`,
            }}
          >
            <Icon
              className="h-3.5 w-3.5 shrink-0"
              style={{ color: category.accent }}
              aria-hidden="true"
            />
          </span>
          <span className="ncd-nav-text min-w-0 flex-1 truncate whitespace-nowrap text-[13.5px]">
            {category.title}
          </span>
        </div>

        {/* Note count pill & subtle expand/collapse chevron */}
        <div className="ncd-category-meta relative ml-1.5 flex shrink-0 items-center gap-1">
          {hasTopics && isExpanded && (
            <span
              className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums"
              style={{
                backgroundColor: `${category.accent}1c`,
                color: category.accent,
              }}
            >
              {topics.length}
            </span>
          )}
          <span className="rounded-md p-0.5 text-muted/65 transition group-hover:text-ink">
            <ChevronRight
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                isExpanded ? "rotate-90 text-ink" : ""
              }`}
              aria-hidden="true"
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
            className="relative z-10 overflow-hidden"
          >
            {/* Guide rail container */}
            <div
              className="ncd-cluster-children my-0.5 ml-[14px] space-y-0.5 border-l-[1.5px] pl-2.5 pb-0.5"
              style={{ borderColor: `${category.accent}42` }}
            >
              {/* Overview link for category hub */}
              <NavLink
                to={`/categories/${category.slug}`}
                end
                onClick={onNavigate}
                style={({ isActive }) =>
                  isActive
                    ? {
                        backgroundColor: `${category.accent}1a`,
                        border: `1px solid ${category.accent}38`,
                        color: category.accent,
                      }
                    : undefined
                }
                className={({ isActive }) =>
                  `group relative flex min-h-[30px] items-center gap-2 rounded-[9px] px-2 py-1 text-[13px] font-medium transition-colors duration-150 ${
                    isActive
                      ? "font-semibold"
                      : "text-muted hover:bg-surface/80 hover:text-ink"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full transition-colors ${
                        isActive ? "" : "bg-muted/40 group-hover:bg-muted"
                      }`}
                      style={{
                        backgroundColor: isActive ? category.accent : undefined,
                      }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate">Overview</span>
                  </>
                )}
              </NavLink>

              {/* Subcategories / Topics */}
              {topics.map((topic) => {
                const isTopicActive = activeTopicSlug === topic.meta.slug;
                return (
                  <NavLink
                    key={topic.meta.slug}
                    to={`/notes/${topic.meta.slug}`}
                    title={topic.meta.title}
                    onClick={onNavigate}
                    style={
                      isTopicActive
                        ? getCategoryEnergyStyle(category.accent)
                        : undefined
                    }
                    className={`group relative flex min-h-[30px] items-center gap-2 rounded-[9px] px-2 py-1 text-[13px] font-medium transition-colors duration-150 ${
                      isTopicActive
                        ? "font-semibold"
                        : "text-muted hover:bg-surface/80 hover:text-ink"
                    }`}
                  >
                    {isTopicActive && (
                      <span
                        data-testid="category-neural-energy-active"
                        className="pointer-events-none absolute inset-0 overflow-hidden rounded-[9px]"
                        aria-hidden="true"
                      >
                        <NeuralEnergyArtwork />
                      </span>
                    )}
                    <span
                      className={`relative h-1.5 w-1.5 shrink-0 rounded-full transition-colors ${
                        isTopicActive
                          ? "bg-white/95"
                          : "bg-muted/40 group-hover:bg-muted"
                      }`}
                      aria-hidden="true"
                    />
                    <span className="relative min-w-0 flex-1 truncate">
                      {topic.meta.title}
                    </span>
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

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

interface SidebarTooltipPosition {
  top: number;
  left: number;
  arrowTop: number;
  ready: boolean;
}

function SidebarTooltip({
  label,
  shortcutKeys,
}: {
  label: string;
  shortcutKeys?: readonly ShortcutToken[];
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<SidebarTooltipPosition>({
    top: 0,
    left: 0,
    arrowTop: 0,
    ready: false,
  });
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const tooltipId = useId();
  const { pathname } = useLocation();

  // Dismiss tooltip on route navigation
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Attach hover and keyboard focus listeners to the parent trigger element
  useEffect(() => {
    const trigger = anchorRef.current?.parentElement;
    if (!trigger) return;

    const handleOpen = () => setOpen(true);
    const handleClose = () => setOpen(false);

    trigger.addEventListener("mouseenter", handleOpen);
    trigger.addEventListener("mouseleave", handleClose);
    trigger.addEventListener("focus", handleOpen);
    trigger.addEventListener("blur", handleClose);

    return () => {
      trigger.removeEventListener("mouseenter", handleOpen);
      trigger.removeEventListener("mouseleave", handleClose);
      trigger.removeEventListener("focus", handleOpen);
      trigger.removeEventListener("blur", handleClose);
    };
  }, []);

  // Keep aria-describedby synchronized while tooltip is open
  useEffect(() => {
    const trigger = anchorRef.current?.parentElement;
    if (!trigger) return;

    if (open) {
      trigger.setAttribute("aria-describedby", tooltipId);
    } else if (trigger.getAttribute("aria-describedby") === tooltipId) {
      trigger.removeAttribute("aria-describedby");
    }

    return () => {
      if (trigger.getAttribute("aria-describedby") === tooltipId) {
        trigger.removeAttribute("aria-describedby");
      }
    };
  }, [open, tooltipId]);

  const updatePosition = useCallback(() => {
    const trigger = anchorRef.current?.parentElement;
    const tooltip = tooltipRef.current;
    if (!trigger || !tooltip || typeof window === "undefined") return;

    const anchorRect = trigger.getBoundingClientRect();
    if (anchorRect.width === 0 && anchorRect.height === 0) {
      setOpen(false);
      return;
    }

    const scrollParent = trigger.closest("nav");
    if (scrollParent) {
      const navRect = scrollParent.getBoundingClientRect();
      if (anchorRect.bottom <= navRect.top || anchorRect.top >= navRect.bottom) {
        setOpen(false);
        return;
      }
    }

    const sidebarEl = trigger.closest("aside");
    const sidebarRight = sidebarEl
      ? sidebarEl.getBoundingClientRect().right
      : anchorRect.right;

    const tw = tooltip.offsetWidth;
    const th = tooltip.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 10;
    const gap = 8;

    let left = sidebarRight + gap;
    if (left + tw > vw - margin) {
      left = Math.max(margin + 6, vw - tw - margin);
    }

    const iconCenterY = anchorRect.top + anchorRect.height / 2;
    const rawTop = iconCenterY - th / 2;
    const top = Math.max(margin, Math.min(rawTop, vh - th - margin));

    const arrowMin = Math.min(12, th / 2);
    const arrowMax = Math.max(arrowMin, th - 12);
    const arrowTop = Math.max(arrowMin, Math.min(iconCenterY - top, arrowMax));

    setPos({ top, left, arrowTop, ready: true });
  }, []);

  useIsomorphicLayoutEffect(() => {
    if (!open) {
      setPos((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    updatePosition();
  }, [open, label, shortcutKeys, updatePosition]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onScrollOrResize = () => updatePosition();

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScrollOrResize, {
      passive: true,
      capture: true,
    });
    window.addEventListener("resize", onScrollOrResize, { passive: true });

    const sidebarEl = anchorRef.current?.parentElement?.closest("aside");
    let resizeObserver: ResizeObserver | undefined;
    if (sidebarEl && typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => updatePosition());
      resizeObserver.observe(sidebarEl);
    }

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
      resizeObserver?.disconnect();
    };
  }, [open, updatePosition]);

  return (
    <>
      <span
        ref={anchorRef}
        aria-hidden="true"
        className="pointer-events-none hidden"
      />
      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            style={{
              position: "fixed",
              top: pos.top,
              left: pos.left,
              opacity: pos.ready ? 1 : 0,
              visibility: pos.ready ? "visible" : "hidden",
            }}
            className={`pointer-events-none z-[120] ${
              pos.ready ? "ncd-tooltip-enter" : ""
            }`}
          >
            <div className="relative flex items-center gap-2 whitespace-nowrap rounded-[8px] border border-line bg-surface px-[10px] py-[6px] text-xs font-medium text-ink shadow-lift">
              <span
                aria-hidden="true"
                style={{ top: pos.arrowTop }}
                className="pointer-events-none absolute -left-[5px] h-2 w-2 -translate-y-1/2 rotate-45 border-b border-l border-line bg-surface"
              />
              <span>{label}</span>
              {shortcutKeys && shortcutKeys.length > 0 && (
                <KeyboardShortcut keys={shortcutKeys} variant="elevated" />
              )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
