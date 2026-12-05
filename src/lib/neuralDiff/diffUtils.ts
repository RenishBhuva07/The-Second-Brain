import { diffChars, diffWordsWithSpace } from 'diff';
import type { InlineDiffSegment, UnifiedDiffRow } from './diffTypes.ts';

export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function splitNormalizedLines(text: string): string[] {
  return normalizeLineEndings(text).split('\n');
}

/**
 * Computes normalized word/character similarity in [0, 1] between two lines
 * to decide whether a removed line and added line inside a hunk represent a modification.
 */
export function computeLineSimilarity(oldLine: string, newLine: string): number {
  const a = oldLine.trim();
  const b = newLine.trim();
  if (a === b) return 1;
  if (!a || !b) return 0;

  // Fast length ratio filter
  const maxLen = Math.max(a.length, b.length);
  const minLen = Math.min(a.length, b.length);
  if (minLen / maxLen < 0.12) {
    // Still allow if shorter string is mostly contained in longer string (e.g. appended phrase)
    if (!a.includes(b) && !b.includes(a)) {
      return 0.08;
    }
  }

  const tokensA = a.split(/\s+/).filter(Boolean);
  const tokensB = b.split(/\s+/).filter(Boolean);
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);

  let intersection = 0;
  for (const tok of setA) {
    if (setB.has(tok)) intersection++;
  }
  const union = new Set([...setA, ...setB]).size;
  const jaccard = union > 0 ? intersection / union : 0;

  // Bigram character Dice coefficient helps when punctuation or single characters change (e.g. O(n²) vs O(n))
  let dice = 0;
  if (a.length >= 2 && b.length >= 2) {
    const bigramsA = new Map<string, number>();
    for (let i = 0; i < a.length - 1; i++) {
      const bg = a.slice(i, i + 2);
      bigramsA.set(bg, (bigramsA.get(bg) ?? 0) + 1);
    }
    let overlap = 0;
    for (let i = 0; i < b.length - 1; i++) {
      const bg = b.slice(i, i + 2);
      const count = bigramsA.get(bg) ?? 0;
      if (count > 0) {
        overlap++;
        bigramsA.set(bg, count - 1);
      }
    }
    dice = (2 * overlap) / (a.length - 1 + (b.length - 1));
  }

  return Math.max(jaccard, dice * 0.95);
}

/**
 * Merges consecutive segments of the same kind for clean rendering.
 */
function mergeAdjacentSegments(segments: InlineDiffSegment[]): InlineDiffSegment[] {
  const merged: InlineDiffSegment[] = [];
  for (const seg of segments) {
    if (!seg.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.kind === seg.kind) {
      prev.text += seg.text;
    } else {
      merged.push({ ...seg });
    }
  }
  return merged;
}

/**
 * Computes word-level differences with character-level refinement for replaced tokens
 * (e.g. `O(n²)` -> `O(n)`, or single-character/unicode edits inside a word).
 */
