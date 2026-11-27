import { Outlet, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Sidebar } from '@/components/layout/Sidebar';
import { MobileTopBar } from '@/components/layout/MobileTopBar';
import { useSettings } from '@/context/SettingsContext';

export function AppLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false);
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
    </div>
  );
}
