import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignJustify,
  Columns2,
  EyeOff,
  GitCompareArrows,
  UnfoldVertical,
} from 'lucide-react';
import type {
  InlineDiffSegment,
  NeuralDiffResult,
  SideBySideCell,
} from '@/lib/neuralDiff/diffTypes';
import { buildShowChangesOnlyItems } from '@/lib/neuralDiff/diffUtils';
import { NeuralDiffLegend } from './NeuralDiffLegend';
import { NeuralDiffNavigation } from './NeuralDiffNavigation';
import { NeuralDiffSummary } from './NeuralDiffSummary';

export type ChangesViewLayout = 'unified' | 'split';

export interface NeuralDiffViewProps {
  diff: NeuralDiffResult;
  activeChangeIndex: number;
  onPreviousChange: () => void;
  onNextChange: () => void;
  scrollNonce?: number;
  originalLabel?: string;
  updatedLabel?: string;
  darkSurface?: boolean;
  className?: string;
}

function renderSegments(
  segments: InlineDiffSegment[] | undefined,
  fallbackText: string,
  mode: 'old' | 'new'
) {
  if (!segments || segments.length === 0) {
    return fallbackText || '\u00A0';
  }
  return segments.map((seg, idx) => {
    if (mode === 'old' && seg.kind === 'removed') {
      return (
        <span
          key={idx}
          className="nd-word-deleted"
          style={{ color: 'rgb(var(--nd-deleted-text))' }}
        >
          {seg.text}
        </span>
      );
    }
    if (mode === 'new' && seg.kind === 'added') {
      return (
        <span
          key={idx}
          className="nd-word-modified font-medium"
          style={{ color: 'rgb(var(--nd-modified-text))' }}
        >
          {seg.text}
        </span>
      );
    }
    return <span key={idx}>{seg.text}</span>;
  });
}

function getRowAriaLabel(
  kind: string,
  oldLine: number | null,
  newLine: number | null
): string {
  if (kind === 'added') return `Added line ${newLine ?? ''}`;
  if (kind === 'removed') return `Deleted line ${oldLine ?? ''}`;
  if (kind === 'modified-old') return `Original line ${oldLine ?? ''} before modification`;
  if (kind === 'modified-new') return `Modified line ${newLine ?? ''}`;
  return `Unchanged line ${newLine ?? oldLine ?? ''}`;
}

