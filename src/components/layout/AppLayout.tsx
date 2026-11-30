import { Outlet, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { Sidebar } from '@/components/layout/Sidebar';
import { MobileTopBar } from '@/components/layout/MobileTopBar';
import { useSettings } from '@/context/SettingsContext';
import { NoteEditorModal } from '@/components/notes/NoteEditorModal';

export function AppLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const { pathname, hash } = useLocation();
  const { settings } = useSettings();
  const collapsed = settings.sidebarCollapsed;

  useEffect(() => {
    if (!hash) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname, hash]);

  return (
    <div className="min-h-screen bg-canvas">
      <Sidebar drawerOpen={drawerOpen} onCloseDrawer={() => setDrawerOpen(false)} />
      <div className={`min-h-screen transition-[padding] duration-300 ease-out ${collapsed ? 'lg:pl-[76px]' : 'lg:pl-[264px]'}`}>
        <MobileTopBar onOpenMenu={() => setDrawerOpen(true)} />
        <main key={pathname} className="animate-fade-up px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
          <Outlet />
        </main>
      </div>

      {/* Global Floating Action Button for New Note */}
      <button
        type="button"
        onClick={() => setCreateModalOpen(true)}
        aria-label="Create new note"
        className="fixed bottom-6 right-6 z-40 flex items-center gap-2 rounded-full bg-accent px-4 py-3 text-sm font-semibold text-white shadow-lift transition hover:scale-105 hover:bg-accent/90 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 active:scale-95 sm:bottom-8 sm:right-8 sm:px-5 sm:py-3.5"
        style={{
          bottom: 'max(1.5rem, calc(1.5rem + env(safe-area-inset-bottom, 0px)))',
          right: 'max(1.5rem, calc(1.5rem + env(safe-area-inset-right, 0px)))',
        }}
      >
        <Plus className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span>New Note</span>
      </button>

      {/* Full-screen New Note Modal */}
      <NoteEditorModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
      />
    </div>
  );
}
