import type { ComponentType } from 'react';

export type CategoryArtworkVariant = 'page' | 'hero';

export interface DomainBlueprintProps {
  /** Unique per-instance ID prefix so SVG <defs> never collide across page + hero. */
  uid: string;
  /** Active category accent hex/color string. */
  accent: string;
  /** Surface fill used inside hollow nodes so crossing blueprint lines knock out cleanly. */
  surfaceFill: string;
  /** Rendering variant ('page' for full-bleed backdrop, 'hero' for concentrated card watermark). */
  variant: CategoryArtworkVariant;
}

export type DomainBlueprintComponent = ComponentType<DomainBlueprintProps>;

export interface CategoryArtworkConfig {
  slug: string;
  title: string;
  component: DomainBlueprintComponent;
}

/**
 * Theme-aware CSS token strokes reused by every Neural Blueprint illustration.
 * Follows NeuralConsciousnessArtwork's dual-tone organic/structural + accent grammar.
 */
export const BP_INK = 'rgb(var(--color-ink))';
export const BP_MUTED = 'rgb(var(--color-muted))';
export const BP_ACCENT_2 = 'rgb(var(--color-accent-2))';

/**
 * Shared 1200x800 sculptural canvas:
 * - `page` exposes the full 1200x800 composition with outer bleed past edges.
 * - `hero` frames 80..1200 horizontally and 95..705 vertically so the central
 *   sculpture sits visibly in the open center-right of CategoryHero while
 *   the right wing frames and bleeds behind/around the interactive visualizer.
 */
export const BLUEPRINT_VIEWBOX: Record<CategoryArtworkVariant, string> = {
  page: '0 0 1200 800',
  hero: '80 95 1120 610',
};