export function computeInlineWordCharDiff(
  oldLine: string,
  newLine: string
): {
  oldSegments: InlineDiffSegment[];
  newSegments: InlineDiffSegment[];
} {
  if (oldLine === newLine) {
    const seg: InlineDiffSegment[] = oldLine ? [{ text: oldLine, kind: 'unchanged' }] : [];
    return { oldSegments: seg, newSegments: [...seg] };
  }

  // For very long lines (e.g. minified code/base64), fall back to coarse diff to stay responsive
  if (oldLine.length > 2000 || newLine.length > 2000) {
    return {
      oldSegments: oldLine ? [{ text: oldLine, kind: 'removed' }] : [],
      newSegments: newLine ? [{ text: newLine, kind: 'added' }] : [],
    };
  }

  const wordParts = diffWordsWithSpace(oldLine, newLine);
  const oldSegs: InlineDiffSegment[] = [];
  const newSegs: InlineDiffSegment[] = [];

  for (let i = 0; i < wordParts.length; i++) {
    const part = wordParts[i];
    const next = wordParts[i + 1];

    // Refine paired removed + added word tokens using character diff when reasonably sized
    if (part.removed && next && next.added && part.value.length <= 120 && next.value.length <= 120) {
      const charParts = diffChars(part.value, next.value);
      const hasSharedChars = charParts.some((c) => !c.added && !c.removed && c.value.trim().length > 0);
      if (hasSharedChars) {
        for (const cp of charParts) {
          if (cp.removed) {
            oldSegs.push({ text: cp.value, kind: 'removed' });
          } else if (cp.added) {
            newSegs.push({ text: cp.value, kind: 'added' });
          } else {
            oldSegs.push({ text: cp.value, kind: 'unchanged' });
            newSegs.push({ text: cp.value, kind: 'unchanged' });
          }
        }
        i++; // consumed next
        continue;
      }
    }

    if (part.removed) {
      oldSegs.push({ text: part.value, kind: 'removed' });
    } else if (part.added) {
      newSegs.push({ text: part.value, kind: 'added' });
    } else {
      oldSegs.push({ text: part.value, kind: 'unchanged' });
      newSegs.push({ text: part.value, kind: 'unchanged' });
    }
  }

  return {
    oldSegments: mergeAdjacentSegments(oldSegs),
    newSegments: mergeAdjacentSegments(newSegs),
  };
}

/**
 * Returns the character start/end offsets for a 0-based line index in a text string.
 */
export function getLineCharRange(text: string, lineIndex: number): { start: number; end: number } {
  const lines = normalizeLineEndings(text).split('\n');
  const clamped = Math.max(0, Math.min(lineIndex, Math.max(0, lines.length - 1)));
  let start = 0;
  for (let i = 0; i < clamped; i++) {
    start += lines[i].length + 1; // +1 for '\n'
  }
  const end = start + (lines[clamped]?.length ?? 0);
  return { start, end };
}

export type CollapsedDiffDisplayItem =
  | {
      type: 'row';
      row: UnifiedDiffRow;
      rowIndex: number;
    }
  | {
      type: 'collapsed';
      id: string;
      startIndex: number;
      endIndex: number;
      hiddenCount: number;
    };

/**
 * Collapses long runs of unchanged rows in unified diff mode while retaining
 * `contextLines` rows around every changed row, and preserving user-expanded ranges.
 */
export function buildShowChangesOnlyItems(
  unifiedRows: UnifiedDiffRow[],
  expandedRangeIds: ReadonlySet<string>,
  contextLines = 3
): CollapsedDiffDisplayItem[] {
  if (unifiedRows.length === 0) return [];

  const visible = new Array<boolean>(unifiedRows.length).fill(false);
  for (let i = 0; i < unifiedRows.length; i++) {
    if (unifiedRows[i].kind !== 'unchanged') {
      const from = Math.max(0, i - contextLines);
      const to = Math.min(unifiedRows.length - 1, i + contextLines);
      for (let j = from; j <= to; j++) {
        visible[j] = true;
      }
    }
  }

  const items: CollapsedDiffDisplayItem[] = [];
  let i = 0;
  while (i < unifiedRows.length) {
    if (visible[i]) {
      items.push({ type: 'row', row: unifiedRows[i], rowIndex: i });
      i++;
      continue;
    }

    const startIndex = i;
    while (i < unifiedRows.length && !visible[i]) {
      i++;
    }
    const endIndex = i - 1;
    const collapseId = `collapse-${startIndex}-${endIndex}`;

    if (expandedRangeIds.has(collapseId) || endIndex - startIndex + 1 <= 2) {
      for (let j = startIndex; j <= endIndex; j++) {
        items.push({ type: 'row', row: unifiedRows[j], rowIndex: j });
      }
    } else {
      items.push({
        type: 'collapsed',
        id: collapseId,
        startIndex,
        endIndex,
        hiddenCount: endIndex - startIndex + 1,
      });
    }
  }

  return items;
}
