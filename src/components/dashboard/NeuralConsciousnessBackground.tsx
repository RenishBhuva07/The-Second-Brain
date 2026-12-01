import { memo, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSettings } from '@/context/SettingsContext';
import { NeuralConsciousnessArtwork } from './NeuralConsciousnessArtwork';

export const DASHBOARD_BACKGROUND_SLOT_ID = 'dashboard-background-slot';

/**
 * Fixed, signature Neural Consciousness background mounted exclusively on the
 * Dashboard route. Portals into the AppLayout background slot outside `<main>`
 * so route fade/transform animations never establish a transient containing
 * block, keeping the artwork stationary while dashboard content scrolls above it.
 */
export const NeuralConsciousnessBackground = memo(
  function NeuralConsciousnessBackground() {
    const { settings } = useSettings();
    const collapsed = settings.sidebarCollapsed;

    const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(() =>
      typeof document !== 'undefined'
        ? document.getElementById(DASHBOARD_BACKGROUND_SLOT_ID)
        : null
    );

    useLayoutEffect(() => {
      if (typeof document === 'undefined') return;
      const slot = document.getElementById(DASHBOARD_BACKGROUND_SLOT_ID);
      if (slot && slot !== portalTarget) {
        setPortalTarget(slot);
      }
    }, [portalTarget]);

    const layer = (
      <div
        aria-hidden="true"
        data-testid="neural-consciousness-background"
        className={`pointer-events-none fixed inset-x-0 top-14 bottom-0 z-0 select-none overflow-hidden transition-[left] duration-300 ease-out motion-reduce:transition-none lg:top-0 ${
          collapsed ? 'lg:left-[76px]' : 'lg:left-[264px]'
        }`}
      >
        {/* Subtle radial atmospheric depth */}
        <div
          className="absolute inset-0"
          style={{ background: 'var(--nc-atmosphere)' }}
        />

        {/* Full-bleed, right-anchored Neural Consciousness artwork */}
        <div className="nc-artwork-stage relative h-full w-full overflow-hidden">
          <NeuralConsciousnessArtwork className="absolute top-1/2 -translate-y-1/2 right-[-8%] h-auto w-[134%] max-w-none aspect-[948/878] sm:right-[-16px] sm:h-[96%] sm:w-auto lg:right-[-8px] lg:h-[108%]" />
        </div>
      </div>
    );

    return portalTarget ? createPortal(layer, portalTarget) : layer;
  }
);
