import type { SourceBlockAnchor } from './types.ts';

const HEADING_RE = /^#{1,4}\s+/;
const LIST_RE = /^(\s*)([-*]|\d+\.)\s+/;
const HR_RE = /^(\*\*\*|---|___)$/;
const TABLE_RE = /^\|.*\|/;
const COMPONENT_START_RE = /^<([A-Z][a-zA-Z0-9_]*)\b/;

/**
 * Computes 0-based character start offsets for every line in `rawContent`
 * (preserving exact `\r\n` vs `\n` line lengths).
 */
export function computeLineStartOffsets(rawContent: string): number[] {
  const offsets: number[] = [0];
  for (let i = 0; i < rawContent.length; i++) {
    if (rawContent[i] === '\n') {
      offsets.push(i + 1);
    }
  }
  return offsets;
}

/**
 * Converts a 0-based character offset into `{ lineIndex, column }` using binary search.
 */
export function offsetToLineColumn(
  lineOffsets: readonly number[],
  offset: number
): { lineIndex: number; column: number } {
  if (lineOffsets.length === 0) return { lineIndex: 0, column: Math.max(0, offset) };
  let lo = 0;
  let hi = lineOffsets.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lineOffsets[mid] <= offset) {
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  const lineIndex = Math.max(0, hi);
  return {
    lineIndex,
    column: Math.max(0, offset - lineOffsets[lineIndex]),
  };
}

/**
 * Computes 1-based logical source `{ line, column }` from a textarea caret offset.
 */
export function computeCaretLineColumn(
  rawContent: string,
  caretOffset: number
): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(caretOffset, rawContent.length));
  const lineOffsets = computeLineStartOffsets(rawContent);
  const { lineIndex, column } = offsetToLineColumn(lineOffsets, clamped);
  return {
    line: lineIndex + 1,
    column: column + 1,
  };
}

/**
 * Lightweight, synchronous source-block scanner that mirrors DynamicMarkdown's
 * block boundaries so search matches and scroll sync share exact line anchors.
 */
