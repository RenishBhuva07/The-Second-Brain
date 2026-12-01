import { Link } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ExternalLink,
  Focus,
  Link2,
  Sparkles,
  X,
} from 'lucide-react';
import { useUserData } from '@/context/UserDataContext';
import type { NeuralGraphNeighborLink, NeuralGraphNode } from '@/lib/neuralGraph';

export interface NeuralGraphNodeDetailsProps {
  node: NeuralGraphNode;
  outgoing: NeuralGraphNeighborLink[];
  incoming: NeuralGraphNeighborLink[];
  isFocused?: boolean;
  onFocusNode: (nodeId: string) => void;
  onSelectNode: (nodeId: string) => void;
  onClose?: () => void;
}

export function NeuralGraphNodeDetails({
  node,
  outgoing,
  incoming,
  isFocused = false,
  onFocusNode,
  onSelectNode,
  onClose,
}: NeuralGraphNodeDetailsProps) {
  const { readingProgress } = useUserData();
  const rawProgress = readingProgress[node.slug];
  const hasProgress = typeof rawProgress === 'number' && rawProgress > 0;
  const percent = hasProgress ? Math.round(rawProgress * 100) : 0;

  return (
    <aside
      aria-label={`Details for ${node.title}`}
      className="flex flex-col rounded-2xl border border-line bg-surface p-4 shadow-soft"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
            style={{
              backgroundColor: `${node.color}1f`,
              color: node.color,
            }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: node.color }}
              aria-hidden="true"
            />
            {node.categoryTitle}
          </span>
          <h3 className="mt-2 text-base font-bold leading-snug text-ink">{node.title}</h3>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close note details"
            className="rounded-lg p-1 text-muted transition hover:bg-surface-2 hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {node.description && (
        <p className="mt-2 text-xs leading-relaxed text-muted">{node.description}</p>
      )}

      {/* Reading Progress (if available) */}
      {hasProgress && (
        <div className="mt-3 rounded-xl border border-line/70 bg-canvas/50 p-2.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-muted">
            <span>Reading progress</span>
            <span className="font-semibold text-ink">{percent}%</span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-accent transition-all duration-300"
              style={{ width: `${percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Incoming / Outgoing Counts */}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-line/70 bg-surface-2/40 px-3 py-2">
          <p className="flex items-center gap-1 text-[11px] text-muted">
            <ArrowDownLeft className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>Incoming</span>
          </p>
          <p className="mt-0.5 text-base font-bold text-ink">{node.inDegree}</p>
        </div>
        <div className="rounded-xl border border-line/70 bg-surface-2/40 px-3 py-2">
          <p className="flex items-center gap-1 text-[11px] text-muted">
            <ArrowUpRight className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span>Outgoing</span>
          </p>
          <p className="mt-0.5 text-base font-bold text-ink">{node.outDegree}</p>
        </div>
      </div>

      {/* Primary Actions */}
      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          to={`/notes/${node.slug}`}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 py-2 text-xs font-semibold text-canvas shadow-soft transition hover:opacity-90"
        >
          <span>Open Note</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
        <button
          type="button"
          onClick={() => onFocusNode(node.id)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
            isFocused
              ? 'border-accent bg-accent/10 text-accent'
              : 'border-line bg-surface text-ink hover:border-accent/40 hover:text-accent'
          }`}
        >
          <Focus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Focus on This Note</span>
        </button>
      </div>

      {/* Connected Notes */}
      {(outgoing.length > 0 || incoming.length > 0) && (
        <div className="mt-4 space-y-3 border-t border-line/70 pt-3">
          {outgoing.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                Outgoing connections ({outgoing.length})
              </p>
              <ul className="space-y-1">
                {outgoing.map((rel) => (
                  <li key={`out-${rel.node.id}-${rel.kind}`}>
                    <button
                      type="button"
                      onClick={() => onSelectNode(rel.node.id)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-line/60 bg-canvas/40 px-2.5 py-1.5 text-left text-xs transition hover:border-accent/40 hover:bg-surface"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: rel.node.color }}
                          aria-hidden="true"
                        />
                        <span className="truncate font-medium text-ink">{rel.node.title}</span>
                      </span>
                      <span
                        className="inline-flex shrink-0 items-center gap-1 text-[10px] text-muted"
                        title={
                          rel.kind === 'neural_link' ? 'Neural Link' : 'Related Concept'
                        }
                      >
                        {rel.kind === 'neural_link' ? (
                          <Link2 className="h-3 w-3 text-accent" aria-hidden="true" />
                        ) : (
                          <Sparkles className="h-3 w-3 text-muted" aria-hidden="true" />
                        )}
                        {rel.kind === 'neural_link' ? 'Link' : 'Related'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {incoming.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                Incoming backlinks ({incoming.length})
              </p>
              <ul className="space-y-1">
                {incoming.map((rel) => (
                  <li key={`in-${rel.node.id}-${rel.kind}`}>
                    <button
                      type="button"
                      onClick={() => onSelectNode(rel.node.id)}
                      className="flex w-full items-center justify-between gap-2 rounded-lg border border-line/60 bg-canvas/40 px-2.5 py-1.5 text-left text-xs transition hover:border-accent/40 hover:bg-surface"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: rel.node.color }}
                          aria-hidden="true"
                        />
                        <span className="truncate font-medium text-ink">{rel.node.title}</span>
                      </span>
                      <span className="shrink-0 text-[10px] text-muted">
                        {rel.kind === 'neural_link' ? 'Link' : 'Related'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {outgoing.length === 0 && incoming.length === 0 && (
        <p className="mt-4 border-t border-line/70 pt-3 text-xs text-muted">
          This note has no incoming or outgoing links yet. Add a Neural Link from the editor to connect it.
        </p>
      )}
    </aside>
  );
}
