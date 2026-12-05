import { diffArrays } from 'diff';
import type {
  ChangeGroupKind,
  ComputeNeuralDiffOptions,
  DiffChangeGroup,
  DiffLineAnnotation,
  DiffLineKind,
  NeuralDiffResult,
  SideBySideDiffRow,
  UnifiedDiffRow,
} from './diffTypes.ts';
import {
  computeInlineWordCharDiff,
  computeLineSimilarity,
  normalizeLineEndings,
  splitNormalizedLines,
} from './diffUtils.ts';

interface RawHunk {
  removedIndices: number[];
  addedIndices: number[];
}

interface PairedMatch {
  ri: number;
  ai: number;
}

/**
 * Finds an order-preserving pairing between removed and added lines inside a hunk
 * using dynamic programming for small/medium hunks and greedy matching for huge hunks.
 */
function alignHunkModifications(
  removedIndices: number[],
  addedIndices: number[],
  baselineLines: string[],
  draftLines: string[]
): PairedMatch[] {
  const R = removedIndices.length;
  const A = addedIndices.length;
  if (R === 0 || A === 0) return [];

  // Single 1-to-1 replacement check
  if (R === 1 && A === 1) {
    const oldText = baselineLines[removedIndices[0]];
    const newText = draftLines[addedIndices[0]];
    if (oldText.trim() === '' && newText.trim() === '') {
      return oldText !== newText ? [{ ri: 0, ai: 0 }] : [];
    }
    if (oldText.trim() !== '' && newText.trim() !== '') {
      const sim = computeLineSimilarity(oldText, newText);
      if (sim >= 0.16) {
        return [{ ri: 0, ai: 0 }];
      }
    }
    return [];
  }

  // DP order-preserving maximum-similarity matching for hunks up to 50x50
  if (R * A <= 2500) {
    const minSim = 0.25;
    const scores: number[][] = Array.from({ length: R }, (_, ri) =>
      Array.from({ length: A }, (_, ai) => {
        const oldText = baselineLines[removedIndices[ri]];
        const newText = draftLines[addedIndices[ai]];
        if (!oldText.trim() || !newText.trim()) return 0;
        const sim = computeLineSimilarity(oldText, newText);
        return sim >= minSim ? sim : 0;
      })
    );

    const dp: number[][] = Array.from({ length: R + 1 }, () => new Array<number>(A + 1).fill(0));
    for (let ri = R - 1; ri >= 0; ri--) {
      for (let ai = A - 1; ai >= 0; ai--) {
        let best = Math.max(dp[ri + 1][ai], dp[ri][ai + 1]);
        if (scores[ri][ai] > 0) {
          // Small bonus for matching earlier lines cleanly
          const matchScore = scores[ri][ai] + 0.001 + dp[ri + 1][ai + 1];
          if (matchScore > best) best = matchScore;
        }
        dp[ri][ai] = best;
      }
    }

    const matches: PairedMatch[] = [];
    let ri = 0;
    let ai = 0;
    while (ri < R && ai < A) {
      if (
        scores[ri][ai] > 0 &&
        Math.abs(dp[ri][ai] - (scores[ri][ai] + 0.001 + dp[ri + 1][ai + 1])) < 1e-9
      ) {
        matches.push({ ri, ai });
        ri++;
        ai++;
      } else if (dp[ri + 1][ai] >= dp[ri][ai + 1]) {
        ri++;
      } else {
        ai++;
      }
    }
    return matches;
  }

  // Greedy monotonic fallback for very large hunks (> 2500 pairs)
  const matches: PairedMatch[] = [];
  let aiStart = 0;
  for (let ri = 0; ri < R && aiStart < A; ri++) {
    const oldText = baselineLines[removedIndices[ri]];
    if (!oldText.trim()) continue;
    let bestAi = -1;
    let bestSim = 0.35;
    const searchLimit = Math.min(A, aiStart + 20);
    for (let ai = aiStart; ai < searchLimit; ai++) {
      const newText = draftLines[addedIndices[ai]];
      if (!newText.trim()) continue;
      const sim = computeLineSimilarity(oldText, newText);
      if (sim > bestSim) {
        bestSim = sim;
        bestAi = ai;
      }
    }
    if (bestAi !== -1) {
      matches.push({ ri, ai: bestAi });
      aiStart = bestAi + 1;
    }
  }
  return matches;
}

