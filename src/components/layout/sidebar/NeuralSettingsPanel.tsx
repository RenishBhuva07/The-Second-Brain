import type { ReactNode } from 'react';
import { NeuralCoreArtwork } from './NeuralCoreArtwork';

interface NeuralSettingsPanelProps {
  collapsed: boolean;
  children: ReactNode;
}

/**
 * 5-layer Neural Core container for the sticky bottom Settings & Collapse dock.
 * Light-tinted crystalline surface in light themes and adapted dark surface in
 * dark themes, with clipped Neural Core technical engraving on the right side.
 */
export function NeuralSettingsPanel({
  collapsed,
  children,
}: NeuralSettingsPanelProps) {
  if (collapsed) {
    return (
      <div
        data-testid="sidebar-utility-panel"
        className="shrink-0 px-2.5 pb-2.5 pt-1"
      >
        <div
          className="relative rounded-[16px] p-px"
          style={{
            background: 'var(--ncd-settings-rim)',
            boxShadow: 'var(--ncd-settings-shadow)',
          }}
        >
          <div
            className="relative flex flex-col items-center gap-1 rounded-[15px] p-1"
            style={{ background: 'var(--ncd-settings-bg)' }}
          >
            {children}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="sidebar-utility-panel"
      className="shrink-0 px-2.5 pb-2.5 pt-1"
    >
      <div
        className="relative rounded-[17px] p-px"
        style={{
          background: 'var(--ncd-settings-rim)',
          boxShadow: 'var(--ncd-settings-shadow)',
        }}
      >
        <div
          className="relative rounded-[16px] p-1"
          style={{ background: 'var(--ncd-settings-bg)' }}
        >
          {/* Clipped decorative Neural Core artwork layer */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-[16px]"
          >
            <NeuralCoreArtwork />
          </div>

          <div className="ncd-utility-box relative z-10 space-y-0.5">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
