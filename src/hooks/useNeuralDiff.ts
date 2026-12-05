import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { computeNeuralDiff } from '@/lib/neuralDiff/diffEngine';
import type {
  DiffChangeGroup,
  DiffLineKind,
  DiffSummary,
  NeuralDiffResult,
} from '@/lib/neuralDiff/diffTypes';

export interface UseNeuralDiffOptions {
  /** Initial saved Markdown baseline (null/undefined for newly created notes). */
  initialBaseline: string | null | undefined;
  /** Current draft Markdown text. */
  draft: string;
  /** Whether this editing target represents an existing saved item with a baseline. */
  hasBaseline: boolean;
  /** Optional session key (e.g. note id) — changing it resets baseline & toggle state for the new note. */
  sessionKey?: string;
  /** Optional line normalizer (e.g. for roadmap auto-numbering). */
  lineKeyNormalizer?: (line: string, lineIndex: number) => string;
  /** Debounce delay in ms for large documents (0 = synchronous for normal docs). */
  debounceMs?: number;
  /** Default highlighting enabled state when a baseline exists. */
  defaultHighlightEnabled?: boolean;
}

export interface UseNeuralDiffReturn {
  baseline: string | null;
  hasBaseline: boolean;
  diff: NeuralDiffResult;
  highlightEnabled: boolean;
  setHighlightEnabled: (enabled: boolean) => void;
  toggleHighlight: () => void;
  /** Whether visual highlighting should currently be displayed (enabled + hasBaseline + hasChanges) */
  isHighlightingActive: boolean;
  summary: DiffSummary;
  changeGroups: DiffChangeGroup[];
  activeChangeIndex: number;
  setActiveChangeIndex: (index: number) => void;
  goToPreviousChange: () => DiffChangeGroup | null;
  goToNextChange: () => DiffChangeGroup | null;
  /** Call ONLY after a save operation is confirmed successful to advance baseline. */
  commitBaseline: (savedContent: string) => void;
  /** Reset baseline explicitly (e.g. discard/reopen). */
  resetBaseline: (nextBaseline: string | null | undefined, nextHasBaseline?: boolean) => void;
  getLineKind: (draftLineIndex: number) => Exclude<DiffLineKind, 'removed'>;
}

const LARGE_DOC_CHAR_THRESHOLD = 40_000;

export function useNeuralDiff({
  initialBaseline,
  draft,
  hasBaseline: initialHasBaseline,
  sessionKey,
  lineKeyNormalizer,
  debounceMs = 90,
  defaultHighlightEnabled = true,
}: UseNeuralDiffOptions): UseNeuralDiffReturn {
  const [baselineState, setBaselineState] = useState<{
    text: string | null;
    hasBaseline: boolean;
  }>(() => ({
    text: initialHasBaseline ? (initialBaseline ?? '') : null,
    hasBaseline: initialHasBaseline,
  }));

  const [highlightEnabled, setHighlightEnabled] = useState<boolean>(defaultHighlightEnabled);
  const [activeChangeIndex, setActiveChangeIndex] = useState<number>(0);

  // Reset only when switching to a different note/session key, never on silent remote refreshes
  const prevSessionKeyRef = useRef<string | undefined>(sessionKey);
  useEffect(() => {
    if (prevSessionKeyRef.current !== sessionKey) {
      prevSessionKeyRef.current = sessionKey;
      setBaselineState({
        text: initialHasBaseline ? (initialBaseline ?? '') : null,
        hasBaseline: initialHasBaseline,
      });
      setHighlightEnabled(defaultHighlightEnabled);
      setActiveChangeIndex(0);
    }
  }, [sessionKey, initialBaseline, initialHasBaseline, defaultHighlightEnabled]);

  // For normal-size notes (<40KB), compute synchronously for instant zero-lag feedback.
  // For very large notes, debounce slightly while cancelling stale pending runs.
  const isLargeDoc =
    draft.length > LARGE_DOC_CHAR_THRESHOLD ||
    (baselineState.text?.length ?? 0) > LARGE_DOC_CHAR_THRESHOLD;

  const [settledDraft, setSettledDraft] = useState(draft);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    if (!isLargeDoc || debounceMs <= 0) {
      requestSeqRef.current += 1;
      setSettledDraft(draft);
      return;
    }

    const seq = ++requestSeqRef.current;
    const timer = window.setTimeout(() => {
      if (requestSeqRef.current === seq) {
        setSettledDraft(draft);
      }
    }, debounceMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [draft, isLargeDoc, debounceMs]);

  const effectiveDraft = isLargeDoc && debounceMs > 0 ? settledDraft : draft;

  const diff = useMemo(
    () =>
      computeNeuralDiff(baselineState.text, effectiveDraft, {
        hasBaseline: baselineState.hasBaseline,
        lineKeyNormalizer,
      }),
    [baselineState.text, baselineState.hasBaseline, effectiveDraft, lineKeyNormalizer]
  );

  // Keep activeChangeIndex clamped to valid range as edits occur
  useEffect(() => {
    const count = diff.changeGroups.length;
    if (count === 0) {
      if (activeChangeIndex !== 0) setActiveChangeIndex(0);
    } else if (activeChangeIndex >= count) {
      setActiveChangeIndex(count - 1);
    }
  }, [diff.changeGroups.length, activeChangeIndex]);

  const toggleHighlight = useCallback(() => {
    setHighlightEnabled((prev) => !prev);
  }, []);

  const goToNextChange = useCallback((): DiffChangeGroup | null => {
    const count = diff.changeGroups.length;
    if (count === 0) return null;
    const nextIdx = (activeChangeIndex + 1) % count;
    setActiveChangeIndex(nextIdx);
    return diff.changeGroups[nextIdx] ?? null;
  }, [diff.changeGroups, activeChangeIndex]);

  const goToPreviousChange = useCallback((): DiffChangeGroup | null => {
    const count = diff.changeGroups.length;
    if (count === 0) return null;
    const prevIdx = (activeChangeIndex - 1 + count) % count;
    setActiveChangeIndex(prevIdx);
    return diff.changeGroups[prevIdx] ?? null;
  }, [diff.changeGroups, activeChangeIndex]);

  const commitBaseline = useCallback((savedContent: string) => {
    setBaselineState({
      text: savedContent,
      hasBaseline: true,
    });
    setSettledDraft(savedContent);
    setActiveChangeIndex(0);
  }, []);

  const resetBaseline = useCallback(
    (nextBaseline: string | null | undefined, nextHasBaseline?: boolean) => {
      const resolvedHas = nextHasBaseline ?? (nextBaseline !== null && nextBaseline !== undefined);
      setBaselineState({
        text: resolvedHas ? (nextBaseline ?? '') : null,
        hasBaseline: resolvedHas,
      });
      setActiveChangeIndex(0);
    },
    []
  );

  const getLineKind = useCallback(
    (draftLineIndex: number): Exclude<DiffLineKind, 'removed'> => {
      return diff.lineKindByDraftLine[draftLineIndex] ?? 'unchanged';
    },
    [diff.lineKindByDraftLine]
  );

  const isHighlightingActive =
    highlightEnabled && baselineState.hasBaseline && diff.summary.hasChanges;

  return {
    baseline: baselineState.text,
    hasBaseline: baselineState.hasBaseline,
    diff,
    highlightEnabled,
    setHighlightEnabled,
    toggleHighlight,
    isHighlightingActive,
    summary: diff.summary,
    changeGroups: diff.changeGroups,
    activeChangeIndex,
    setActiveChangeIndex,
    goToPreviousChange,
    goToNextChange,
    commitBaseline,
    resetBaseline,
    getLineKind,
  };
}
