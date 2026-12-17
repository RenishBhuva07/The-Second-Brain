import { useContext, useMemo } from 'react';
import {
  Eye,
  EyeOff,
  Focus,
  Globe,
  List,
  Maximize2,
  RotateCcw,
  Search,
  Tag,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CategoryDropdown } from '@/components/ui/CategoryDropdown';
import { NotesContext } from '@/context/NotesContext';
import { useCategories } from '@/context/CategoryContext';
import type { NeuralGraphFilters } from '@/lib/neuralGraph';
import type { Topic } from '@/types/content';

export interface NeuralGraphControlsProps {
  filters: NeuralGraphFilters;
  showLabels: boolean;
  viewMode?: 'graph' | 'list';
  compact?: boolean;
  hasSelectedOrFocus?: boolean;
  topics?: Topic[];
  onSearchChange: (q: string) => void;
  onCategoryChange: (cat: string) => void;
  onToggleDisconnected: () => void;
  onToggleLabels: () => void;
  onLocalDepthChange: (depth: 1 | 2 | 3) => void;
  onSwitchToGlobal: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitView: () => void;
  onResetView: () => void;
  onToggleViewMode?: () => void;
  onExpand?: () => void;
}

export function NeuralGraphControls({
  filters,
  showLabels,
  viewMode = 'graph',
  compact = false,
  topics,
  onSearchChange,
  onCategoryChange,
  onToggleDisconnected,
  onToggleLabels,
  onLocalDepthChange,
  onSwitchToGlobal,
  onZoomIn,
  onZoomOut,
  onFitView,
  onResetView,
  onToggleViewMode,
  onExpand,
}: NeuralGraphControlsProps) {
  const notesContext = useContext(NotesContext);
  const { activeCategories } = useCategories();
  const activeTopics = useMemo(() => {
    const source = topics ?? notesContext?.notes;
    if (!source) return undefined;
    return source.filter((note) => !note.meta.isArchived);
  }, [topics, notesContext?.notes]);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* Search by title */}
      {!compact && (
        <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <input
            type="text"
            value={filters.searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search notes by title..."
            aria-label="Search graph notes by title"
            className="w-full rounded-xl border border-line bg-surface py-1.5 pl-8 pr-7 text-xs text-ink outline-none transition placeholder:text-muted focus:border-accent"
          />
          {filters.searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear graph search"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted hover:text-ink"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      )}

      {/* Category Filter */}
      <CategoryDropdown
        value={filters.category}
        onChange={onCategoryChange}
        categories={activeCategories}
        topics={activeTopics}
        ariaLabel="Filter graph by category"
      />

      {/* Global vs Local Mode + Depth */}
      {!compact && filters.mode === 'local' && (
        <div className="inline-flex items-center gap-1 rounded-xl border border-accent/30 bg-accent/10 p-0.5">
          <button
            type="button"
            onClick={onSwitchToGlobal}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-accent transition hover:bg-surface"
            title="Return to global graph"
          >
            <Globe className="h-3 w-3" aria-hidden="true" />
            <span>Global</span>
          </button>
          <span className="inline-flex items-center gap-1 px-1.5 text-[11px] font-semibold text-ink">
            <Focus className="h-3 w-3 text-accent" aria-hidden="true" />
            Depth:
          </span>
          {([1, 2, 3] as const).map((depth) => (
            <button
              key={depth}
              type="button"
              onClick={() => onLocalDepthChange(depth)}
              aria-pressed={filters.localDepth === depth}
              className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold transition ${
                filters.localDepth === depth
                  ? 'bg-accent text-canvas'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {depth}
            </button>
          ))}
        </div>
      )}

      {/* Disconnected Notes Toggle */}
      {!compact && (
        <button
          type="button"
          onClick={onToggleDisconnected}
          aria-pressed={filters.showDisconnected}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
            filters.showDisconnected
              ? 'border-line bg-surface text-ink hover:border-accent/40'
              : 'border-accent/40 bg-accent/10 text-accent'
          }`}
          title="Show or hide disconnected notes"
        >
          {filters.showDisconnected ? (
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span>{filters.showDisconnected ? 'Isolated: Shown' : 'Isolated: Hidden'}</span>
        </button>
      )}

      {/* Toggle Labels */}
      <button
        type="button"
        onClick={onToggleLabels}
        aria-pressed={showLabels}
        className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition ${
          showLabels
            ? 'border-accent/40 bg-accent/10 text-accent'
            : 'border-line bg-surface text-muted hover:text-ink'
        }`}
        title="Toggle note labels"
      >
        <Tag className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">Labels</span>
      </button>

      {/* Canvas Zoom / Fit / Reset Controls */}
      {viewMode === 'graph' && (
        <div className="inline-flex items-center rounded-xl border border-line bg-surface p-0.5">
          <button
            type="button"
            onClick={onZoomIn}
            aria-label="Zoom in graph"
            title="Zoom in"
            className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onZoomOut}
            aria-label="Zoom out graph"
            title="Zoom out"
            className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onFitView}
            aria-label="Fit graph to viewport"
            title="Fit to viewport"
            className="rounded-lg px-2 py-1 text-[11px] font-semibold text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            Fit
          </button>
          {!compact && (
            <button
              type="button"
              onClick={onResetView}
              aria-label="Reset graph view and filters"
              title="Reset view"
              className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Accessible List View Toggle */}
      {onToggleViewMode && (
        <button
          type="button"
          onClick={onToggleViewMode}
          aria-pressed={viewMode === 'list'}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition ${
            viewMode === 'list'
              ? 'border-accent bg-accent text-canvas'
              : 'border-line bg-surface text-ink hover:border-accent/40'
          }`}
          title="Switch between visual graph and accessible list view"
        >
          <List className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{viewMode === 'list' ? 'Visual Graph' : 'List View'}</span>
        </button>
      )}

      {/* Expand Graph CTA (preview only) */}
      {onExpand && (
        <button
          type="button"
          onClick={onExpand}
          className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-xs font-semibold text-canvas shadow-soft transition hover:opacity-90 active:scale-95"
        >
          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Expand Graph</span>
        </button>
      )}
    </div>
  );
}
