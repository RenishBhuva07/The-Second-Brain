import { memo } from 'react';
import { FallbackBlueprint } from '../artwork/blueprints/FallbackBlueprint';

interface FallbackVisualProps {
  accent: string;
}

/**
 * Refined generic Neural Blueprint visual for custom or future categories
 * that do not have a domain-specific interactive visualizer.
 */
export const FallbackVisual = memo(function FallbackVisual({ accent }: FallbackVisualProps) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none flex h-full w-full items-center justify-end overflow-hidden opacity-90"
    >
      <FallbackBlueprint
        uid="hero-fallback"
        accent={accent}
        surfaceFill="rgb(var(--color-surface))"
        variant="hero"
      />
    </div>
  );
});
