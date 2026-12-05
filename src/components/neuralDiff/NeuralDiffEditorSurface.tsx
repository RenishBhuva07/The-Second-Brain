import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import type {
  DiffLineAnnotation,
  InlineDiffSegment,
  NeuralDiffResult,
} from '@/lib/neuralDiff/diffTypes';
import { getLineCharRange } from '@/lib/neuralDiff/diffUtils';

export interface ScrollToLineRequest {
  lineIndex: number;
  changeGroupId?: number | null;
  nonce: number;
}

export interface NeuralDiffEditorSurfaceProps {
  value: string;
  onChange: (
    nextValue: string,
    selectionStart: number,
    selectionEnd: number
  ) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
  onPaste?: (e: ClipboardEvent<HTMLTextAreaElement>) => void;
  textareaRef?: RefObject<HTMLTextAreaElement>;
  diff: NeuralDiffResult;
  highlightEnabled: boolean;
  activeChangeGroupId?: number | null;
  scrollToLineRequest?: ScrollToLineRequest | null;
  placeholder?: string;
  ariaLabel?: string;
  rows?: number;
  minHeightClass?: string;
  textSizeClass?: string;
  paddingClass?: string;
  inactivePaddingClass?: string;
  containerClassName?: string;
  dataTestId?: string;
}

/**
 * Renders transparent text with background-only word diff highlights and zero-width deletion pins
 * so character widths stay 100% identical to the overlying native textarea.
 */
function renderModifiedLineBackdrop(annotation: DiffLineAnnotation): ReactNode {
  const segments: InlineDiffSegment[] | undefined = annotation.wordDiffDraft;
  const origSegments: InlineDiffSegment[] | undefined = annotation.wordDiffOriginal;

  if (!segments || segments.length === 0) {
    return annotation.text || '\u200B';
  }

  // Check if the modification had pure deletions inside the line (e.g. O(n²) -> O(n))
  const hasPureWordDeletion =
    Boolean(origSegments?.some((s) => s.kind === 'removed')) &&
    !segments.some((s) => s.kind === 'added');

  if (!hasPureWordDeletion || !origSegments) {
    return (
      <>
        {segments.map((seg, idx) =>
          seg.kind === 'added' ? (
            <span key={idx} className="nd-word-modified text-transparent">
              {seg.text}
            </span>
          ) : (
            <span key={idx}>{seg.text}</span>
          )
        )}
        {annotation.text === '' ? '\u200B' : null}
      </>
    );
  }

  // Render unchanged draft text while placing zero-width deletion pins at exact removal offsets
  return (
    <>
      {origSegments.map((seg, idx) => {
        if (seg.kind === 'removed') {
          return (
            <span
              key={`pin-${idx}`}
              className="relative inline-block w-0 overflow-visible align-baseline"
            >
              <span
                aria-hidden="true"
                className="absolute -bottom-0.5 left-0 h-[1.15em] w-[2px] rounded-full"
                style={{ backgroundColor: 'rgb(var(--nd-deleted-gutter))' }}
              />
            </span>
          );
        }
        return <span key={idx}>{seg.text}</span>;
      })}
      {annotation.text === '' ? '\u200B' : null}
    </>
  );
}

