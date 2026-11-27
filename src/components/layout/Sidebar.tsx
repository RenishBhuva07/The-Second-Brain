import { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Link, NavLink } from 'react-router-dom';
import {
  Bookmark,
  FolderTree,
  History,
  Library,
  LayoutDashboard,
  NotebookPen,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  X,
  type LucideIcon,
} from 'lucide-react';
import { categories } from '@/data/categories';
import { useSettings } from '@/context/SettingsContext';
import { useSearch } from '@/context/SearchContext';

interface SidebarProps {
  drawerOpen: boolean;
  onCloseDrawer: () => void;
}

export function Sidebar({ drawerOpen, onCloseDrawer }: SidebarProps) {
  const { settings, updateSettings } = useSettings();
  const collapsed = settings.sidebarCollapsed;

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseDrawer();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, onCloseDrawer]);

  return (
    <>
      <aside
        aria-label="Primary"
        className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-surface transition-[width] duration-300 ease-out lg:flex ${collapsed ? 'w-[76px]' : 'w-[264px]'}`}
      >
        <SidebarContent
          collapsed={collapsed}
          onToggleCollapsed={() => updateSettings({ sidebarCollapsed: !collapsed })}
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
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 34 }}
              aria-label="Navigation"
              className="fixed inset-y-0 left-0 z-50 flex w-[280px] max-w-[85vw] flex-col border-r border-line bg-surface shadow-lift lg:hidden"
            >
              <SidebarContent collapsed={false} onNavigate={onCloseDrawer} onClose={onCloseDrawer} />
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

function SidebarContent({ collapsed, onNavigate, onClose, onToggleCollapsed }: SidebarContentProps) {
  const { openSearch } = useSearch();
  const shortcutLabel = /Mac|iPhone|iPad/.test(navigator.platform) ? '\u2318F' : 'Ctrl F';

  return (
    <div className="flex h-full flex-col">
      <div className={`flex h-16 shrink-0 items-center border-b border-line px-4 ${collapsed ? 'justify-center' : 'justify-between'}`}>
        <Link to="/" onClick={onNavigate} aria-label="The Second Brain home" className="flex items-center gap-3 rounded-xl">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-canvas shadow-soft">
            <NotebookPen className="h-5 w-5" aria-hidden="true" />
          </span>
          {!collapsed && (
            <span className="flex flex-col leading-none">
              <span className="text-[15px] font-bold tracking-tight text-ink">The Second Brain</span>
              <span className="mt-1 text-[11px] text-muted">Your Knowledge. Your Rules.</span>
            </span>
          )}
        </Link>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Close navigation" className="rounded-lg p-2 text-muted transition hover:bg-surface-2 hover:text-ink">
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <div className="p-3">
        <button
          type="button"
          onClick={openSearch}
          aria-label="Search notes"
          title={collapsed ? 'Search notes' : undefined}
          className={`flex w-full items-center gap-3 rounded-xl border border-line bg-canvas px-3 py-2.5 text-sm text-muted transition hover:border-accent/40 hover:text-ink ${collapsed ? 'justify-center' : ''}`}
        >
          <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
          {!collapsed && (
            <>
              <span className="flex-1 text-left">Search notes</span>
              <kbd className="rounded-md border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] text-muted">{shortcutLabel}</kbd>
            </>
          )}
        </button>
      </div>

      <nav aria-label="Main" className="scrollbar-thin flex-1 space-y-6 overflow-y-auto px-3 pb-4">
        <NavSection label="Library" collapsed={collapsed}>
          <NavItem to="/" end icon={LayoutDashboard} label="Dashboard" collapsed={collapsed} onNavigate={onNavigate} />
          <NavItem to="/notes" icon={Library} label="All Notes" collapsed={collapsed} onNavigate={onNavigate} />
          <NavItem to="/bookmarks" icon={Bookmark} label="Bookmarks" collapsed={collapsed} onNavigate={onNavigate} />
          <NavItem to="/recent" icon={History} label="Recently Viewed" collapsed={collapsed} onNavigate={onNavigate} />
        </NavSection>

        <NavSection label="Technology" collapsed={collapsed}>
          <NavItem to="/categories" end icon={FolderTree} label="Categories" collapsed={collapsed} onNavigate={onNavigate} />
          {categories.map((category) => (
            <NavItem
              key={category.slug}
              to={`/categories/${category.slug}`}
              icon={category.icon}
              iconColor={category.accent}
              label={category.title}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          ))}
        </NavSection>
      </nav>

      <div className="space-y-1 border-t border-line p-3">
        <NavItem to="/settings" icon={Settings} label="Settings" collapsed={collapsed} onNavigate={onNavigate} />
        {onToggleCollapsed && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-ink ${collapsed ? 'justify-center' : ''}`}
          >
            {collapsed ? <PanelLeftOpen className="h-[18px] w-[18px]" /> : <PanelLeftClose className="h-[18px] w-[18px]" />}
            {!collapsed && <span>Collapse sidebar</span>}
          </button>
        )}
      </div>
    </div>
  );
}

function NavSection({ label, collapsed, children }: { label: string; collapsed: boolean; children: React.ReactNode }) {
  return (
    <div>
      {collapsed ? (
        <div className="mx-3 mb-2 h-px bg-line" aria-hidden="true" />
      ) : (
        <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{label}</p>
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

function NavItem({ to, label, icon: Icon, iconColor, collapsed, end, onNavigate }: NavItemProps) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      className={({ isActive }) =>
        `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
          isActive ? 'text-accent' : 'text-muted hover:text-ink'
        } ${collapsed ? 'justify-center' : ''}`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span
              layoutId="sidebar-active-indicator"
              className="absolute inset-0 rounded-xl bg-accent/10"
              transition={{ type: 'spring', stiffness: 400, damping: 35 }}
            />
          )}
          <Icon
            className="relative h-[18px] w-[18px] shrink-0 transition-transform duration-200 group-hover:scale-110"
            style={iconColor ? { color: iconColor } : undefined}
            aria-hidden="true"
          />
          {!collapsed && <span className="relative truncate">{label}</span>}
        </>
      )}
    </NavLink>
  );
}
