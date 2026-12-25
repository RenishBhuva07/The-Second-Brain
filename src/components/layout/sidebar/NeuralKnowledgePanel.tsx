import type { ReactNode } from 'react';
import { NeuralAtlasArtwork } from './NeuralAtlasArtwork';

interface NeuralKnowledgePanelProps {
  collapsed: boolean;
  children: ReactNode;
}

/**
 * Crystalline 5-layer Neural Atlas navigation container for the Knowledge section:
 * 1. Frosted white-to-icy-blue (light) or adapted dark-surface gradient (--ncd-knowledge-bg)
 * 2. 1px delicate glass-like outer rim (--ncd-knowledge-rim)
 * 3. Soft ambient elevation & upper-edge highlight (--ncd-knowledge-shadow)
 * 4. Clipped static Neural Atlas SVG artwork
 * 5. Clear foreground navigation layer
 */
export function NeuralKnowledgePanel({
  collapsed,
  children,
}: NeuralKnowledgePanelProps) {
  if (collapsed) {
    return (
      <div className="flex flex-col items-center">
        <div className="mx-2 mb-2 h-px w-8 bg-line" aria-hidden="true" />
        <div className="flex flex-col items-center gap-1">{children}</div>
      </div>
    );
  }

  return (
    <div
      data-testid="neural-knowledge-section"
      className="relative rounded-[19px] p-px"
      style={{
        background: 'var(--ncd-knowledge-rim)',
        boxShadow: 'var(--ncd-knowledge-shadow)',
      }}
    >
      <div
        className="relative rounded-[18px] p-1.5"
        style={{ background: 'var(--ncd-knowledge-bg)' }}
      >
        {/* Clipped decorative Neural Atlas artwork layer */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-[18px]"
        >
          <NeuralAtlasArtwork />
        </div>

        <p className="ncd-section-label relative z-10 mb-1 px-2 pt-0.5 text-[10.5px] font-semibold uppercase tracking-[0.15em] text-muted/80 whitespace-nowrap">
          Knowledge
        </p>
        <div className="ncd-knowledge-box relative z-10 space-y-0.5">{children}</div>
      </div>
    </div>
  );
}
