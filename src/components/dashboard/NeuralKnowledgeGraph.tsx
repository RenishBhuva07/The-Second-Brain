import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, List, Maximize2, Network } from 'lucide-react';
import { useNeuralGraph } from '@/hooks/useNeuralGraph';
import type { NeuralGraphCanvasHandle } from './NeuralGraphCanvas';
import { NeuralGraphControls } from './NeuralGraphControls';
import { NeuralGraphNodeDetails } from './NeuralGraphNodeDetails';
import { NeuralGraphStats } from './NeuralGraphStats';
import { Skeleton } from '@/components/ui/Skeleton';

const LazyNeuralGraphCanvas = lazy(() =>
  import('./NeuralGraphCanvas').then((m) => ({ default: m.NeuralGraphCanvas }))
);

const LazyNeuralGraphExplorer = lazy(() =>
  import('./NeuralGraphExplorer').then((m) => ({ default: m.NeuralGraphExplorer }))
);

export function NeuralKnowledgeGraph() {
  const sectionRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<NeuralGraphCanvasHandle>(null);

  const [hasEnteredViewport, setHasEnteredViewport] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [previewMode, setPreviewMode] = useState<'graph' | 'list'>('graph');

  const graphState = useNeuralGraph();
  const {
    loading,
    filtered,
    filters,
    showLabels,
    selectedNodeId,
    selectedNode,
    selectedOutgoing,
    selectedIncoming,
    setSearchQuery,
    setCategory,
    setShowDisconnected,
    setShowLabels,
    setLocalDepth,
    selectNode,
    focusOnNode,
    switchToGlobal,
    resetFilters,
  } = graphState;

  // Viewport-based lazy loading so dashboard initial paint pays zero graph cost
  useEffect(() => {
    if (hasEnteredViewport) return;
    const target = sectionRef.current;
    if (!target || typeof IntersectionObserver === 'undefined') {
      setHasEnteredViewport(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setHasEnteredViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px 0px' }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [hasEnteredViewport]);

  const handleOpenExplorer = () => {
    setHasEnteredViewport(true);
    setIsExpanded(true);
  };

  return (
    <section
      ref={sectionRef}
      aria-labelledby="neural-knowledge-graph-heading"
      className="mt-10 rounded-3xl border border-line bg-surface p-5 shadow-soft sm:p-6"
    >
      {/* Header & Stats */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/15 text-accent">
              <Network className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2
              id="neural-knowledge-graph-heading"
              className="text-xl font-bold text-ink"
            >
              Neural Knowledge Graph
            </h2>
            <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-semibold text-muted">
              {filtered.stats.isFiltered ? 'Filtered' : 'Complete graph'}
            </span>
          </div>

          <NeuralGraphStats stats={filtered.stats} className="mt-1.5" />
        </div>

        <NeuralGraphControls
          compact
          filters={filters}
          showLabels={showLabels}
          viewMode={previewMode}
          onSearchChange={setSearchQuery}
          onCategoryChange={setCategory}
          onToggleDisconnected={() => setShowDisconnected(!filters.showDisconnected)}
          onToggleLabels={() => setShowLabels(!showLabels)}
          onLocalDepthChange={setLocalDepth}
          onSwitchToGlobal={switchToGlobal}
          onZoomIn={() => canvasRef.current?.zoomIn()}
          onZoomOut={() => canvasRef.current?.zoomOut()}
          onFitView={() => canvasRef.current?.fitToView()}
          onResetView={resetFilters}
          onToggleViewMode={() =>
            setPreviewMode((prev) => (prev === 'graph' ? 'list' : 'graph'))
          }
          onExpand={handleOpenExplorer}
        />
      </div>

      {/* Preview Body */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div
          className={`relative overflow-hidden rounded-2xl border border-line bg-canvas/70 ${
            selectedNode ? 'lg:col-span-8' : 'lg:col-span-12'
          }`}
          style={{ height: 340 }}
        >
          {loading && filtered.nodes.length === 0 ? (
            <div role="status" aria-live="polite" aria-busy="true" aria-label="Loading knowledge graph" className="flex h-full w-full items-center justify-center p-4">
              <span className="sr-only">Loading knowledge graph</span>
              <Skeleton className="h-full w-full rounded-xl bg-surface-2/60" />
            </div>
          ) : filtered.nodes.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <p className="text-sm font-semibold text-ink">
                No notes available for the selected filter.
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-2 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-accent hover:border-accent"
              >
                Reset filter
              </button>
            </div>
          ) : previewMode === 'list' ? (
            <div className="scrollbar-thin h-full overflow-y-auto p-3 space-y-1.5">
              {filtered.nodes.map((node) => (
                <div
                  key={node.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() => selectNode(node.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: node.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate text-xs font-semibold text-ink hover:text-accent">
                      {node.title}
                    </span>
                    <span className="shrink-0 text-[11px] text-muted">
                      ({node.degree})
                    </span>
                  </button>
                  <Link
                    to={`/notes/${node.slug}`}
                    aria-label={`Open ${node.title}`}
                    className="shrink-0 rounded-lg p-1 text-muted hover:bg-surface-2 hover:text-accent"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              ))}
            </div>
          ) : !hasEnteredViewport ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-muted">
              <Network className="h-6 w-6 text-accent/60" aria-hidden="true" />
              <span>Preparing Neural Knowledge Graph...</span>
            </div>
          ) : (
            <Suspense
              fallback={
                <div role="status" aria-live="polite" aria-busy="true" aria-label="Loading graph engine" className="flex h-full w-full items-center justify-center p-4">
                  <span className="sr-only">Loading graph engine</span>
                  <Skeleton className="h-full w-full rounded-xl bg-surface-2/60" />
                </div>
              }
            >
              <LazyNeuralGraphCanvas
                ref={canvasRef}
                nodes={filtered.nodes}
                edges={filtered.edges}
                topologyKey={filtered.topologyKey}
                selectedNodeId={selectedNodeId}
                focusNodeId={filters.focusNodeId}
                matchedSearchIds={filtered.matchedSearchIds}
                showLabels={showLabels}
                paused={isExpanded}
                enableWheelZoom={false}
                allowTouchPan={false}
                onSelectNode={selectNode}
              />
            </Suspense>
          )}

          {/* Subtle Legend & Tip */}
          {previewMode === 'graph' && filtered.nodes.length > 0 && (
            <div className="pointer-events-none absolute bottom-2.5 left-2.5 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface/90 px-2.5 py-1 text-[10px] text-muted shadow-soft backdrop-blur-sm">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-3.5 bg-accent" aria-hidden="true" />
                <span>Neural Link</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-0 w-3.5 border-t border-dashed border-muted"
                  aria-hidden="true"
                />
                <span>Related Concept</span>
              </span>
            </div>
          )}

          {/* Quick Expand Floating Trigger */}
          <button
            type="button"
            onClick={handleOpenExplorer}
            aria-label="Open full-screen graph explorer"
            className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface/90 px-2.5 py-1 text-[11px] font-semibold text-ink shadow-soft backdrop-blur-sm transition hover:border-accent hover:text-accent"
          >
            <Maximize2 className="h-3 w-3" aria-hidden="true" />
            <span>Full Screen</span>
          </button>
        </div>

        {/* Selected Node Details Panel in Preview */}
        {selectedNode && (
          <div className="scrollbar-thin max-h-[340px] overflow-y-auto lg:col-span-4">
            <NeuralGraphNodeDetails
              node={selectedNode}
              outgoing={selectedOutgoing}
              incoming={selectedIncoming}
              isFocused={
                filters.mode === 'local' && filters.focusNodeId === selectedNode.id
              }
              onFocusNode={(id) => {
                focusOnNode(id);
                setIsExpanded(true);
              }}
              onSelectNode={selectNode}
              onClose={() => selectNode(null)}
            />
          </div>
        )}
      </div>

      {/* Accessible hint footer */}
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5 text-xs leading-relaxed text-muted">
        <p className="m-0">
          Click or tap any note node to inspect connections, or use{' '}
          <span className="inline whitespace-nowrap">
            <button
              type="button"
              onClick={() =>
                setPreviewMode((prev) => (prev === 'graph' ? 'list' : 'graph'))
              }
              aria-pressed={previewMode === 'list'}
              className="inline-flex items-center gap-1 rounded-sm align-baseline font-semibold leading-relaxed text-accent transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            >
              <List className="h-3.5 w-3.5 shrink-0 self-center" aria-hidden="true" />
              <span className="self-baseline">
                {previewMode === 'graph' ? 'accessible list view' : 'visual graph'}
              </span>
            </button>
            <span>.</span>
          </span>
        </p>
        {filtered.stats.totalEdges === 0 && filtered.stats.totalNodes > 0 && (
          <p className="m-0">
            No explicit links yet — insert a Neural Link inside any note to connect concepts.
          </p>
        )}
      </div>

      {/* Full-Screen Explorer Modal (Lazy-loaded when opened) */}
      {isExpanded && (
        <Suspense fallback={null}>
          <LazyNeuralGraphExplorer
            open={isExpanded}
            onClose={() => setIsExpanded(false)}
            graphState={graphState}
          />
        </Suspense>
      )}
    </section>
  );
}