export function scanSourceBlockAnchors(rawContent: string): SourceBlockAnchor[] {
  if (!rawContent) return [];

  const lineOffsets = computeLineStartOffsets(rawContent);
  const lines = rawContent.split(/\r?\n/);
  const anchors: SourceBlockAnchor[] = [];

  const lineEndOffset = (lineIdx: number): number => {
    const start = lineOffsets[lineIdx] ?? rawContent.length;
    const text = lines[lineIdx] ?? '';
    return start + text.length;
  };

  let i = 0;

  // Detect leading `export const meta = { ... };` or `import ...`
  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i++;
      continue;
    }
    if (/^export\s+const\s+meta\b/.test(trimmed)) {
      const startLine = i;
      while (i < lines.length && !/^\};?\s*$/.test(lines[i].trim())) {
        i++;
      }
      if (i < lines.length) i++;
      anchors.push({
        blockId: `nf-block-${startLine}`,
        blockType: 'meta',
        startLine,
        endLine: i - 1,
        startOffset: lineOffsets[startLine] ?? 0,
        endOffset: lineEndOffset(i - 1),
      });
      continue;
    }
    if (/^import\s+/.test(trimmed)) {
      const startLine = i;
      i++;
      anchors.push({
        blockId: `nf-block-${startLine}`,
        blockType: 'meta',
        startLine,
        endLine: startLine,
        startOffset: lineOffsets[startLine] ?? 0,
        endOffset: lineEndOffset(startLine),
      });
      continue;
    }
    break;
  }

  while (i < lines.length) {
    const loopStart = i;
    const trimmed = lines[i].trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block or mermaid
    if (trimmed.startsWith('```')) {
      const isMermaid = /^```mermaid\b/.test(trimmed);
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        i++;
      }
      if (i < lines.length) i++;
      anchors.push({
        blockId: `nf-block-${loopStart}`,
        blockType: isMermaid ? 'component' : 'code',
        startLine: loopStart,
        endLine: i - 1,
        startOffset: lineOffsets[loopStart] ?? 0,
        endOffset: lineEndOffset(i - 1),
        ...(isMermaid ? { componentName: 'FlowDiagram' } : {}),
      });
      continue;
    }

    // JSX / Custom Component block
    const compMatch = trimmed.match(COMPONENT_START_RE);
    if (compMatch) {
      const compName = compMatch[1];
      let j = i;
      let foundEnd = false;
      const singleLineSelfClosing = /\/>\s*$/.test(trimmed);
      const singleLinePaired = new RegExp(`</${compName}>\\s*$`).test(trimmed);

      if (singleLineSelfClosing || singleLinePaired) {
        foundEnd = true;
      } else {
        // Scan until matching closing tag or self-closing `/>` at start-tag end
        let depth = 0;
        const openRe = new RegExp(`<${compName}(?=[\\s>/]|$)`, 'g');
        const closeRe = new RegExp(`</${compName}>`, 'g');
        let inTemplate = false;
        while (j < lines.length) {
          const cur = lines[j];
          for (let c = 0; c < cur.length; c++) {
            if (cur[c] === '`' && cur[c - 1] !== '\\') {
              inTemplate = !inTemplate;
            }
          }
          if (!inTemplate) {
            const opens = cur.match(openRe)?.length ?? 0;
            const closes = cur.match(closeRe)?.length ?? 0;
            depth += opens - closes;
            if (/\/>\s*$/.test(cur.trim()) && depth === 1 && closes === 0) {
              foundEnd = true;
              break;
            }
            if (depth <= 0 && closes > 0) {
              foundEnd = true;
              break;
            }
          }
          j++;
        }
      }
      const endLine = foundEnd ? j : i;
      anchors.push({
        blockId: `nf-block-${loopStart}`,
        blockType: 'component',
        startLine: loopStart,
        endLine,
        startOffset: lineOffsets[loopStart] ?? 0,
        endOffset: lineEndOffset(endLine),
        componentName: compName,
      });
      i = endLine + 1;
      continue;
    }

    // Heading
    if (HEADING_RE.test(trimmed)) {
      anchors.push({
        blockId: `nf-block-${loopStart}`,
        blockType: 'heading',
        startLine: loopStart,
        endLine: loopStart,
        startOffset: lineOffsets[loopStart] ?? 0,
        endOffset: lineEndOffset(loopStart),
      });
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        i++;
      }
      anchors.push({
        blockId: `nf-block-${loopStart}`,
        blockType: 'blockquote',
        startLine: loopStart,
        endLine: i - 1,
        startOffset: lineOffsets[loopStart] ?? 0,
        endOffset: lineEndOffset(i - 1),
      });
      continue;
    }

    // HR
    if (HR_RE.test(trimmed)) {
      anchors.push({
        blockId: `nf-block-${loopStart}`,
        blockType: 'hr',
        startLine: loopStart,
        endLine: loopStart,
        startOffset: lineOffsets[loopStart] ?? 0,
        endOffset: lineEndOffset(loopStart),
      });
      i++;
      continue;
    }

    // Table
    if (TABLE_RE.test(trimmed)) {
      while (i < lines.length && TABLE_RE.test(lines[i].trim())) {
        i++;
      }
      anchors.push({
        blockId: `nf-block-${loopStart}`,
        blockType: 'table',
        startLine: loopStart,
        endLine: i - 1,
        startOffset: lineOffsets[loopStart] ?? 0,
        endOffset: lineEndOffset(i - 1),
      });
      continue;
    }

    // List
    if (LIST_RE.test(lines[i])) {
      while (i < lines.length) {
        const curTrim = lines[i].trim();
        if (!curTrim) {
          let peek = i + 1;
          while (peek < lines.length && !lines[peek].trim()) peek++;
          if (peek < lines.length && LIST_RE.test(lines[peek])) {
            i = peek;
            continue;
          }
          break;
        }
        if (
          LIST_RE.test(lines[i]) ||
          (/^\s+/.test(lines[i]) &&
            !HEADING_RE.test(curTrim) &&
            !curTrim.startsWith('```') &&
            !curTrim.startsWith('>') &&
            !TABLE_RE.test(curTrim))
        ) {
          i++;
          continue;
        }
        break;
      }
      anchors.push({
        blockId: `nf-block-${loopStart}`,
        blockType: 'list',
        startLine: loopStart,
        endLine: i - 1,
        startOffset: lineOffsets[loopStart] ?? 0,
        endOffset: lineEndOffset(i - 1),
      });
      continue;
    }

    // Paragraph
    while (i < lines.length) {
      const curTrim = lines[i].trim();
      if (
        !curTrim ||
        curTrim.startsWith('```') ||
        COMPONENT_START_RE.test(curTrim) ||
        HEADING_RE.test(curTrim) ||
        curTrim.startsWith('>') ||
        HR_RE.test(curTrim) ||
        TABLE_RE.test(curTrim) ||
        LIST_RE.test(lines[i])
      ) {
        break;
      }
      i++;
    }
    const endLine = Math.max(loopStart, i - 1);
    anchors.push({
      blockId: `nf-block-${loopStart}`,
      blockType: 'paragraph',
      startLine: loopStart,
      endLine,
      startOffset: lineOffsets[loopStart] ?? 0,
      endOffset: lineEndOffset(endLine),
    });
    if (i === loopStart) i++;
  }

  return anchors;
}

export function findBlockAnchorForLine(
  anchors: readonly SourceBlockAnchor[],
  lineIndex: number
): SourceBlockAnchor | null {
  if (anchors.length === 0) return null;
  let lo = 0;
  let hi = anchors.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const anchor = anchors[mid];
    if (lineIndex < anchor.startLine) {
      hi = mid - 1;
    } else if (lineIndex > anchor.endLine) {
      lo = mid + 1;
    } else {
      return anchor;
    }
  }
  return null;
}
