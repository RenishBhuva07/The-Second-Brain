import {
  computeLineStartOffsets,
  findBlockAnchorForLine,
  offsetToLineColumn,
  scanSourceBlockAnchors,
} from './sourceMapper.ts';
import type {
  NeuralFindMatch,
  NeuralFindMatchClassification,
  NeuralFindResult,
  SourceBlockAnchor,
} from './types.ts';

interface StrippedLineResult {
  plain: string;
  /** Maps each character index in `plain` to its 0-based character index in `rawLine`. */
  rawOffsets: number[];
}

/**
 * Strips common inline Markdown delimiters (`**`, `__`, `*`, `_`, `` ` ``, `~~`, `[label](url)`)
 * while preserving a 1:1 character offset map back to `rawLine`.
 */
export function stripInlineMarkdownWithMap(rawLine: string): StrippedLineResult {
  const chars: string[] = [];
  const rawOffsets: number[] = [];
  let i = 0;
  const len = rawLine.length;

  while (i < len) {
    const ch = rawLine[i];

    // Escaped character: \* \_ \` etc.
    if (ch === '\\' && i + 1 < len) {
      chars.push(rawLine[i + 1]);
      rawOffsets.push(i + 1);
      i += 2;
      continue;
    }

    // Inline code: `code`
    if (ch === '`') {
      const closeIdx = rawLine.indexOf('`', i + 1);
      if (closeIdx !== -1) {
        for (let k = i + 1; k < closeIdx; k++) {
          chars.push(rawLine[k]);
          rawOffsets.push(k);
        }
        i = closeIdx + 1;
        continue;
      }
    }

    // Markdown link: [label](url) or image ![alt](url)
    if (ch === '[') {
      const closeBracket = rawLine.indexOf(']', i + 1);
      if (closeBracket !== -1 && rawLine[closeBracket + 1] === '(') {
        const closeParen = rawLine.indexOf(')', closeBracket + 2);
        if (closeParen !== -1) {
          for (let k = i + 1; k < closeBracket; k++) {
            chars.push(rawLine[k]);
            rawOffsets.push(k);
          }
          i = closeParen + 1;
          continue;
        }
      }
    }

    // Double delimiters: **, __, ~~
    const two = rawLine.slice(i, i + 2);
    if (two === '**' || two === '__' || two === '~~') {
      i += 2;
      continue;
    }

    // Single delimiters: * or _ (only skip if not surrounded by spaces on both sides, or simple emphasis)
    if (ch === '*' || ch === '_') {
      const prev = i > 0 ? rawLine[i - 1] : ' ';
      const next = i + 1 < len ? rawLine[i + 1] : ' ';
      if (!(prev === ' ' && next === ' ')) {
        i += 1;
        continue;
      }
    }

    chars.push(ch);
    rawOffsets.push(i);
    i += 1;
  }

  return { plain: chars.join(''), rawOffsets };
}

function buildLowerCaseWithMap(input: string): {
  lower: string;
  toRawOffset: number[] | null;
} {
  const lower = input.toLowerCase();
  if (lower.length === input.length) {
    return { lower, toRawOffset: null };
  }
  const toRawOffset: number[] = [];
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const lc = input[i].toLowerCase();
    for (let k = 0; k < lc.length; k++) {
      toRawOffset.push(i);
    }
    out += lc;
  }
  return { lower: out, toRawOffset };
}

function classifyRawMatch(
  rawContent: string,
  startOffset: number,
  endOffset: number,
  lineText: string,
  column: number,
  anchor: SourceBlockAnchor | null
): NeuralFindMatchClassification {
  if (!anchor) return 'rendered';
  if (anchor.blockType === 'meta') return 'source-only';

  const trimmedLine = lineText.trim();
  if (anchor.blockType === 'code' && trimmedLine.startsWith('```')) {
    return 'source-only';
  }

  if (anchor.blockType === 'component') {
    const compName = anchor.componentName;
    if (compName === 'FlowDiagram' || compName === 'ChartBlock' || compName === 'FormulaBlock') {
      return 'source-only';
    }
    // JSX opening/closing tag or prop-only lines like `language="typescript"`
    if (/^<\/?[A-Z][a-zA-Z0-9_]*/.test(trimmedLine) || /^[a-zA-Z0-9_]+\s*=/.test(trimmedLine)) {
      return 'source-only';
    }
  }

  // Check if match is inside the `(url)` part of a Markdown link `[label](url)`
  const matchLen = endOffset - startOffset;
  if (matchLen > 0) {
    const beforeInLine = lineText.slice(0, column);
    const openParen = beforeInLine.lastIndexOf('](');
    if (openParen !== -1) {
      const closeParen = lineText.indexOf(')', openParen + 2);
      if (closeParen === -1 || column + matchLen <= closeParen) {
        return 'source-only';
      }
    }
  }

  void rawContent;
  return 'rendered';
}

