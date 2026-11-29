import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSettings } from '@/context/SettingsContext';

export function useReadingProgress(): number {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let ticking = false;

    const update = () => {
      const scrollY = window.scrollY || document.documentElement.scrollTop;
      const total = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(total > 0 ? Math.min(1, Math.max(0, scrollY / total)) : 0);
      ticking = false;
    };

    const onScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(update);
        ticking = true;
      }
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', update);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && document.body) {
      resizeObserver = new ResizeObserver(() => {
        update();
      });
      resizeObserver.observe(document.body);
    }

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', update);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
    };
  }, []);

  return progress;
}

export function ReadingProgressBar({ progress }: { progress: number }) {
  const { settings } = useSettings();
  const collapsed = settings.sidebarCollapsed;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`fixed top-0 right-0 z-40 h-[3px] pointer-events-none transition-[left,opacity] duration-300 ease-out left-0 ${
        collapsed ? 'lg:left-[76px]' : 'lg:left-[264px]'
      } ${progress > 0 ? 'opacity-100' : 'opacity-0'}`}
      role="progressbar"
      aria-label="Reading progress"
      aria-valuenow={Math.round(progress * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      {/* Background track */}
      <div className="absolute inset-0 bg-line/30" />
      {/* Progress fill */}
      <div
        className="relative h-full bg-accent shadow-[0_0_8px_rgb(var(--color-accent)/0.6)] transition-[width] duration-150 ease-out"
        style={{ width: `${progress * 100}%` }}
      />
    </div>,
    document.body
  );
}
