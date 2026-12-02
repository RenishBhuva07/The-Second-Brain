import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Sidebar } from '@/components/layout/Sidebar';
import { MobileTopBar } from '@/components/layout/MobileTopBar';
import { useSettings } from '@/context/SettingsContext';
import { useSearch } from '@/context/SearchContext';
import { NoteEditorModal } from '@/components/notes/NoteEditorModal';
import { NewNoteFab } from '@/components/ui/NewNoteFab';
import { resolveSingleKeyNavigationTarget } from '@/lib/keyboardShortcuts';

export function AppLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();
  const { settings } = useSettings();
  const { isOpen: isSearchOpen } = useSearch();
  const collapsed = settings.sidebarCollapsed;

  useEffect(() => {
    if (!hash) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname, hash]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const targetPath = resolveSingleKeyNavigationTarget(event, pathname, {
        enabled: settings.singleKeyNavigation && !createModalOpen,
        isSearchOpen,
      });
      if (!targetPath) return;

      event.preventDefault();
      setDrawerOpen(false);
      navigate(targetPath);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pathname, navigate, settings.singleKeyNavigation, createModalOpen, isSearchOpen]);

  return (
    <div className="min-h-screen bg-canvas">
      <Sidebar drawerOpen={drawerOpen} onCloseDrawer={() => setDrawerOpen(false)} />
      <div className={`min-h-screen transition-[padding] duration-300 ease-out ${collapsed ? 'lg:pl-[76px]' : 'lg:pl-[264px]'}`}>
        <div id="dashboard-background-slot" aria-hidden="true" />
        <div id="category-background-slot" aria-hidden="true" />
        <MobileTopBar onOpenMenu={() => setDrawerOpen(true)} />
        <main key={pathname} className="relative z-10 animate-fade-up px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
          <Outlet />
        </main>
      </div>

      {/* Extraordinary Global Floating Action Button for New Note */}
      <NewNoteFab onClick={() => setCreateModalOpen(true)} />

      {/* Full-screen New Note Modal */}
      <NoteEditorModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
      />
    </div>
  );
}
