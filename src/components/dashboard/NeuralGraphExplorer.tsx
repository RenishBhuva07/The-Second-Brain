import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ExternalLink, Focus, Network, X } from 'lucide-react';
import type { UseNeuralGraphResult } from '@/hooks/useNeuralGraph';
import type { NeuralGraphCanvasHandle } from './NeuralGraphCanvas';
import { NeuralGraphControls } from './NeuralGraphControls';
import { NeuralGraphNodeDetails } from './NeuralGraphNodeDetails';
import { NeuralGraphStats } from './NeuralGraphStats';

const LazyNeuralGraphCanvas = lazy(() =>
  import('./NeuralGraphCanvas').then((m) => ({ default: m.NeuralGraphCanvas }))
);

interface NeuralGraphExplorerProps {
  open: boolean;
  onClose: () => void;
  graphState: UseNeuralGraphResult;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function NeuralGraphExplorer({
  open,
  onClose,
  graphState,
}: NeuralGraphExplorerProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const canvasHandleRef = useRef<NeuralGraphCanvasHandle>(null);

  const [viewMode, setViewMode] = useState<'graph' | 'list'>('graph');

  const {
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

  // Manage focus restoration, focus trap, Escape key, and body scroll lock
  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 20);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null);

        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (
          document.activeElement === last ||
          !dialogRef.current.contains(document.activeElement)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown, true);
      document.body.style.overflow = prevOverflow;
      previousFocusRef.current?.focus();
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  const modal = (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="neural-graph-explorer-title"
      className="fixed inset-0 z-[90] flex flex-col bg-canvas/95 backdrop-blur-md"
    >
      {/* Top Bar */}
      <header className="flex flex-col gap-3 border-b border-line bg-surface px-4 py-3.5 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
              <Network className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="neural-graph-explorer-title"
                  className="truncate text-base font-bold text-ink sm:text-lg"
                >
                  Neural Knowledge Graph Explorer
                </h2>
                <span className="shrink-0 rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-semibold text-muted">
                  {filtered.stats.isFiltered ? 'Filtered view' : 'Complete graph'}
                </span>
              </div>
              <NeuralGraphStats stats={filtered.stats} className="mt-1" />
            </div>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close Neural Knowledge Graph Explorer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-ink transition hover:border-accent/40 hover:text-accent"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>

        <NeuralGraphControls
          filters={filters}
          showLabels={showLabels}
          viewMode={viewMode}
          onSearchChange={setSearchQuery}
          onCategoryChange={setCategory}
          onToggleDisconnected={() => setShowDisconnected(!filters.showDisconnected)}
          onToggleLabels={() => setShowLabels(!showLabels)}
          onLocalDepthChange={setLocalDepth}
          onSwitchToGlobal={switchToGlobal}
          onZoomIn={() => canvasHandleRef.current?.zoomIn()}
          onZoomOut={() => canvasHandleRef.current?.zoomOut()}
          onFitView={() => canvasHandleRef.current?.fitToView()}
          onResetView={() => {
            resetFilters();
            canvasHandleRef.current?.resetView();
          }}
          onToggleViewMode={() =>
            setViewMode((prev) => (prev === 'graph' ? 'list' : 'graph'))
          }
        />
      </header>

      {/* Main Explorer Area */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="relative min-h-0 flex-1 bg-canvas">
          {viewMode === 'graph' ? (
            filtered.nodes.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                <p className="text-sm font-semibold text-ink">
                  No notes match your current graph filters.
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-3 rounded-xl border border-line bg-surface px-3.5 py-1.5 text-xs font-semibold text-accent hover:border-accent"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center text-xs text-muted">
                    Loading interactive graph...
                  </div>
                }
              >
                <LazyNeuralGraphCanvas
                  ref={canvasHandleRef}
                  nodes={filtered.nodes}
                  edges={filtered.edges}
                  topologyKey={filtered.topologyKey}
                  selectedNodeId={selectedNodeId}
                  focusNodeId={filters.focusNodeId}
                  matchedSearchIds={filtered.matchedSearchIds}
                  showLabels={showLabels}
                  enableWheelZoom
                  allowTouchPan
                  onSelectNode={selectNode}
                />
              </Suspense>
            )
          ) : (
            /* Accessible List Alternative */
            <div className="scrollbar-thin h-full overflow-y-auto p-4 sm:p-6">
              {filtered.nodes.length === 0 ? (
                <p className="py-12 text-center text-sm text-muted">
                  No notes match your current filters.
                </p>
              ) : (
                <ul className="mx-auto max-w-4xl space-y-2">
                  {filtered.nodes.map((node) => (
                    <li
                      key={node.id}
                      className={`flex flex-col gap-2 rounded-2xl border p-3.5 sm:flex-row sm:items-center sm:justify-between ${
                        selectedNodeId === node.id
                          ? 'border-accent bg-accent/[0.06]'
                          : 'border-line bg-surface'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: node.color }}
                            aria-hidden="true"
                          />
                          <span className="text-xs font-medium text-muted">
                            {node.categoryTitle}
                          </span>
                          <span className="text-[11px] text-muted">
                            · {node.inDegree} in / {node.outDegree} out
                          </span>
                        </div>
                        <p className="mt-1 truncate text-sm font-semibold text-ink">
                          {node.title}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => selectNode(node.id)}
                          className="rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-xs font-medium text-ink hover:border-accent/40"
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            focusOnNode(node.id);
                            setViewMode('graph');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-2 px-2.5 py-1 text-xs font-medium text-ink hover:border-accent/40"
                        >
                          <Focus className="h-3 w-3 text-accent" aria-hidden="true" />
                          Focus
                        </button>
                        <Link
                          to={`/notes/${node.slug}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-xs font-semibold text-canvas hover:opacity-90"
                        >
                          Open
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Edge Legend Overlay */}
          {viewMode === 'graph' && (
            <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface/90 px-3 py-1.5 text-[11px] text-muted shadow-soft backdrop-blur-sm">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-4 bg-accent" aria-hidden="true" />
                <span>Neural Link ({filtered.stats.neuralLinkEdges})</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-0 w-4 border-t border-dashed border-muted"
                  aria-hidden="true"
                />
                <span>Related Concept ({filtered.stats.relatedNoteEdges})</span>
              </span>
            </div>
          )}
        </div>

        {/* Selected Node Details Side / Bottom Drawer */}
        {selectedNode && (
          <div className="scrollbar-thin max-h-[42vh] w-full overflow-y-auto border-t border-line bg-canvas p-4 lg:max-h-none lg:w-88 lg:w-[340px] lg:border-l lg:border-t-0">
            <NeuralGraphNodeDetails
              node={selectedNode}
              outgoing={selectedOutgoing}
              incoming={selectedIncoming}
              isFocused={
                filters.mode === 'local' && filters.focusNodeId === selectedNode.id
              }
              onFocusNode={focusOnNode}
              onSelectNode={selectNode}
              onClose={() => selectNode(null)}
            />
          </div>
        )}
      </div>
    </div>
  );

  return createPortal(modal, document.body);
}