function buildUnchangedResult(
  draftLines: string[],
  hasBaseline: boolean
): NeuralDiffResult {
  const annotations: DiffLineAnnotation[] = [];
  const unifiedRows: UnifiedDiffRow[] = [];
  const sideBySideRows: SideBySideDiffRow[] = [];
  const lineKindByDraftLine: Array<Exclude<DiffLineKind, 'removed'>> = [];

  for (let i = 0; i < draftLines.length; i++) {
    const text = draftLines[i];
    annotations.push({
      draftLineIndex: i,
      draftLineNumber: i + 1,
      baselineLineIndex: hasBaseline ? i : null,
      baselineLineNumber: hasBaseline ? i + 1 : null,
      kind: 'unchanged',
      text,
      deletedLinesBefore: [],
      deletedBeforeCount: 0,
      changeGroupId: null,
    });
    lineKindByDraftLine.push('unchanged');
    unifiedRows.push({
      id: `u-eq-${i}`,
      kind: 'unchanged',
      oldLineNumber: hasBaseline ? i + 1 : null,
      newLineNumber: i + 1,
      text,
      changeGroupId: null,
    });
    sideBySideRows.push({
      id: `s-eq-${i}`,
      left: {
        lineNumber: hasBaseline ? i + 1 : null,
        text: hasBaseline ? text : '',
        kind: hasBaseline ? 'unchanged' : 'empty',
      },
      right: {
        lineNumber: i + 1,
        text,
        kind: 'unchanged',
      },
      changeGroupId: null,
    });
  }

  return {
    hasBaseline,
    isDirty: false,
    summary: {
      addedLines: 0,
      modifiedLines: 0,
      deletedLines: 0,
      totalChangeGroups: 0,
      hasChanges: false,
    },
    draftLines: annotations,
    trailingDeletedLines: [],
    unifiedRows,
    sideBySideRows,
    changeGroups: [],
    lineKindByDraftLine,
  };
}

function formatGroupLabel(
  kind: ChangeGroupKind,
  addedLines: number,
  modifiedLines: number,
  deletedLines: number,
  lineNumber: number
): string {
  const parts: string[] = [];
  if (addedLines > 0) parts.push(`${addedLines} added`);
  if (modifiedLines > 0) parts.push(`${modifiedLines} modified`);
  if (deletedLines > 0) parts.push(`${deletedLines} deleted`);
  const summary = parts.join(', ') || kind;
  return `Change at line ${lineNumber}: ${summary}`;
}

/**
 * Computes line-level and word/character-level differences between `baseline` and `draft`.
 * Pure, deterministic, and safe for large Markdown documents.
 */
