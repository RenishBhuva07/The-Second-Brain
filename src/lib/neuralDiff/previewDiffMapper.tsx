import {
  Children,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';
import type {
  DiffLineAnnotation,
  InlineDiffSegment,
  NeuralDiffResult,
} from './diffTypes.ts';
import { computeInlineWordCharDiff, normalizeLineEndings } from './diffUtils.ts';
import { renderInline } from '../inlineRenderer.tsx';

export type PreviewBlockDiffStatus = 'unchanged' | 'added' | 'modified';

export interface PreviewRangeClassification {
  status: PreviewBlockDiffStatus;
  changeGroupId: number | null;
  annotations: DiffLineAnnotation[];
}

/**
 * Computes the 0-based line offset of `cleanedContent` inside `rawContent`
 * after DynamicMarkdown strips front-matter/imports and trims outer whitespace.
 */
export function computeCleanedLineOffset(
  rawContent: string,
  cleanedContent: string
): number {
  if (!cleanedContent) return 0;
  const rawLines = normalizeLineEndings(rawContent).split('\n');
  const firstCleanedLine = normalizeLineEndings(cleanedContent).split('\n')[0] ?? '';
  if (!firstCleanedLine) return 0;

  for (let i = 0; i < rawLines.length; i++) {
    if (rawLines[i].trim() === firstCleanedLine.trim()) {
      return i;
    }
  }
  return 0;
}

/**
 * Classifies a [startLine, endLine] source range in DynamicMarkdown against `NeuralDiffResult`.
 */
export function classifyPreviewRange(
  diff: NeuralDiffResult | undefined,
  startLine: number,
  endLine: number,
  lineOffset = 0
): PreviewRangeClassification {
  if (!diff || !diff.hasBaseline || !diff.summary.hasChanges) {
    return { status: 'unchanged', changeGroupId: null, annotations: [] };
  }

  const from = Math.max(0, startLine + lineOffset);
  const to = Math.min(diff.draftLines.length - 1, endLine + lineOffset);
  if (from > to) {
    return { status: 'unchanged', changeGroupId: null, annotations: [] };
  }

  const slice: DiffLineAnnotation[] = [];
  let nonEmptyCount = 0;
  let addedCount = 0;
  let modifiedCount = 0;
  let firstGroupId: number | null = null;

  for (let idx = from; idx <= to; idx++) {
    const ann = diff.draftLines[idx];
    if (!ann) continue;
    slice.push(ann);
    if (ann.changeGroupId !== null && firstGroupId === null) {
      firstGroupId = ann.changeGroupId;
    }
    if (ann.text.trim() !== '') {
      nonEmptyCount++;
    }
    if (ann.kind === 'added') addedCount++;
    if (ann.kind === 'modified') modifiedCount++;
  }

  if (addedCount === 0 && modifiedCount === 0) {
    return { status: 'unchanged', changeGroupId: null, annotations: slice };
  }

  // If every non-empty line (or all lines) in the block was newly added -> added
  const allAdded =
    addedCount > 0 &&
    modifiedCount === 0 &&
    slice.every((a) => a.kind === 'added' || (nonEmptyCount > 0 && a.text.trim() === ''));

  return {
    status: allAdded ? 'added' : 'modified',
    changeGroupId: firstGroupId,
    annotations: slice,
  };
}

function extractNodeText(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return '';
  }
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractNodeText).join('');
  }
  if (isValidElement<{ children?: ReactNode; className?: string }>(node)) {
    // Skip KaTeX / FormulaBlock opaque HTML elements
    if (
      typeof node.props?.className === 'string' &&
      node.props.className.includes('brain-formula')
    ) {
      return '';
    }
    if (node.props && 'children' in node.props) {
      return extractNodeText(node.props.children);
    }
  }
  return '';
}

interface HighlightRange {
  start: number;
  end: number;
}

function buildAddedRanges(segments: InlineDiffSegment[]): HighlightRange[] {
  const ranges: HighlightRange[] = [];
  let cursor = 0;
  for (const seg of segments) {
    const len = seg.text.length;
    if (seg.kind === 'added' && len > 0) {
      ranges.push({ start: cursor, end: cursor + len });
    }
    cursor += len;
  }
  return ranges;
}

function splitStringByRanges(
  text: string,
  offset: number,
  ranges: HighlightRange[],
  keyPrefix: string
): ReactNode {
  const endOffset = offset + text.length;
  const overlapping = ranges.filter((r) => r.end > offset && r.start < endOffset);
  if (overlapping.length === 0) {
    return text;
  }

  const parts: ReactNode[] = [];
  let localPos = 0;
  for (let i = 0; i < overlapping.length; i++) {
    const r = overlapping[i];
    const relStart = Math.max(0, r.start - offset);
    const relEnd = Math.min(text.length, r.end - offset);
    if (relStart > localPos) {
      parts.push(text.slice(localPos, relStart));
    }
    if (relEnd > relStart) {
      parts.push(
        <mark
          key={`${keyPrefix}-hl-${i}`}
          data-nd-preview-word="true"
          className="nd-preview-word"
        >
          {text.slice(relStart, relEnd)}
        </mark>
      );
    }
    localPos = Math.max(localPos, relEnd);
  }
  if (localPos < text.length) {
    parts.push(text.slice(localPos));
  }
  return parts.length === 1 ? parts[0] : parts;
}

function applyRangesToReactTree(
  nodes: ReactNode,
  ranges: HighlightRange[],
  cursorRef: { pos: number },
  keyPrefix: string
): ReactNode {
  return Children.map(nodes, (child, idx) => {
    if (child === null || child === undefined || typeof child === 'boolean') {
      return child;
    }
    if (typeof child === 'string' || typeof child === 'number') {
      const str = String(child);
      const start = cursorRef.pos;
      cursorRef.pos += str.length;
      return splitStringByRanges(str, start, ranges, `${keyPrefix}-${idx}`);
    }
    if (isValidElement<{ children?: ReactNode; className?: string }>(child)) {
      if (
        typeof child.props?.className === 'string' &&
        child.props.className.includes('brain-formula')
      ) {
        return child;
      }
      if (child.props && 'children' in child.props && child.props.children !== undefined) {
        const nextChildren = applyRangesToReactTree(
          child.props.children,
          ranges,
          cursorRef,
          `${keyPrefix}-${idx}`
        );
        return cloneElement(child as ReactElement<{ children?: ReactNode }>, {}, nextChildren);
      }
      return child;
    }
    return child;
  });
}

/**
 * Safely renders inline Markdown with React-native word-level diff highlighting
 * by comparing rendered text nodes without breaking Markdown syntax or mutating DOM.
 */
export function renderInlineWithDiff(
  newInlineText: string,
  oldInlineText?: string | null
): ReactNode[] {
  const renderedNew = renderInline(newInlineText);
  if (!oldInlineText || oldInlineText === newInlineText) {
    return renderedNew;
  }

  const renderedOld = renderInline(oldInlineText);
  const oldVisible = extractNodeText(renderedOld);
  const newVisible = extractNodeText(renderedNew);

  if (!newVisible || oldVisible === newVisible) {
    return renderedNew;
  }

  const { newSegments } = computeInlineWordCharDiff(oldVisible, newVisible);
  const ranges = buildAddedRanges(newSegments);
  if (ranges.length === 0) {
    return renderedNew;
  }

  const cursorRef = { pos: 0 };
  const result = applyRangesToReactTree(renderedNew, ranges, cursorRef, 'nd');
  return Array.isArray(result) ? result : [result];
}
