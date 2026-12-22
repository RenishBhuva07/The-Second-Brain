import type { ReactNode } from 'react';
import { NeuralNexusArtwork } from './NeuralNexusArtwork';

interface NeuralLibraryPanelProps {
  collapsed: boolean;
  children: ReactNode;
}

/**
 * 5-layer Neural Nexus navigation container for the Library section:
 * 1. Theme-aware base gradient surface (--ncd-panel-bg)
 * 2. 1px illuminated outer rim (--ncd-panel-rim)
 * 3. Subtle upper-edge optical reflection
 * 4. Clipped static Neural Nexus orbital/synaptic artwork
 * 5. Restrained ambient elevation (--ncd-panel-shadow)
 */
export function NeuralLibraryPanel({
  collapsed,
  children,
}: NeuralLibraryPanelProps) {
  if (collapsed) {
    return (
      <div
        data-testid="neural-library-panel"
        className="relative rounded-[16px] p-px"
        style={{
          background: 'var(--ncd-panel-rim)',
          boxShadow: 'var(--ncd-panel-shadow)',
        }}
      >
        <div
          className="relative flex flex-col items-center gap-1 rounded-[15px] p-1.5"
          style={{ background: 'var(--ncd-panel-bg)' }}
        >
          {children}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="neural-library-panel"
      className="relative rounded-[19px] p-px"
      style={{
        background: 'var(--ncd-panel-rim)',
        boxShadow: 'var(--ncd-panel-shadow)',
      }}
    >
      <div
        className="relative rounded-[18px] p-2"
        style={{ background: 'var(--ncd-panel-bg)' }}
      >
        {/* Clipped decorative artwork layer */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[18px]"
        >
          <NeuralNexusArtwork />
        </div>

        <p
          className="ncd-section-label relative z-10 mb-1 px-2 pt-0.5 text-[10.5px] font-semibold uppercase tracking-[0.15em] whitespace-nowrap"
          style={{ color: 'var(--ncd-panel-label)' }}
        >
          Library
        </p>
        <div className="ncd-library-box relative z-10 space-y-0.5">{children}</div>
      </div>
    </div>
  );
}
