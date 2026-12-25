import { memo, useContext, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { SettingsContext } from '@/context/SettingsContext';
import { NeuralConsciousnessArtwork } from '@/components/dashboard/NeuralConsciousnessArtwork';
import { NeuralLibraryArtwork } from '@/components/notes/NeuralLibraryArtwork';
import { NeuralMemoryArtwork } from '@/components/bookmarks/NeuralMemoryArtwork';
import { NeuralHighlightsArtwork } from '@/components/favorites/NeuralHighlightsArtwork';
import { NeuralHorizonArtwork } from '@/components/neuralGoals/NeuralHorizonArtwork';
import { NeuralEchoArtwork } from '@/components/recent/NeuralEchoArtwork';
import { NeuralControlArtwork } from '@/components/settings/NeuralControlArtwork';
import { NeuralAtlasArtwork } from '@/components/categories/NeuralAtlasArtwork';
import { NeuralEloquenceArtwork } from '@/components/neuralInterview/NeuralEloquenceArtwork';

export const PAGE_BACKGROUND_SLOT_ID = 'dashboard-background-slot';

export type PageWatermarkVariant =
  | 'consciousness'
  | 'library'
  | 'bookmarks'
  | 'favorites'
  | 'goals'
  | 'recent'
  | 'settings'
  | 'atlas'
  | 'eloquence';

interface PageWatermarkBackgroundProps {
  variant: PageWatermarkVariant;
  testId?: string;
}

/**
 * Shared fixed, page-level background watermark renderer.
 * Portals into the AppLayout background slot outside `<main>` so route
 * fade/transform animations never establish a transient containing block,
 * keeping the artwork stationary while page content scrolls above it.
 */
export const PageWatermarkBackground = memo(function PageWatermarkBackground({
  variant,
  testId,
}: PageWatermarkBackgroundProps) {
  const settingsContext = useContext(SettingsContext);
  const collapsed = settingsContext?.settings.sidebarCollapsed ?? false;

  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(() =>
    typeof document !== 'undefined'
      ? document.getElementById(PAGE_BACKGROUND_SLOT_ID)
      : null
  );

  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    const slot = document.getElementById(PAGE_BACKGROUND_SLOT_ID);
    if (slot && slot !== portalTarget) {
      setPortalTarget(slot);
    }
  }, [portalTarget]);

  const resolvedTestId =
    testId ??
    (variant === 'consciousness'
      ? 'neural-consciousness-background'
      : variant === 'library'
        ? 'neural-library-background'
        : variant === 'bookmarks'
          ? 'neural-memory-background'
          : variant === 'favorites'
            ? 'neural-highlights-background'
            : variant === 'goals'
              ? 'neural-horizon-background'
              : variant === 'recent'
                ? 'neural-echo-background'
                : variant === 'settings'
                  ? 'neural-control-background'
                  : variant === 'eloquence'
                    ? 'neural-eloquence-background'
                    : 'neural-atlas-background');

  const atmosphereBackground =
    variant === 'bookmarks'
      ? 'var(--nm-atmosphere, var(--nc-atmosphere))'
      : variant === 'favorites'
        ? 'var(--nh-atmosphere, var(--nc-atmosphere))'
        : variant === 'goals'
          ? 'var(--ng-atmosphere, var(--nc-atmosphere))'
          : variant === 'recent'
            ? 'var(--ne-atmosphere, var(--nc-atmosphere))'
            : variant === 'settings'
              ? 'var(--nct-atmosphere, var(--nc-atmosphere))'
              : variant === 'atlas'
                ? 'var(--na-atmosphere, var(--nc-atmosphere))'
                : 'var(--nc-atmosphere)';

  const layer = (
    <div
      aria-hidden="true"
      data-testid={resolvedTestId}
      className={`pointer-events-none fixed inset-x-0 top-14 bottom-0 z-0 select-none overflow-hidden transition-[left] duration-300 ease-out motion-reduce:transition-none lg:top-0 ${
        collapsed ? 'lg:left-[76px]' : 'lg:left-[264px]'
      }`}
    >
      {/* Subtle radial atmospheric depth */}
      <div
        className="absolute inset-0"
        style={{ background: atmosphereBackground }}
      />

      {/* Full-bleed, right-anchored page watermark stage */}
      <div className="nc-artwork-stage relative h-full w-full overflow-hidden">
        {variant === 'consciousness' ? (
          <NeuralConsciousnessArtwork className="absolute top-1/2 -translate-y-1/2 right-[-8%] h-auto w-[134%] max-w-none aspect-[948/878] sm:right-[-16px] sm:h-[96%] sm:w-auto lg:right-[-8px] lg:h-[108%]" />
        ) : variant === 'library' ? (
          <NeuralLibraryArtwork className="absolute top-[-2%] right-[-10%] h-auto w-[124%] max-w-none aspect-[860/770] sm:top-[-4%] sm:right-[-24px] sm:h-[90%] sm:w-auto lg:top-[-3%] lg:right-[-18px] lg:h-[98%]" />
        ) : variant === 'bookmarks' ? (
          <NeuralMemoryArtwork className="absolute top-[-2%] right-[-10%] h-auto w-[124%] max-w-none aspect-[860/770] sm:top-[-4%] sm:right-[-24px] sm:h-[90%] sm:w-auto lg:top-[-3%] lg:right-[-18px] lg:h-[98%]" />
        ) : variant === 'favorites' ? (
          <NeuralHighlightsArtwork className="absolute top-[-2%] right-[-10%] h-auto w-[124%] max-w-none aspect-[860/770] sm:top-[-4%] sm:right-[-24px] sm:h-[90%] sm:w-auto lg:top-[-3%] lg:right-[-18px] lg:h-[98%]" />
        ) : variant === 'goals' ? (
          <NeuralHorizonArtwork className="absolute top-[-2%] right-[-10%] h-auto w-[124%] max-w-none aspect-[860/770] sm:top-[-4%] sm:right-[-24px] sm:h-[90%] sm:w-auto lg:top-[-3%] lg:right-[-18px] lg:h-[98%]" />
        ) : variant === 'recent' ? (
          <NeuralEchoArtwork className="absolute top-[-2%] right-[-10%] h-auto w-[124%] max-w-none aspect-[860/770] sm:top-[-4%] sm:right-[-24px] sm:h-[90%] sm:w-auto lg:top-[-3%] lg:right-[-18px] lg:h-[98%]" />
        ) : variant === 'settings' ? (
          <NeuralControlArtwork className="absolute top-[-2%] right-[-10%] h-auto w-[124%] max-w-none aspect-[860/770] sm:top-[-4%] sm:right-[-24px] sm:h-[90%] sm:w-auto lg:top-[-3%] lg:right-[-18px] lg:h-[98%]" />
        ) : variant === 'eloquence' ? (
          <NeuralEloquenceArtwork className="absolute top-[-2%] right-[-10%] h-auto w-[124%] max-w-none aspect-[860/770] sm:top-[-4%] sm:right-[-24px] sm:h-[90%] sm:w-auto lg:top-[-3%] lg:right-[-18px] lg:h-[98%]" />
        ) : (
          <NeuralAtlasArtwork className="absolute top-[-2%] right-[-10%] h-auto w-[124%] max-w-none aspect-[860/770] sm:top-[-4%] sm:right-[-24px] sm:h-[90%] sm:w-auto lg:top-[-3%] lg:right-[-18px] lg:h-[98%]" />
        )}
      </div>
    </div>
  );

  return portalTarget ? createPortal(layer, portalTarget) : layer;
});
