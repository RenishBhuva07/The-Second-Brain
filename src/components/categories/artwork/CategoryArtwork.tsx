import { memo, useContext, useId, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { SettingsContext } from '@/context/SettingsContext';
import { resolveCategoryArtwork } from './artworkRegistry';
import type { CategoryArtworkVariant } from './types';

export const CATEGORY_BACKGROUND_SLOT_ID = 'category-background-slot';

export interface CategoryArtworkProps {
  /** Category slug (e.g. 'dsa', 'javascript', 'react'). */
  category: string;
  /** Rendering mode: full-bleed 'page' background or concentrated 'hero' watermark. */
  variant: CategoryArtworkVariant;
  /** Optional accent color override; defaults to the category's registered accent. */
  accent?: string;
  /** Optional className merged onto the outer wrapper. */
  className?: string;
}

/**
 * Neural Blueprint category artwork renderer.
 * - `variant="page"` portals into `#category-background-slot` outside `<main>`
 *   so route animations never break fixed viewport placement, keeping the artwork
 *   anchored flush against the top, bottom, and right edges of the main viewport.
 * - `variant="hero"` anchors directly inside `CategoryHero` independent of card
 *   padding, spanning the card width with left-fading masking so the central
 *   sculpture remains clearly visible alongside the interactive visualizer.
 */
export const CategoryArtwork = memo(function CategoryArtwork({
  category,
  variant,
  accent,
  className = '',
}: CategoryArtworkProps) {
  const uid = useId().replace(/:/g, '');
  const settingsContext = useContext(SettingsContext);
  const collapsed = settingsContext?.settings.sidebarCollapsed ?? false;

  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(() =>
    variant === 'page' && typeof document !== 'undefined'
      ? document.getElementById(CATEGORY_BACKGROUND_SLOT_ID)
      : null
  );

  useLayoutEffect(() => {
    if (variant !== 'page' || typeof document === 'undefined') return;
    const slot = document.getElementById(CATEGORY_BACKGROUND_SLOT_ID);
    if (slot && slot !== portalTarget) {
      setPortalTarget(slot);
    }
  }, [variant, portalTarget]);

  const resolved = resolveCategoryArtwork(category, accent);
  const Blueprint = resolved.Component;

  if (variant === 'hero') {
    return (
      <div
        aria-hidden="true"
        data-testid={`category-artwork-hero-${resolved.slug}`}
        className={`pointer-events-none absolute inset-0 z-0 select-none overflow-hidden rounded-[inherit] ${className}`}
      >
        <div className="nb-artwork-stage-hero absolute inset-0 overflow-hidden">
          <Blueprint
            uid={uid}
            accent={resolved.accent}
            surfaceFill="rgb(var(--color-surface))"
            variant="hero"
          />
        </div>
      </div>
    );
  }

  const pageLayer = (
    <div
      aria-hidden="true"
      data-testid={`category-artwork-page-${resolved.slug}`}
      className={`pointer-events-none fixed inset-x-0 top-14 bottom-0 z-0 select-none overflow-hidden transition-[left] duration-300 ease-out motion-reduce:transition-none lg:top-0 ${
        collapsed ? 'lg:left-[76px]' : 'lg:left-[264px]'
      } ${className}`}
    >
      {/* Ultra-subtle right-anchored radial atmospheric depth matching Dashboard */}
      <div
        className="absolute inset-0"
        style={{
          background: `radial-gradient(circle at 76% 48%, color-mix(in srgb, ${resolved.accent} 6%, transparent) 0%, color-mix(in srgb, ${resolved.accent} 2.5%, transparent) 44%, transparent 74%)`,
        }}
      />

      {/* Full-bleed, right-anchored Neural Blueprint stage */}
      <div className="nb-artwork-stage-page absolute inset-0 overflow-hidden">
        <Blueprint
          uid={uid}
          accent={resolved.accent}
          surfaceFill="rgb(var(--color-canvas))"
          variant="page"
        />
      </div>
    </div>
  );

  return portalTarget ? createPortal(pageLayer, portalTarget) : pageLayer;
});
