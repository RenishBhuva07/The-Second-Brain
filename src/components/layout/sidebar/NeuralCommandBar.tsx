import type { ReactNode } from 'react';
import { Search } from 'lucide-react';
import { KeyboardShortcut } from '@/components/ui/KeyboardShortcut';
import { SyncStatusIndicator } from '@/components/layout/SyncStatusIndicator';

interface NeuralCommandBarProps {
  collapsed: boolean;
  onOpenSearch: () => void;
  collapsedSearchTooltip?: ReactNode;
}

/**
 * Coordinated Neural Command Bar housing two independently accessible controls:
 * Search Notes and Cloud Sync. Uses width-aware layout rules (.ncd-command-bar-inner)
 * so compact vertical geometry is preserved until 216px is available.
 */
export function NeuralCommandBar({
  collapsed,
  onOpenSearch,
  collapsedSearchTooltip,
}: NeuralCommandBarProps) {
  return (
    <div data-testid="neural-command-bar" className="shrink-0 px-2.5 pb-2">
      <div
        className={`rounded-[14px] border border-line/80 bg-surface-2/50 p-1 shadow-xs ${
          collapsed ? 'flex flex-col items-center gap-1' : 'ncd-command-bar-inner'
        }`}
      >
        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Search notes"
          className={`group relative flex h-9 items-center gap-2 rounded-[10px] border border-line/85 bg-surface/95 text-sm text-muted transition-colors duration-150 hover:border-accent/40 hover:text-ink ${
            collapsed ? 'w-full justify-center px-0' : 'ncd-search-btn'
          }`}
        >
          <Search
            className="h-4 w-4 shrink-0 transition-colors group-hover:text-ink"
            aria-hidden="true"
          />
          {!collapsed && (
            <>
              <span className="ncd-search-text min-w-0 flex-1 truncate whitespace-nowrap text-left text-[13px]">
                Search notes
              </span>
              <KeyboardShortcut
                keys={['mod', 'F']}
                variant="elevated"
                className="ncd-search-kbd shrink-0"
              />
            </>
          )}
          {collapsed && collapsedSearchTooltip}
        </button>
        <SyncStatusIndicator />
      </div>
    </div>
  );
}