export function NeuralDiffView({
  diff,
  activeChangeIndex,
  onPreviousChange,
  onNextChange,
  scrollNonce = 0,
  originalLabel = 'Original Markdown',
  updatedLabel = 'Updated Markdown',
  darkSurface = false,
  className = '',
}: NeuralDiffViewProps) {
  const [layout, setLayout] = useState<ChangesViewLayout>('unified');
  const [showChangesOnly, setShowChangesOnly] = useState(false);
  const [expandedRanges, setExpandedRanges] = useState<Set<string>>(() => new Set());
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Reset expanded collapsed ranges when diff structure changes significantly
  useEffect(() => {
    setExpandedRanges(new Set());
  }, [diff.unifiedRows.length, showChangesOnly]);

  // Scroll active change group into view when Previous/Next is triggered
  useEffect(() => {
    if (!diff.summary.hasChanges || scrollNonce === 0) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(
      `[data-nd-change-group="${activeChangeIndex}"]`
    );
    if (target) {
      target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [activeChangeIndex, scrollNonce, diff.summary.hasChanges, layout]);

  const unifiedDisplayItems = useMemo(() => {
    if (!showChangesOnly || !diff.summary.hasChanges) {
      return diff.unifiedRows.map((row, idx) => ({
        type: 'row' as const,
        row,
        rowIndex: idx,
      }));
    }
    return buildShowChangesOnlyItems(diff.unifiedRows, expandedRanges, 3);
  }, [showChangesOnly, diff.summary.hasChanges, diff.unifiedRows, expandedRanges]);

  const sideBySideDisplayRows = useMemo(() => {
    if (!showChangesOnly || !diff.summary.hasChanges) {
      return diff.sideBySideRows.map((row, idx) => ({
        type: 'row' as const,
        row,
        rowIndex: idx,
      }));
    }
    const visible = new Array<boolean>(diff.sideBySideRows.length).fill(false);
    for (let i = 0; i < diff.sideBySideRows.length; i++) {
      const r = diff.sideBySideRows[i];
      if (r.left.kind !== 'unchanged' || r.right.kind !== 'unchanged') {
        for (
          let j = Math.max(0, i - 3);
          j <= Math.min(diff.sideBySideRows.length - 1, i + 3);
          j++
        ) {
          visible[j] = true;
        }
      }
    }

    const items: Array<
      | { type: 'row'; row: (typeof diff.sideBySideRows)[number]; rowIndex: number }
      | { type: 'collapsed'; id: string; hiddenCount: number }
    > = [];
    let i = 0;
    while (i < diff.sideBySideRows.length) {
      if (visible[i]) {
        items.push({ type: 'row', row: diff.sideBySideRows[i], rowIndex: i });
        i++;
        continue;
      }
      const start = i;
      while (i < diff.sideBySideRows.length && !visible[i]) i++;
      const end = i - 1;
      const id = `sbs-collapse-${start}-${end}`;
      if (expandedRanges.has(id) || end - start + 1 <= 2) {
        for (let j = start; j <= end; j++) {
          items.push({ type: 'row', row: diff.sideBySideRows[j], rowIndex: j });
        }
      } else {
        items.push({ type: 'collapsed', id, hiddenCount: end - start + 1 });
      }
    }
    return items;
  }, [showChangesOnly, diff.summary.hasChanges, diff.sideBySideRows, expandedRanges]);

  const expandRange = (id: string) => {
    setExpandedRanges((prev) => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  const renderSideCell = (
    cell: SideBySideCell,
    side: 'left' | 'right',
    isActiveGroup: boolean
  ) => {
    const bgStyle =
      cell.kind === 'added'
        ? { backgroundColor: 'rgb(var(--nd-added-bg))' }
        : cell.kind === 'removed'
          ? { backgroundColor: 'rgb(var(--nd-deleted-bg))' }
          : cell.kind === 'modified'
            ? {
                backgroundColor:
                  side === 'left'
                    ? 'rgb(var(--nd-deleted-bg))'
                    : 'rgb(var(--nd-modified-bg))',
              }
            : cell.kind === 'empty'
              ? { backgroundColor: 'rgb(var(--color-canvas) / 0.65)' }
              : undefined;

    const gutterColor =
      cell.kind === 'added'
        ? 'rgb(var(--nd-added-gutter))'
        : cell.kind === 'removed'
          ? 'rgb(var(--nd-deleted-gutter))'
          : cell.kind === 'modified'
            ? side === 'left'
              ? 'rgb(var(--nd-deleted-gutter))'
              : 'rgb(var(--nd-modified-gutter))'
            : undefined;

    const symbol =
      cell.kind === 'added'
        ? '+'
        : cell.kind === 'removed'
          ? '−'
          : cell.kind === 'modified'
            ? side === 'left'
              ? '−'
              : '~'
            : '';

    return (
      <div
        style={bgStyle}
        className={`relative flex min-w-0 items-start gap-2 px-3 py-1 font-mono text-xs leading-relaxed ${
          isActiveGroup ? 'ring-1 ring-inset ring-accent/35' : ''
        }`}
      >
        {gutterColor && (
          <span
            aria-hidden="true"
            className="absolute bottom-0 left-0 top-0 w-[3px]"
            style={{ backgroundColor: gutterColor }}
          />
        )}
        <span className="w-8 shrink-0 select-none text-right text-[10px] text-muted tabular-nums">
          {cell.lineNumber ?? ''}
        </span>
        <span
          aria-hidden="true"
          className="w-3 shrink-0 select-none text-center font-bold"
          style={{ color: gutterColor }}
        >
          {symbol}
        </span>
        <div className="min-w-0 flex-1 whitespace-pre-wrap break-words text-ink">
          {cell.kind === 'empty' ? (
            <span className="select-none text-transparent">&nbsp;</span>
          ) : cell.kind === 'modified' ? (
            renderSegments(cell.segments, cell.text, side === 'left' ? 'old' : 'new')
          ) : (
            cell.text || '\u00A0'
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      data-testid="neural-diff-view"
      className={`flex h-full min-h-0 flex-col overflow-hidden rounded-xl border ${
        darkSurface
          ? 'border-white/[0.08] bg-[#1E1E1E] text-[#E5E5E5]'
          : 'border-line bg-surface text-ink'
      } ${className}`}
    >
      {/* Changes Header Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2.5 ${
          darkSurface ? 'border-white/[0.08] bg-[#242424]' : 'border-line bg-canvas/50'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <GitCompareArrows className="h-4 w-4 text-accent" aria-hidden="true" />
            <span className="text-xs font-bold text-ink">Neural Diff</span>
            <span className="hidden md:inline text-[11px] text-muted">
              · Every change, clearly understood.
            </span>
          </div>
          <NeuralDiffSummary
            summary={diff.summary}
            hasBaseline={diff.hasBaseline}
            compact={false}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {diff.summary.hasChanges && (
            <>
              <button
                type="button"
                aria-pressed={showChangesOnly}
                data-testid="neural-diff-show-changes-only"
                onClick={() => setShowChangesOnly((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                  showChangesOnly
                    ? 'border-accent/40 bg-accent/10 text-accent'
                    : 'border-line bg-surface text-muted hover:text-ink'
                }`}
              >
                <EyeOff className="h-3 w-3" aria-hidden="true" />
                <span>Show Changes Only</span>
              </button>

              {/* Desktop Unified / Side-by-Side switcher; mobile stays Unified */}
              <div
                role="group"
                aria-label="Diff layout"
                className="hidden lg:inline-flex items-center rounded-lg border border-line bg-surface p-0.5 text-[11px]"
              >
                <button
                  type="button"
                  aria-pressed={layout === 'unified'}
                  data-testid="neural-diff-layout-unified"
                  onClick={() => setLayout('unified')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                    layout === 'unified'
                      ? 'bg-accent text-white shadow-soft'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <AlignJustify className="h-3 w-3" aria-hidden="true" />
                  Unified
                </button>
                <button
                  type="button"
                  aria-pressed={layout === 'split'}
                  data-testid="neural-diff-layout-split"
                  onClick={() => setLayout('split')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition ${
                    layout === 'split'
                      ? 'bg-accent text-white shadow-soft'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <Columns2 className="h-3 w-3" aria-hidden="true" />
                  Side-by-Side
                </button>
              </div>

              <NeuralDiffNavigation
                totalChanges={diff.summary.totalChangeGroups}
                activeIndex={activeChangeIndex}
                onPrevious={onPreviousChange}
                onNext={onNextChange}
              />
            </>
          )}
        </div>
      </div>

      {/* Empty / No baseline / No changes states */}
      {!diff.hasBaseline ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <GitCompareArrows className="mb-2.5 h-8 w-8 text-muted/60" aria-hidden="true" />
          <p className="text-sm font-semibold text-ink">No saved baseline yet</p>
          <p className="mt-1 max-w-md text-xs text-muted">
            Once you save this note for the first time, Neural Diff will track every subsequent addition, modification, and deletion.
          </p>
        </div>
      ) : !diff.summary.hasChanges ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <GitCompareArrows className="mb-2.5 h-8 w-8 text-emerald-500/70" aria-hidden="true" />
          <p className="text-sm font-semibold text-ink">No unsaved changes</p>
          <p className="mt-1 max-w-md text-xs text-muted">
            Your current draft matches the last saved Markdown baseline line for line.
          </p>
        </div>
      ) : (
        <>
          {/* Side-by-Side Column Headers on desktop when split layout is active */}
          {layout === 'split' && (
            <div className="hidden lg:grid grid-cols-2 border-b border-line bg-canvas/70 text-[11px] font-semibold text-muted">
              <div className="border-r border-line px-4 py-2">{originalLabel}</div>
              <div className="px-4 py-2">{updatedLabel}</div>
            </div>
          )}

          {/* Read-only Comparison Scroll Area */}
          <div
            ref={scrollContainerRef}
            className="scrollbar-thin min-h-0 flex-1 overflow-y-auto overflow-x-hidden"
            tabIndex={0}
            aria-label="Markdown changes comparison"
          >
            {/* Unified View (always on mobile/tablet, or when Unified selected on desktop) */}
            <div className={layout === 'split' ? 'lg:hidden' : 'block'}>
              <div className="divide-y divide-line/35">
                {unifiedDisplayItems.map((item) => {
                  if (item.type === 'collapsed') {
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-center bg-canvas/70 py-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => expandRange(item.id)}
                          data-testid="neural-diff-expand-context"
                          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-medium text-muted transition hover:border-accent/40 hover:text-ink"
                        >
                          <UnfoldVertical className="h-3 w-3" aria-hidden="true" />
                          Show {item.hiddenCount} unchanged{' '}
                          {item.hiddenCount === 1 ? 'line' : 'lines'}
                        </button>
                      </div>
                    );
                  }

                  const { row } = item;
                  const isAdded = row.kind === 'added';
                  const isRemoved = row.kind === 'removed';
                  const isModOld = row.kind === 'modified-old';
                  const isModNew = row.kind === 'modified-new';
                  const isActiveGroup =
                    row.changeGroupId !== null && row.changeGroupId === activeChangeIndex;

                  const bgStyle = isAdded
                    ? { backgroundColor: 'rgb(var(--nd-added-bg))' }
                    : isRemoved || isModOld
                      ? { backgroundColor: 'rgb(var(--nd-deleted-bg))' }
                      : isModNew
                        ? { backgroundColor: 'rgb(var(--nd-modified-bg))' }
                        : undefined;

                  const gutterColor = isAdded
                    ? 'rgb(var(--nd-added-gutter))'
                    : isRemoved || isModOld
                      ? 'rgb(var(--nd-deleted-gutter))'
                      : isModNew
                        ? 'rgb(var(--nd-modified-gutter))'
                        : undefined;

                  const symbol = isAdded
                    ? '+'
                    : isRemoved || isModOld
                      ? '−'
                      : isModNew
                        ? '~'
                        : '';

                  return (
                    <div
                      key={row.id}
                      data-nd-unified-kind={row.kind}
                      data-nd-change-group={row.changeGroupId ?? undefined}
                      aria-label={getRowAriaLabel(
                        row.kind,
                        row.oldLineNumber,
                        row.newLineNumber
                      )}
                      style={bgStyle}
                      className={`relative flex items-start gap-2 px-3 py-1 font-mono text-xs leading-relaxed ${
                        isActiveGroup ? 'ring-1 ring-inset ring-accent/40' : ''
                      }`}
                    >
                      {gutterColor && (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-0 left-0 top-0 w-[3px]"
                          style={{ backgroundColor: gutterColor }}
                        />
                      )}
                      <span className="w-8 shrink-0 select-none text-right text-[10px] text-muted tabular-nums">
                        {row.oldLineNumber ?? ''}
                      </span>
                      <span className="w-8 shrink-0 select-none text-right text-[10px] text-muted tabular-nums">
                        {row.newLineNumber ?? ''}
                      </span>
                      <span
                        aria-hidden="true"
                        className="w-3.5 shrink-0 select-none text-center font-bold"
                        style={{ color: gutterColor }}
                      >
                        {symbol}
                      </span>
                      <div className="min-w-0 flex-1 whitespace-pre-wrap break-words text-ink">
                        {isModOld
                          ? renderSegments(row.segments, row.text, 'old')
                          : isModNew
                            ? renderSegments(row.segments, row.text, 'new')
                            : row.text || '\u00A0'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Side-by-Side View (desktop only) */}
            {layout === 'split' && (
              <div className="hidden lg:block divide-y divide-line/35">
                {sideBySideDisplayRows.map((item) => {
                  if (item.type === 'collapsed') {
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-center bg-canvas/70 py-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => expandRange(item.id)}
                          data-testid="neural-diff-expand-context"
                          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-medium text-muted transition hover:border-accent/40 hover:text-ink"
                        >
                          <UnfoldVertical className="h-3 w-3" aria-hidden="true" />
                          Show {item.hiddenCount} unchanged{' '}
                          {item.hiddenCount === 1 ? 'line' : 'lines'}
                        </button>
                      </div>
                    );
                  }

                  const { row } = item;
                  const isActiveGroup =
                    row.changeGroupId !== null && row.changeGroupId === activeChangeIndex;

                  return (
                    <div
                      key={row.id}
                      data-nd-change-group={row.changeGroupId ?? undefined}
                      className="grid grid-cols-2 divide-x divide-line"
                    >
                      {renderSideCell(row.left, 'left', isActiveGroup)}
                      {renderSideCell(row.right, 'right', isActiveGroup)}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer Legend */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2 border-t px-3.5 py-2 ${
              darkSurface ? 'border-white/[0.08] bg-[#242424]' : 'border-line bg-canvas/40'
            }`}
          >
            <NeuralDiffLegend />
            <span className="text-[11px] text-muted">
              Read-only comparison · Edit in Markdown tab
            </span>
          </div>
        </>
      )}
    </div>
  );
}