export function createDraftRevisionKey(draft: string): string {
  // Fast deterministic FNV-1a 32-bit hash + length for stale mapping detection
  let hash = 0x811c9dc5;
  for (let i = 0; i < draft.length; i++) {
    hash ^= draft.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${draft.length}:${hash >>> 0}`;
}

/**
 * Pure, literal, case-insensitive search engine operating on the current Markdown draft.
 * Counts each logical occurrence once and maps every match to exact raw offsets and block anchors.
 */
export function searchMarkdownDraft(
  draft: string,
  query: string,
  providedAnchors?: readonly SourceBlockAnchor[]
): NeuralFindResult {
  const revisionKey = createDraftRevisionKey(draft);
  if (!query || query.length === 0 || !draft) {
    return {
      query,
      matches: [],
      total: 0,
      revisionKey,
    };
  }

  const anchors = providedAnchors ?? scanSourceBlockAnchors(draft);
  const lineOffsets = computeLineStartOffsets(draft);
  const lines = draft.split(/\r?\n/);

  const { lower: draftLower, toRawOffset } = buildLowerCaseWithMap(draft);
  const queryLower = query.toLowerCase();
  if (!queryLower) {
    return { query, matches: [], total: 0, revisionKey };
  }

  const rawMatches: Array<{
    startOffset: number;
    endOffset: number;
    classification?: NeuralFindMatchClassification;
  }> = [];

  // Pass 1: Literal case-insensitive search on raw draft
  let searchFrom = 0;
  while (searchFrom <= draftLower.length - queryLower.length) {
    const foundIdx = draftLower.indexOf(queryLower, searchFrom);
    if (foundIdx === -1) break;

    const rawStart = toRawOffset ? toRawOffset[foundIdx] : foundIdx;
    const lastLowerIdx = foundIdx + queryLower.length - 1;
    const rawEnd = toRawOffset
      ? (toRawOffset[lastLowerIdx] ?? rawStart) + 1
      : foundIdx + queryLower.length;

    rawMatches.push({ startOffset: rawStart, endOffset: rawEnd });
    searchFrom = foundIdx + Math.max(1, queryLower.length);
  }

  // Pass 2: Search across inline Markdown formatting (e.g. "bold text" in "**bold** text")
  // Only run when query doesn't contain newlines and doesn't already look like raw syntax
  if (!query.includes('\n')) {
    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const lineText = lines[lineIdx];
      if (!lineText) continue;

      const anchor = findBlockAnchorForLine(anchors, lineIdx);
      if (anchor && (anchor.blockType === 'code' || anchor.blockType === 'meta')) {
        continue;
      }

      // Quick check: only strip if line contains inline syntax markers
      if (
        !lineText.includes('*') &&
        !lineText.includes('_') &&
        !lineText.includes('`') &&
        !lineText.includes('~') &&
        !lineText.includes('[') &&
        !lineText.includes('\\')
      ) {
        continue;
      }

      const { plain, rawOffsets } = stripInlineMarkdownWithMap(lineText);
      if (plain === lineText || plain.length < queryLower.length) continue;

      const { lower: plainLower, toRawOffset: plainToRaw } = buildLowerCaseWithMap(plain);
      const lineStart = lineOffsets[lineIdx] ?? 0;

      let pos = 0;
      while (pos <= plainLower.length - queryLower.length) {
        const hit = plainLower.indexOf(queryLower, pos);
        if (hit === -1) break;

        const plainStart = plainToRaw ? plainToRaw[hit] : hit;
        const plainLast = plainToRaw
          ? (plainToRaw[hit + queryLower.length - 1] ?? plainStart)
          : hit + queryLower.length - 1;

        const rawStart = lineStart + (rawOffsets[plainStart] ?? 0);
        const rawEnd = lineStart + (rawOffsets[plainLast] ?? plainStart) + 1;

        // Deduplicate against Pass 1 matches that overlap this range
        const overlapsExisting = rawMatches.some(
          (m) => m.startOffset < rawEnd && m.endOffset > rawStart
        );
        if (!overlapsExisting) {
          rawMatches.push({
            startOffset: rawStart,
            endOffset: rawEnd,
            classification: 'inline-formatted',
          });
        }
        pos = hit + Math.max(1, queryLower.length);
      }
    }
  }

  rawMatches.sort((a, b) => a.startOffset - b.startOffset);

  const matches: NeuralFindMatch[] = rawMatches.map((m, idx) => {
    const startLC = offsetToLineColumn(lineOffsets, m.startOffset);
    const endLC = offsetToLineColumn(
      lineOffsets,
      Math.max(m.startOffset, m.endOffset - 1)
    );
    const anchor = findBlockAnchorForLine(anchors, startLC.lineIndex);
    const lineText = lines[startLC.lineIndex] ?? '';
    const classification =
      m.classification ??
      classifyRawMatch(
        draft,
        m.startOffset,
        m.endOffset,
        lineText,
        startLC.column,
        anchor
      );

    return {
      id: `nf-match-${idx}`,
      index: idx,
      startOffset: m.startOffset,
      endOffset: m.endOffset,
      lineIndex: startLC.lineIndex,
      lineEndIndex: endLC.lineIndex,
      column: startLC.column,
      matchedText: draft.slice(m.startOffset, m.endOffset),
      blockId: anchor?.blockId ?? null,
      classification,
    };
  });

  return {
    query,
    matches,
    total: matches.length,
    revisionKey,
  };
}
