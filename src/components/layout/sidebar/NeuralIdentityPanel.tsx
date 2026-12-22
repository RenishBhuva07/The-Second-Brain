import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';

interface NeuralIdentityPanelProps {
  collapsed: boolean;
  onNavigate?: () => void;
  onClose?: () => void;
  collapsedTooltip?: ReactNode;
}

/**
 * 5-layer Neural Identity Panel for the sidebar branding header.
 * Preserves BrandLogo (36x36), ReagaVintage project name (20px), and tagline (11px).
 * Uses container-query layout classes (.ncd-identity-link / .ncd-identity-text) so
 * expanded text is removed from layout below 256px and the logo stays centered.
 */
export function NeuralIdentityPanel({
  collapsed,
  onNavigate,
  onClose,
  collapsedTooltip,
}: NeuralIdentityPanelProps) {
  return (
    <div data-testid="neural-identity-panel" className="shrink-0 px-2 pt-2.5 pb-1.5">
      <div
        className="relative rounded-[17px] p-px"
        style={{
          background: 'var(--ncd-identity-rim)',
          boxShadow: 'var(--ncd-identity-shadow)',
        }}
      >
        <div
          className={`relative flex min-h-[54px] items-center rounded-[16px] py-2 ${
            collapsed ? 'justify-center px-1.5' : 'justify-between px-2.5'
          }`}
          style={{ background: 'var(--ncd-identity-bg)' }}
        >
          {/* Subtle clipped corner orbital arcs */}
          {!collapsed && (
            <div
              aria-hidden="true"
              className="ncd-identity-artwork pointer-events-none absolute inset-0 overflow-hidden rounded-[16px]"
            >
              <svg
                viewBox="0 0 240 60"
                fill="none"
                preserveAspectRatio="xMaxYMid slice"
                aria-hidden="true"
                focusable="false"
                className="h-full w-full opacity-[0.11] select-none"
              >
                <circle
                  cx="228"
                  cy="10"
                  r="34"
                  stroke="var(--ncd-identity-arc)"
                  strokeWidth="0.9"
                />
                <circle
                  cx="228"
                  cy="10"
                  r="20"
                  stroke="var(--ncd-identity-arc)"
                  strokeWidth="0.85"
                  strokeDasharray="2.5 4"
                />
                <circle cx="195" cy="14" r="1.5" fill="var(--ncd-identity-arc)" />
              </svg>
            </div>
          )}

          <Link
            to="/"
            onClick={onNavigate}
            aria-label="The Second Brain home"
            className={`group relative z-10 flex items-center rounded-xl ${
              collapsed ? 'justify-center' : 'ncd-identity-link min-w-0 flex-1'
            }`}
          >
            <BrandLogo className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-soft transition-transform duration-200 group-hover:scale-105" />
            {!collapsed && (
              <span className="ncd-identity-text flex min-w-0 flex-col leading-none">
                <span className="font-brand text-xl font-semibold tracking-wide text-ink whitespace-nowrap">
                  The Second Brain
                </span>
                <span className="mt-1 text-[11px] text-muted whitespace-nowrap">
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
              className="relative z-10 ml-1 shrink-0 rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
