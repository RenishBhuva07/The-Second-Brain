import { computeLineStartOffsets } from './sourceMapper.ts';

const INTERACTIVE_DESCENDANT_SELECTOR = [
  'a',
  'button',
  'input',
  'textarea',
  'select',
  'option',
  'label',
  '[role="button"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[contenteditable="true"]',
  '.recharts-wrapper',
  '.mermaid',
  '[data-no-jump="true"]',
].join(', ');

export function isInteractivePreviewTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest(INTERACTIVE_DESCENDANT_SELECTOR));
}

export interface JumpToSourceTarget {
  lineIndex: number;
  startOffset: number;
  endOffset: number;
}

/**
 * Resolves a Markdown caret/selection target from a source-anchored Preview element
 * and optional clicked text snippet.
 */
export function resolveJumpToSourceTarget(
  rawContent: string,
  lineStart: number,
  lineEnd: number,
  selectedOrClickedText?: string
): JumpToSourceTarget {
  const lineOffsets = computeLineStartOffsets(rawContent);
  const lines = rawContent.split(/\r?\n/);
  const clampedStartLine = Math.max(0, Math.min(lines.length - 1, lineStart));
  const clampedEndLine = Math.max(clampedStartLine, Math.min(lines.length - 1, lineEnd));

  // If user double-clicked a specific word/phrase, try to locate it inside [clampedStartLine, clampedEndLine]
  const needle = selectedOrClickedText?.trim();
  if (needle && needle.length >= 2 && !needle.includes('\n')) {
    const lowerNeedle = needle.toLowerCase();
    for (let ln = clampedStartLine; ln <= clampedEndLine; ln++) {
      const lineText = lines[ln] ?? '';
      const idx = lineText.toLowerCase().indexOf(lowerNeedle);
      if (idx !== -1) {
        const offset = (lineOffsets[ln] ?? 0) + idx;
        return {
          lineIndex: ln,
          startOffset: offset,
          endOffset: offset + needle.length,
        };
      }
    }
  }

  // Otherwise position caret at the start of editable content on clampedStartLine
  const lineText = lines[clampedStartLine] ?? '';
  let columnOffset = 0;
  const headingMatch = lineText.match(/^(#{1,4}\s+)/);
  const listMatch = lineText.match(/^(\s*(?:[-*]|\d+\.)\s+)/);
  const quoteMatch = lineText.match(/^(>\s?)/);
  if (headingMatch) {
    columnOffset = headingMatch[1].length;
  } else if (listMatch) {
    columnOffset = listMatch[1].length;
  } else if (quoteMatch) {
    columnOffset = quoteMatch[1].length;
  }

  const startOffset = (lineOffsets[clampedStartLine] ?? 0) + columnOffset;
  return {
    lineIndex: clampedStartLine,
    startOffset,
    endOffset: startOffset,
  };
}
