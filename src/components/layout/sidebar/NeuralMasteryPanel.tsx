import type { ReactNode } from 'react';
import { NeuralMasteryArtwork } from './NeuralMasteryArtwork';

interface NeuralMasteryPanelProps {
  collapsed: boolean;
  children: ReactNode;
}

/**
 * 5-layer Neural Ascension navigation container for the Mastery section:
 * 1. Deep graphite-to-midnight base gradient surface (--ncd-mastery-bg)
 * 2. 1px illuminated glass-like outer rim (--ncd-mastery-rim)
 * 3. Subtle upper-edge optical reflection via inset shadow
 * 4. Clipped static Neural Ascension SVG artwork
 * 5. Restrained ambient elevation (--ncd-mastery-shadow)
 */
export function NeuralMasteryPanel({
  collapsed,
  children,
}: NeuralMasteryPanelProps) {
  if (collapsed) {
    return (
      <div
        data-testid="neural-mastery-panel"
        className="relative rounded-[16px] p-px"
        style={{
          background: 'var(--ncd-mastery-rim)',
          boxShadow: 'var(--ncd-mastery-shadow)',
        }}
      >
        <div
          className="relative flex flex-col items-center gap-1 rounded-[15px] p-1.5"
          style={{ background: 'var(--ncd-mastery-bg)' }}
        >
          {children}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="neural-mastery-panel"
      className="relative rounded-[19px] p-px"
      style={{
        background: 'var(--ncd-mastery-rim)',
        boxShadow: 'var(--ncd-mastery-shadow)',
      }}
    >
      <div
        className="relative rounded-[18px] p-2"
        style={{ background: 'var(--ncd-mastery-bg)' }}
      >
        {/* Clipped decorative artwork layer */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[18px]"
        >
          <NeuralMasteryArtwork />
        </div>

        <p
          className="ncd-section-label relative z-10 mb-1 px-2 pt-0.5 text-[10.5px] font-semibold uppercase tracking-[0.15em] whitespace-nowrap"
          style={{ color: 'var(--ncd-panel-label)' }}
        >
          Mastery
        </p>
        <div className="ncd-mastery-box relative z-10 space-y-0.5">{children}</div>
      </div>
    </div>
  );
}