export function NeuralDiffEditorSurface({
  value,
  onChange,
  onKeyDown,
  onPaste,
  textareaRef: externalRef,
  diff,
  highlightEnabled,
  activeChangeGroupId = null,
  scrollToLineRequest = null,
  placeholder,
  ariaLabel,
  rows,
  minHeightClass = 'min-h-[320px]',
  textSizeClass = 'text-xs leading-relaxed',
  paddingClass = 'py-4 pr-4',
  inactivePaddingClass = 'p-4',
  containerClassName = '',
  dataTestId,
}: NeuralDiffEditorSurfaceProps) {
  const internalRef = useRef<HTMLTextAreaElement>(null);
  const textareaRef = externalRef ?? internalRef;
  const backdropRef = useRef<HTMLDivElement>(null);
  const backdropInnerRef = useRef<HTMLDivElement>(null);
  const [clientWidth, setClientWidth] = useState<number | null>(null);

  const showHighlights =
    highlightEnabled && diff.hasBaseline && diff.summary.hasChanges;

  const syncScroll = useCallback(() => {
    const textarea = textareaRef.current;
    const backdrop = backdropRef.current;
    if (!textarea || !backdrop) return;
    backdrop.scrollTop = textarea.scrollTop;
    backdrop.scrollLeft = textarea.scrollLeft;
  }, [textareaRef]);

  // Measure textarea inner clientWidth (accounts for OS scrollbar width) and sync scroll
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const updateWidth = () => {
      if (textarea.clientWidth > 0) {
        setClientWidth(textarea.clientWidth);
      }
    };
    updateWidth();
    syncScroll();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        updateWidth();
        syncScroll();
      });
      observer.observe(textarea);
      return () => observer.disconnect();
    }
  }, [textareaRef, syncScroll, showHighlights, value]);

  // Scroll to target line when user clicks Previous / Next change
  const lastHandledNonceRef = useRef<number | null>(null);
  useEffect(() => {
    if (!scrollToLineRequest) return;
    if (lastHandledNonceRef.current === scrollToLineRequest.nonce) return;
    lastHandledNonceRef.current = scrollToLineRequest.nonce;

    const textarea = textareaRef.current;
    if (!textarea) return;

    const { lineIndex } = scrollToLineRequest;
    const { start } = getLineCharRange(value, lineIndex);

    // Move selection without stealing focus if user clicked a toolbar button
    try {
      textarea.setSelectionRange(start, start);
    } catch {
      // Ignore if textarea is hidden
    }

    const lineEl = backdropInnerRef.current?.querySelector<HTMLElement>(
      `[data-nd-line="${lineIndex}"]`
    );
    if (lineEl) {
      const targetTop = Math.max(0, lineEl.offsetTop - textarea.clientHeight / 3);
      textarea.scrollTop = targetTop;
      syncScroll();
    } else {
      const computedStyle = window.getComputedStyle(textarea);
      const lh = parseFloat(computedStyle.lineHeight) || 20;
      const targetTop = Math.max(0, lineIndex * lh - textarea.clientHeight / 3);
      textarea.scrollTop = targetTop;
      syncScroll();
    }
  }, [scrollToLineRequest, textareaRef, value, syncScroll]);

  const sharedFontStyle = {
    tabSize: 2,
    fontVariantLigatures: 'none' as const,
  };

  return (
    <div
      data-testid={dataTestId}
      data-nd-highlighting={showHighlights ? 'active' : 'inactive'}
      className={`relative flex flex-1 flex-col overflow-hidden rounded-xl border border-line bg-canvas shadow-inner transition focus-within:border-accent ${minHeightClass} ${containerClassName}`}
    >
      {/* Non-destructive synchronized presentation layer */}
      {showHighlights && (
        <div
          ref={backdropRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 overflow-hidden select-none"
        >
          <div
            ref={backdropInnerRef}
            style={{
              ...sharedFontStyle,
              width: clientWidth ? `${clientWidth}px` : '100%',
            }}
            className={`box-border font-mono ${textSizeClass} ${paddingClass} pl-0`}
          >
            {diff.draftLines.map((ann) => {
              const isAdded = ann.kind === 'added';
              const isModified = ann.kind === 'modified';
              const hasDeletionBefore = ann.deletedBeforeCount > 0;
              const isActiveGroup =
                activeChangeGroupId !== null &&
                ann.changeGroupId === activeChangeGroupId;

              return (
                <div
                  key={ann.draftLineIndex}
                  data-nd-line={ann.draftLineIndex}
                  data-nd-line-kind={ann.kind}
                  className={`relative box-border whitespace-pre-wrap break-words pl-14 ${
                    isAdded
                      ? 'nd-line-added'
                      : isModified
                        ? 'nd-line-modified'
                        : ''
                  } ${
                    isActiveGroup
                      ? 'ring-1 ring-inset ring-accent/35'
                      : ''
                  }`}
                >
                  {/* Red deletion indicator at the boundary where lines were removed */}
                  {hasDeletionBefore && (
                    <span
                      className="pointer-events-none absolute left-12 right-0 top-0 h-[2px]"
                      style={{ backgroundColor: 'rgb(var(--nd-deleted-gutter) / 0.85)' }}
                    />
                  )}

                  {/* Gutter with semantic bar, symbol, and line number */}
                  <span
                    className="absolute bottom-0 left-0 top-0 flex w-12 select-none items-start justify-end gap-1 border-r border-line/60 bg-surface/40 pr-1.5 text-[10px] leading-relaxed text-muted/70 tabular-nums"
                  >
                    {(isAdded || isModified) && (
                      <span
                        className="absolute bottom-0 left-0 top-0 w-[3px]"
                        style={{
                          backgroundColor: isAdded
                            ? 'rgb(var(--nd-added-gutter))'
                            : 'rgb(var(--nd-modified-gutter))',
                        }}
                      />
                    )}
                    {hasDeletionBefore && (
                      <span
                        className="absolute -top-[5px] left-1 inline-flex h-2.5 items-center rounded-sm px-0.5 text-[8px] font-bold text-white"
                        style={{ backgroundColor: 'rgb(var(--nd-deleted-gutter))' }}
                      >
                        −{ann.deletedBeforeCount}
                      </span>
                    )}
                    <span
                      className="font-bold"
                      style={{
                        color: isAdded
                          ? 'rgb(var(--nd-added-text))'
                          : isModified
                            ? 'rgb(var(--nd-modified-text))'
                            : undefined,
                      }}
                    >
                      {isAdded ? '+' : isModified ? '~' : ''}
                    </span>
                    <span>{ann.draftLineNumber}</span>
                  </span>

                  {/* Transparent text carrying background highlights */}
                  <span className="text-transparent">
                    {isModified
                      ? renderModifiedLineBackdrop(ann)
                      : ann.text || '\u200B'}
                  </span>
                </div>
              );
            })}

            {/* Trailing deletion bar after the last line */}
            {diff.trailingDeletedLines.length > 0 && (
              <div className="relative h-0">
                <span
                  className="pointer-events-none absolute left-12 right-0 top-0 h-[2px]"
                  style={{ backgroundColor: 'rgb(var(--nd-deleted-gutter) / 0.85)' }}
                />
                <span
                  className="absolute -top-2 left-1 inline-flex h-3.5 items-center rounded-sm px-1 font-mono text-[9px] font-bold text-white"
                  style={{ backgroundColor: 'rgb(var(--nd-deleted-gutter))' }}
                >
                  −{diff.trailingDeletedLines.length}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Real native editable textarea — preserves cursor, selection, IME, copy/paste, Undo/Redo */}
      <textarea
        ref={textareaRef}
        value={value}
        rows={rows}
        onChange={(e) => {
          onChange(
            e.target.value,
            e.target.selectionStart ?? e.target.value.length,
            e.target.selectionEnd ?? e.target.value.length
          );
        }}
        onScroll={syncScroll}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        placeholder={placeholder}
        aria-label={ariaLabel}
        spellCheck={false}
        style={sharedFontStyle}
        className={`relative z-10 box-border w-full flex-1 resize-none whitespace-pre-wrap break-words bg-transparent font-mono ${textSizeClass} text-ink outline-none ${
          showHighlights
            ? `${paddingClass} pl-14`
            : inactivePaddingClass
        }`}
      />
    </div>
  );
}
