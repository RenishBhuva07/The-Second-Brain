import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { NeuralInfinityArtwork } from './NeuralInfinityArtwork';

interface NeuralIdentityPanelProps {
  collapsed: boolean;
  onNavigate?: () => void;
  onClose?: () => void;
  collapsedTooltip?: ReactNode;
}

/**
 * 5-layer Neural Infinity Branding Panel for the sidebar header.
 * Mirrors how the active Dashboard navigation item is framed inside the dark
 * Library container:
 * - Outer 1px rim (--ncd-panel-rim)
 * - Bold ~3.5px dark Library-derived frame (--ncd-panel-bg / --ncd-panel-shadow)
 * - Inner signature active-navigation gradient (--ncd-identity-bg) with thin
 *   illuminated glass border (--ncd-energy-border) and specular highlight
 * - Right-anchored Neural Infinity artwork
 *
 * Preserves BrandLogo (36x36), ReagaVintage project name (20px), and tagline (11px).
 */
export function NeuralIdentityPanel({
  collapsed,
  onNavigate,
  onClose,
  collapsedTooltip,
}: NeuralIdentityPanelProps) {
  return (
    <div data-testid="neural-identity-panel" className="shrink-0 px-2 pt-2.5 pb-1.5">
      {/* Outer 1px Library rim */}
      <div
        className="ncd-brand-card relative rounded-[18px] p-px"
        style={{
          background: 'var(--ncd-panel-rim)',
          boxShadow: 'var(--ncd-panel-shadow)',
        }}
      >
        {/* Bold 3.5px dark Library-derived outer frame */}
        <div
          className="relative rounded-[17px] p-[3.5px]"
          style={{ background: 'var(--ncd-panel-bg)' }}
        >
          {/* Inner signature active-navigation gradient card with illuminated glass border */}
          <div
            className={`relative flex min-h-[50px] items-center overflow-hidden rounded-[13.5px] py-1.5 ${
              collapsed ? 'justify-center px-1' : 'justify-between px-2'
            }`}
            style={{
              background: 'var(--ncd-identity-bg)',
              border: '1px solid var(--ncd-energy-border)',
              boxShadow: 'var(--ncd-identity-shadow)',
            }}
          >
            {/* Neural Infinity background artwork, hover shine & subtle left-side readability scrim */}
            {!collapsed && (
              <div
                aria-hidden="true"
                className="ncd-identity-artwork pointer-events-none absolute inset-0 overflow-hidden rounded-[12.5px]"
              >
                <div className="ncd-brand-sheen absolute inset-0" />
                <NeuralInfinityArtwork />
                <div className="pointer-events-none absolute inset-y-0 left-0 w-[58%] bg-gradient-to-r from-black/15 via-black/5 to-transparent" />
              </div>
            )}

            <Link
              to="/"
              onClick={onNavigate}
              aria-label="The Second Brain home"
              className={`group relative z-10 flex items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent ${
                collapsed ? 'justify-center' : 'ncd-identity-link min-w-0 flex-1'
              }`}
            >
              <BrandLogo className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-soft transition-transform duration-200 group-hover:scale-105" />
              {!collapsed && (
                <span className="ncd-identity-text flex min-w-0 flex-col leading-none">
                  <span className="font-brand text-xl font-semibold tracking-wide text-white whitespace-nowrap drop-shadow-[0_1px_1px_rgba(0,0,0,0.28)]">
                    The Second Brain
                  </span>
                  <span className="mt-1 text-[11px] text-white/85 whitespace-nowrap drop-shadow-[0_1px_1px_rgba(0,0,0,0.18)]">
                    Your Knowledge. Your Rules.
                  </span>
                </span>
              )}
              {collapsed && collapsedTooltip}
            </Link>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close navigation"
                className="relative z-10 ml-1 shrink-0 rounded-lg p-1.5 text-white/85 transition hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