export function computeNeuralDiff(
  baseline: string | null | undefined,
  draft: string,
  options: ComputeNeuralDiffOptions = {}
): NeuralDiffResult {
  const hasBaseline = options.hasBaseline ?? (baseline !== null && baseline !== undefined);
  const draftLines = splitNormalizedLines(draft);

  if (!hasBaseline || baseline === null || baseline === undefined) {
    return buildUnchangedResult(draftLines, false);
  }

  const normalizedBaseline = normalizeLineEndings(baseline);
  const normalizedDraft = normalizeLineEndings(draft);
  if (normalizedBaseline === normalizedDraft) {
    return buildUnchangedResult(draftLines, true);
  }

  const baselineLines = normalizedBaseline === '' ? [] : normalizedBaseline.split('\n');
  const draftLinesForDiff = normalizedDraft === '' ? [] : draftLines;
  const normalizer = options.lineKeyNormalizer;
  const baselineKeys = normalizer
    ? baselineLines.map((line, idx) => normalizer(line, idx))
    : baselineLines;
  const draftKeys = normalizer
    ? draftLinesForDiff.map((line, idx) => normalizer(line, idx))
    : draftLinesForDiff;

  // Fast prefix/suffix trim before Myers diff
  let prefixLen = 0;
  const minLen = Math.min(baselineKeys.length, draftKeys.length);
  while (prefixLen < minLen && baselineKeys[prefixLen] === draftKeys[prefixLen]) {
    prefixLen++;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    baselineKeys[baselineKeys.length - 1 - suffixLen] ===
      draftKeys[draftKeys.length - 1 - suffixLen]
  ) {
    suffixLen++;
  }

  // All lines match under key normalizer (e.g., roadmap auto-renumbering only)
  if (prefixLen + suffixLen === baselineKeys.length && prefixLen + suffixLen === draftKeys.length) {
    return buildUnchangedResult(draftLines, true);
  }

  const midBaseKeys = baselineKeys.slice(prefixLen, baselineKeys.length - suffixLen);
  const midDraftKeys = draftKeys.slice(prefixLen, draftKeys.length - suffixLen);

  type Op =
    | { type: 'equal'; baseIdx: number; draftIdx: number }
    | { type: 'hunk'; hunk: RawHunk };

  const ops: Op[] = [];
  for (let i = 0; i < prefixLen; i++) {
    ops.push({ type: 'equal', baseIdx: i, draftIdx: i });
  }

  const rawChanges = diffArrays(midBaseKeys, midDraftKeys);
  let baseCursor = prefixLen;
  let draftCursor = prefixLen;
  let pendingHunk: RawHunk | null = null;

  const flushHunk = () => {
    if (pendingHunk && (pendingHunk.removedIndices.length > 0 || pendingHunk.addedIndices.length > 0)) {
      ops.push({ type: 'hunk', hunk: pendingHunk });
    }
    pendingHunk = null;
  };

  for (const part of rawChanges) {
    const count = part.value.length;
    if (part.removed) {
      if (!pendingHunk) pendingHunk = { removedIndices: [], addedIndices: [] };
      for (let k = 0; k < count; k++) {
        pendingHunk.removedIndices.push(baseCursor + k);
      }
      baseCursor += count;
    } else if (part.added) {
      if (!pendingHunk) pendingHunk = { removedIndices: [], addedIndices: [] };
      for (let k = 0; k < count; k++) {
        pendingHunk.addedIndices.push(draftCursor + k);
      }
      draftCursor += count;
    } else {
      flushHunk();
      for (let k = 0; k < count; k++) {
        ops.push({ type: 'equal', baseIdx: baseCursor + k, draftIdx: draftCursor + k });
      }
      baseCursor += count;
      draftCursor += count;
    }
  }
  flushHunk();

  for (let i = 0; i < suffixLen; i++) {
    ops.push({
      type: 'equal',
      baseIdx: baselineLines.length - suffixLen + i,
      draftIdx: draftLinesForDiff.length - suffixLen + i,
    });
  }

  // Build annotations, unifiedRows, sideBySideRows, changeGroups
  const annotations: DiffLineAnnotation[] = [];
  const lineKindByDraftLine: Array<Exclude<DiffLineKind, 'removed'>> = [];
  const unifiedRows: UnifiedDiffRow[] = [];
  const sideBySideRows: SideBySideDiffRow[] = [];
  const changeGroups: DiffChangeGroup[] = [];
  let pendingDeletions: string[] = [];

  let totalAdded = 0;
  let totalModified = 0;
  let totalDeleted = 0;

  for (const op of ops) {
    if (op.type === 'equal') {
      const deletedLinesBefore = pendingDeletions;
      pendingDeletions = [];

      const text = draftLinesForDiff[op.draftIdx];
      annotations.push({
        draftLineIndex: op.draftIdx,
        draftLineNumber: op.draftIdx + 1,
        baselineLineIndex: op.baseIdx,
        baselineLineNumber: op.baseIdx + 1,
        kind: 'unchanged',
        text,
        deletedLinesBefore,
        deletedBeforeCount: deletedLinesBefore.length,
        changeGroupId: null,
      });
      lineKindByDraftLine.push('unchanged');

      unifiedRows.push({
        id: `u-eq-${op.baseIdx}-${op.draftIdx}`,
        kind: 'unchanged',
        oldLineNumber: op.baseIdx + 1,
        newLineNumber: op.draftIdx + 1,
        text,
        changeGroupId: null,
      });
      sideBySideRows.push({
        id: `s-eq-${op.baseIdx}-${op.draftIdx}`,
        left: {
          lineNumber: op.baseIdx + 1,
          text: baselineLines[op.baseIdx],
          kind: 'unchanged',
        },
        right: {
          lineNumber: op.draftIdx + 1,
          text,
          kind: 'unchanged',
        },
        changeGroupId: null,
      });
      continue;
    }

    // Process hunk
    const { removedIndices, addedIndices } = op.hunk;
    const matches = alignHunkModifications(
      removedIndices,
      addedIndices,
      baselineLines,
      draftLines
    );

    const groupId = changeGroups.length;
    const startUnifiedIndex = unifiedRows.length;
    const startDraftLine =
      addedIndices.length > 0
        ? addedIndices[0]
        : Math.min(annotations.length, Math.max(0, draftLines.length - 1));
    let endDraftLine = startDraftLine;

    let groupAdded = 0;
    let groupModified = 0;
    let groupDeleted = 0;

    let riPtr = 0;
    let aiPtr = 0;

    const emitPureRemoved = (rIdx: number) => {
      const removedText = baselineLines[rIdx];
      pendingDeletions.push(removedText);
      groupDeleted++;
      totalDeleted++;

      unifiedRows.push({
        id: `u-del-${rIdx}`,
        kind: 'removed',
        oldLineNumber: rIdx + 1,
        newLineNumber: null,
        text: removedText,
        changeGroupId: groupId,
      });
      sideBySideRows.push({
        id: `s-del-${rIdx}`,
        left: {
          lineNumber: rIdx + 1,
          text: removedText,
          kind: 'removed',
        },
        right: {
          lineNumber: null,
          text: '',
          kind: 'empty',
        },
        changeGroupId: groupId,
      });
    };

    const emitPureAdded = (aIdx: number) => {
      const deletedLinesBefore = pendingDeletions;
      pendingDeletions = [];

      const text = draftLines[aIdx];
      groupAdded++;
      totalAdded++;
      endDraftLine = Math.max(endDraftLine, aIdx);

      annotations.push({
        draftLineIndex: aIdx,
        draftLineNumber: aIdx + 1,
        baselineLineIndex: null,
        baselineLineNumber: null,
        kind: 'added',
        text,
        deletedLinesBefore,
        deletedBeforeCount: deletedLinesBefore.length,
        changeGroupId: groupId,
      });
      lineKindByDraftLine.push('added');

      unifiedRows.push({
        id: `u-add-${aIdx}`,
        kind: 'added',
        oldLineNumber: null,
        newLineNumber: aIdx + 1,
        text,
        changeGroupId: groupId,
      });
      sideBySideRows.push({
        id: `s-add-${aIdx}`,
        left: {
          lineNumber: null,
          text: '',
          kind: 'empty',
        },
        right: {
          lineNumber: aIdx + 1,
          text,
          kind: 'added',
        },
        changeGroupId: groupId,
      });
    };

    const emitModified = (rIdx: number, aIdx: number) => {
      const deletedLinesBefore = pendingDeletions;
      pendingDeletions = [];

      const oldText = baselineLines[rIdx];
      const newText = draftLines[aIdx];
      const { oldSegments, newSegments } = computeInlineWordCharDiff(oldText, newText);
      groupModified++;
      totalModified++;
      endDraftLine = Math.max(endDraftLine, aIdx);

      annotations.push({
        draftLineIndex: aIdx,
        draftLineNumber: aIdx + 1,
        baselineLineIndex: rIdx,
        baselineLineNumber: rIdx + 1,
        kind: 'modified',
        text: newText,
        originalText: oldText,
        wordDiffDraft: newSegments,
        wordDiffOriginal: oldSegments,
        deletedLinesBefore,
        deletedBeforeCount: deletedLinesBefore.length,
        changeGroupId: groupId,
      });
      lineKindByDraftLine.push('modified');

      unifiedRows.push({
        id: `u-mod-old-${rIdx}-${aIdx}`,
        kind: 'modified-old',
        oldLineNumber: rIdx + 1,
        newLineNumber: null,
        text: oldText,
        segments: oldSegments,
        changeGroupId: groupId,
      });
      unifiedRows.push({
        id: `u-mod-new-${rIdx}-${aIdx}`,
        kind: 'modified-new',
        oldLineNumber: null,
        newLineNumber: aIdx + 1,
        text: newText,
        segments: newSegments,
        changeGroupId: groupId,
      });
      sideBySideRows.push({
        id: `s-mod-${rIdx}-${aIdx}`,
        left: {
          lineNumber: rIdx + 1,
          text: oldText,
          kind: 'modified',
          segments: oldSegments,
        },
        right: {
          lineNumber: aIdx + 1,
          text: newText,
          kind: 'modified',
          segments: newSegments,
        },
        changeGroupId: groupId,
      });
    };

    for (const m of matches) {
      while (riPtr < m.ri) {
        emitPureRemoved(removedIndices[riPtr++]);
      }
      while (aiPtr < m.ai) {
        emitPureAdded(addedIndices[aiPtr++]);
      }
      emitModified(removedIndices[m.ri], addedIndices[m.ai]);
      riPtr = m.ri + 1;
      aiPtr = m.ai + 1;
    }

    while (riPtr < removedIndices.length) {
      emitPureRemoved(removedIndices[riPtr++]);
    }
    while (aiPtr < addedIndices.length) {
      emitPureAdded(addedIndices[aiPtr++]);
    }

    const endUnifiedIndex = Math.max(startUnifiedIndex, unifiedRows.length - 1);
    const kind: ChangeGroupKind =
      groupModified > 0
        ? 'modified'
        : groupAdded > 0 && groupDeleted > 0
          ? 'modified'
          : groupAdded > 0
            ? 'added'
            : 'deleted';

    // Attach pure-deletion groupId to the next unchanged line's annotation if no added/modified line exists in this hunk
    changeGroups.push({
      id: groupId,
      kind,
      startDraftLine,
      endDraftLine,
      startUnifiedIndex,
      endUnifiedIndex,
      addedLines: groupAdded,
      modifiedLines: groupModified,
      deletedLines: groupDeleted,
      label: formatGroupLabel(kind, groupAdded, groupModified, groupDeleted, startDraftLine + 1),
    });
  }

  const trailingDeletedLines = pendingDeletions;

  // Ensure empty draft (`""`) still exposes a single empty editor line annotation for textarea rendering
  if (normalizedDraft === '' && annotations.length === 0) {
    annotations.push({
      draftLineIndex: 0,
      draftLineNumber: 1,
      baselineLineIndex: null,
      baselineLineNumber: null,
      kind: 'unchanged',
      text: '',
      deletedLinesBefore: [],
      deletedBeforeCount: 0,
      changeGroupId: null,
    });
    lineKindByDraftLine.push('unchanged');
  }

  const hasChanges = totalAdded > 0 || totalModified > 0 || totalDeleted > 0;

  return {
    hasBaseline: true,
    isDirty: hasChanges,
    summary: {
      addedLines: totalAdded,
      modifiedLines: totalModified,
      deletedLines: totalDeleted,
      totalChangeGroups: changeGroups.length,
      hasChanges,
    },
    draftLines: annotations,
    trailingDeletedLines,
    unifiedRows,
    sideBySideRows,
    changeGroups,
    lineKindByDraftLine,
  };
}
