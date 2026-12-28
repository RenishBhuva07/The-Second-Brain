import { Component, type ReactNode } from 'react';
import { mdxComponents } from '../components/content/MdxComponents.tsx';
import { NeuralTabs, type NeuralTabsRenderItem } from '../components/content/NeuralTabs.tsx';
import { DiffPreviewBlock } from '../components/neuralDiff/DiffPreviewBlock.tsx';
import type { PreviewDiffContext } from './neuralDiff/diffTypes.ts';
import {
  classifyPreviewRange,
  computeCleanedLineOffset,
  renderInlineWithDiff,
} from './neuralDiff/previewDiffMapper.tsx';
import { scanJsxElement } from './mdxConverter.ts';
import { scanNeuralTabsFromLines } from './neuralTabs.ts';
import { parsePropsString, sanitizeUrl } from './propParser.ts';
import { createHeadingIdGenerator } from './text.ts';

/**
 * Safe component allowlist mapping to validated MDX components.
 * Arbitrary tags and scripts outside this list are rejected.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getAllowedComponent(name: string): React.ComponentType<any> | undefined {
  switch (name) {
    case 'Annotation':
      return mdxComponents.Annotation;
    case 'BeforeAfter':
      return mdxComponents.BeforeAfter;
    case 'Callout':
      return mdxComponents.Callout;
    case 'ChartBlock':
      return mdxComponents.ChartBlock;
    case 'CodeBlock':
      return mdxComponents.CodeBlock;
    case 'ComparisonTable':
      return mdxComponents.ComparisonTable;
    case 'ConceptCard':
      return mdxComponents.ConceptCard;
    case 'DataTable':
      return mdxComponents.DataTable;
    case 'FlowDiagram':
      return mdxComponents.FlowDiagram;
    case 'FormulaBlock':
      return mdxComponents.FormulaBlock;
    case 'HighlightText':
      return mdxComponents.HighlightText;
    case 'ImageBlock':
      return mdxComponents.ImageBlock;
    case 'KeyTakeaways':
      return mdxComponents.KeyTakeaways;
    case 'NeuralInterview':
      return mdxComponents.NeuralInterview;
    case 'NeuralTabs':
      return mdxComponents.NeuralTabs;
    case 'NoteLink':
      return mdxComponents.NoteLink;
    case 'QuoteBlock':
      return mdxComponents.QuoteBlock;
    case 'StepList':
      return mdxComponents.StepList;
    case 'TabItem':
      return mdxComponents.TabItem;
    default:
      return undefined;
  }
}

/**
 * Error boundary for isolating malformed components without crashing the page.
 */
interface ComponentErrorBoundaryProps {
  name: string;
  children: ReactNode;
}

interface ComponentErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class ComponentErrorBoundary extends Component<
  ComponentErrorBoundaryProps,
  ComponentErrorBoundaryState
> {
  constructor(props: ComponentErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ComponentErrorBoundaryState {
    return { hasError: true, errorMessage: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="my-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-700 dark:text-amber-300">
          <p className="font-semibold">
            Unable to render &lt;{this.props.name} /&gt;
          </p>
          <p className="mt-1 font-mono text-[11px] opacity-80">
            {this.state.errorMessage}
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

export { decodeHtmlEntities, renderInline } from './inlineRenderer.tsx';
import { renderInline } from './inlineRenderer.tsx';
import { parseStandaloneMarkdownImage } from './themedIllustrationRegistry.ts';

function normalizeFirstLine(body: string): string {
  return body.trim().split(/\r?\n/)[0]?.trim() ?? '';
}

function collectHeadingIdsInMarkdown(
  markdown: string,
  nextHeadingId: (text: string) => string
): string[] {
  const ids: string[] = [];
  const lines = markdown.split(/\r?\n/);
  let inFence = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = trimmed.match(/^(#{2,3})\s+(.+)$/);
    if (m) {
      const cleanText = m[2].trim().replace(/`([^`]+)`/g, '$1');
      ids.push(nextHeadingId(cleanText));
    }
  }
  return ids;
}

const HEADING_LINE_RE = /^(#{1,4})\s+(.+)$/;
const COMPONENT_TAG_START_RE = /^<([A-Z][a-zA-Z0-9_]*)\b/;
const NEURAL_TABS_START_RE = /^<NeuralTabs(?=[\s>/]|$)/;
const HR_LINE_RE = /^(\*\*\*|---|___)$/;
const LIST_ITEM_RE = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
const TABLE_SEPARATOR_CELL_RE = /^:?-{3,}:?$/;

type TableAlignment = 'left' | 'center' | 'right';

function splitTableCells(line: string): string[] {
  let working = line.trim();
  if (working.startsWith('|')) working = working.slice(1);
  if (working.endsWith('|') && !working.endsWith('\\|')) working = working.slice(0, -1);

  const cells: string[] = [];
  let current = '';
  for (let idx = 0; idx < working.length; idx++) {
    const ch = working[idx];
    if (ch === '\\' && working[idx + 1] === '|') {
      current += '|';
      idx++;
      continue;
    }
    if (ch === '|') {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function parseTableSeparatorRow(line: string): TableAlignment[] | null {
  if (!line.includes('|')) return null;
  const cells = splitTableCells(line);
  if (cells.length === 0) return null;
  const alignments: TableAlignment[] = [];
  for (const cell of cells) {
    const trimmed = cell.trim();
    if (!TABLE_SEPARATOR_CELL_RE.test(trimmed)) {
      return null;
    }
    if (trimmed.startsWith(':') && trimmed.endsWith(':')) {
      alignments.push('center');
    } else if (trimmed.endsWith(':')) {
      alignments.push('right');
    } else {
      alignments.push('left');
    }
  }
  return alignments;
}

function isTableLine(trimmed: string): boolean {
  return trimmed.startsWith('|') && trimmed.includes('|', 1);
}

function isBlockStartLine(trimmed: string, allowComponents = true): boolean {
  return (
    !trimmed ||
    trimmed.startsWith('```') ||
    (allowComponents && NEURAL_TABS_START_RE.test(trimmed)) ||
    (allowComponents && COMPONENT_TAG_START_RE.test(trimmed)) ||
    HEADING_LINE_RE.test(trimmed) ||
    trimmed.startsWith('>') ||
    HR_LINE_RE.test(trimmed) ||
    LIST_ITEM_RE.test(trimmed) ||
    isTableLine(trimmed) ||
    Boolean(parseStandaloneMarkdownImage(trimmed))
  );
}

interface ParsedListItem {
  text: string;
  lineIndex: number;
  children: ParsedListNode[];
}

interface ParsedListNode {
  ordered: boolean;
  items: ParsedListItem[];
}

function getIndentWidth(indent: string): number {
  return indent.replace(/\t/g, '  ').length;
}

function parseMarkdownList(
  lines: string[],
  startIndex: number,
  baseIndent: number,
  ordered: boolean
): { node: ParsedListNode; nextIndex: number } {
  const items: ParsedListItem[] = [];
  let i = startIndex;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      // Peek past blank lines to see if the list continues at >= baseIndent
      let peek = i + 1;
      while (peek < lines.length && !lines[peek].trim()) peek++;
      if (peek >= lines.length) break;
      const nextMatch = lines[peek].match(LIST_ITEM_RE);
      if (nextMatch && getIndentWidth(nextMatch[1]) >= baseIndent) {
        i = peek;
        continue;
      }
      break;
    }

    const match = rawLine.match(LIST_ITEM_RE);
    if (match) {
      const itemIndent = getIndentWidth(match[1]);
      const itemOrdered = /^\d+\.$/.test(match[2]);

      if (itemIndent < baseIndent) {
        break;
      }

      if (itemIndent > baseIndent && items.length > 0) {
        const sub = parseMarkdownList(lines, i, itemIndent, itemOrdered);
        items[items.length - 1].children.push(sub.node);
        i = sub.nextIndex;
        continue;
      }

      if (itemIndent === baseIndent && itemOrdered !== ordered) {
        break;
      }

      items.push({ text: match[3].trim(), lineIndex: i, children: [] });
      i++;
      continue;
    }

    // Continuation line for current list item if indented deeper than baseIndent and not a new block
    const leadingIndent = getIndentWidth(rawLine.match(/^(\s*)/)?.[1] ?? '');
    if (
      items.length > 0 &&
      leadingIndent > baseIndent &&
      !trimmed.startsWith('```') &&
      !HEADING_LINE_RE.test(trimmed) &&
      !trimmed.startsWith('>') &&
      !HR_LINE_RE.test(trimmed) &&
      !isTableLine(trimmed)
    ) {
      items[items.length - 1].text = items[items.length - 1].text
        ? `${items[items.length - 1].text}\n${trimmed}`
        : trimmed;
      i++;
      continue;
    }

    break;
  }

  return { node: { ordered, items }, nextIndex: i };
}

function renderParsedList(
  node: ParsedListNode,
  key: string | number,
  variant: 'default' | 'neuralIQ' | 'neuralInterview' | 'callout',
  depth = 0,
  previewDiff?: PreviewDiffContext,
  lineOffset = 0,
  enableSourceAnchors = false
): ReactNode {
  const isNeuralIQ = variant === 'neuralIQ';
  const isNeuralInterview = variant === 'neuralInterview';
  const isCallout = variant === 'callout';
  const Tag = node.ordered ? 'ol' : 'ul';
  const listClass = isNeuralIQ
    ? `${depth === 0 ? 'my-3 first:mt-0 last:mb-0' : 'mt-1.5 mb-0.5'} ${
        node.ordered ? 'list-decimal' : 'list-disc'
      } space-y-1.5 pl-5 text-sm leading-relaxed text-[#E5E5E5] sm:text-[15px]`
    : isNeuralInterview
      ? `${depth === 0 ? 'my-4 first:mt-0 last:mb-0' : 'mt-1.5 mb-0.5'} ${
          node.ordered ? 'list-decimal' : 'list-disc'
        } space-y-1.5 pl-5 text-sm leading-relaxed text-inherit marker:text-accent`
      : isCallout
        ? `${depth === 0 ? 'my-0' : 'mt-1.5 mb-0.5'} ${
            node.ordered ? 'list-decimal' : 'list-disc'
          } space-y-1.5 pl-5 text-inherit marker:text-accent`
        : `${depth === 0 ? 'my-4' : 'mt-1.5 mb-0.5'} ${
            node.ordered ? 'list-decimal' : 'list-disc'
          } space-y-1.5 pl-6 text-muted`;

  const activeDiff = previewDiff?.enabled ? previewDiff.diff : undefined;

  return (
    <Tag key={key} className={listClass}>
      {node.items.map((item, idx) => {
        const cls = activeDiff
          ? classifyPreviewRange(activeDiff, item.lineIndex, item.lineIndex, lineOffset)
          : null;
        const status = cls?.status ?? 'unchanged';
        const oldRaw = cls?.annotations[0]?.originalText;
        const oldItemText =
          status === 'modified' && oldRaw
            ? oldRaw.replace(/^\s*(?:[-*]|\d+\.)\s+/, '').trim()
            : null;
        const renderedText = item.text.includes('\n') ? (
          <span className="whitespace-pre-wrap">
            {oldItemText ? renderInlineWithDiff(item.text, oldItemText) : renderInline(item.text)}
          </span>
        ) : oldItemText ? (
          renderInlineWithDiff(item.text, oldItemText)
        ) : (
          renderInline(item.text)
        );

        const itemDiffClass =
          status === 'added'
            ? 'nd-line-added rounded-md px-2 py-0.5 border-l-2'
            : status === 'modified'
              ? 'nd-line-modified rounded-md px-2 py-0.5 border-l-2'
              : '';
        const itemDiffStyle =
          status === 'added'
            ? { borderColor: 'rgb(var(--nd-added-gutter))' }
            : status === 'modified'
              ? { borderColor: 'rgb(var(--nd-modified-gutter))' }
              : undefined;

        const rawItemLine = lineOffset + item.lineIndex;

        return (
          <li
            key={idx}
            data-nd-status={status !== 'unchanged' ? status : undefined}
            data-nd-change-group={status !== 'unchanged' ? (cls?.changeGroupId ?? undefined) : undefined}
            data-nf-line-start={enableSourceAnchors ? rawItemLine : undefined}
            data-nf-line-end={enableSourceAnchors ? rawItemLine : undefined}
            style={itemDiffStyle}
            className={`leading-relaxed ${itemDiffClass}`}
          >
            {renderedText}
            {item.children.map((child, childIdx) =>
              renderParsedList(
                child,
                `${idx}-${childIdx}`,
                variant,
                depth + 1,
                previewDiff,
                lineOffset,
                enableSourceAnchors
              )
            )}
          </li>
        );
      })}
    </Tag>
  );
}

export interface DynamicMarkdownProps {
  content: string;
  allowNeuralTabs?: boolean;
  allowComponents?: boolean;
  variant?: 'default' | 'neuralIQ' | 'neuralInterview' | 'callout';
  fixedHeadingIds?: string[];
  isNestedTab?: boolean;
  previewDiff?: PreviewDiffContext;
  enableSourceAnchors?: boolean;
}

/**
 * Dynamic Markdown parser and renderer.
 * Handles headings, code blocks, tables, lists, quotes, and allowlisted components.
 */
export function DynamicMarkdown({
  content,
  allowNeuralTabs = true,
  allowComponents = true,
  variant = 'default',
  fixedHeadingIds,
  isNestedTab = false,
  previewDiff,
  enableSourceAnchors = false,
}: DynamicMarkdownProps) {
  const isNeuralIQ = variant === 'neuralIQ';
  const isNeuralInterview = variant === 'neuralInterview';
  const isCallout = variant === 'callout';
  const isScopedMarkdown = isNeuralIQ || isNeuralInterview || isCallout;
  const effectiveAllowComponents = isScopedMarkdown ? false : allowComponents;
  const effectiveAllowTabs = isScopedMarkdown ? false : allowNeuralTabs;

  if (!content || !content.trim()) {
    if (isScopedMarkdown) {
      return null;
    }
    if (isNestedTab) {
      return <p className="text-sm italic text-muted">This tab has no content yet.</p>;
    }
    return (
      <div className="my-12 rounded-2xl border border-dashed border-line p-8 text-center text-muted">
        <p className="text-base font-medium">This note has no content yet.</p>
        <p className="mt-1 text-sm text-muted/80">Add explanations, code blocks, or diagrams.</p>
      </div>
    );
  }

  // Remove MDX export meta block if present in raw content (notes only)
  const cleanedContent = isScopedMarkdown
    ? content.trim()
    : content
        .replace(/^export\s+const\s+meta[\s\S]*?^\};?\s*/m, '')
        .replace(/^import\s.*$/gm, '')
        .trim();

  const lines = cleanedContent.split(/\r?\n/);
  const activeDiff = previewDiff?.enabled ? previewDiff.diff : undefined;
  const baseLineOffset =
    previewDiff?.lineOffset !== undefined
      ? previewDiff.lineOffset
      : activeDiff || enableSourceAnchors
        ? computeCleanedLineOffset(content, cleanedContent)
        : 0;
  const wrapDiff = (
    node: ReactNode,
    startLine: number,
    endLine: number,
    keyVal: number
  ): ReactNode => {
    const rawStart = baseLineOffset + startLine;
    const rawEnd = baseLineOffset + endLine;
    const blockId = enableSourceAnchors ? `nf-block-${rawStart}` : undefined;

    if (activeDiff) {
      const cls = classifyPreviewRange(activeDiff, startLine, endLine, baseLineOffset);
      if (cls.status !== 'unchanged') {
        return (
          <DiffPreviewBlock
            key={`nd-wrap-${keyVal}`}
            status={cls.status}
            changeGroupId={cls.changeGroupId}
            sourceBlockId={blockId}
            sourceLineStart={enableSourceAnchors ? rawStart : undefined}
            sourceLineEnd={enableSourceAnchors ? rawEnd : undefined}
          >
            {node}
          </DiffPreviewBlock>
        );
      }
    }

    if (enableSourceAnchors) {
      return (
        <div
          key={`nf-wrap-${keyVal}`}
          data-nf-block-id={blockId}
          data-nf-line-start={rawStart}
          data-nf-line-end={rawEnd}
        >
          {node}
        </div>
      );
    }

    return node;
  };
  const elements: ReactNode[] = [];
  const generateHeadingId = createHeadingIdGenerator();
  let fixedHeadingCursor = 0;
  const resolveHeadingId = (rawHeadingText: string): string => {
    const clean = rawHeadingText.trim().replace(/`([^`]+)`/g, '$1');
    if (fixedHeadingIds && fixedHeadingCursor < fixedHeadingIds.length) {
      return fixedHeadingIds[fixedHeadingCursor++];
    }
    return generateHeadingId(clean);
  };

  let i = 0;
  let elementKey = 0;

  while (i < lines.length) {
    const loopStartI = i;
    const line = lines[i];
    const trimmed = line.trim();

    // Blank line
    if (!trimmed) {
      i++;
      continue;
    }

    // 1. Fenced Code Block or Mermaid Diagram: ```lang ... ```
    if (trimmed.startsWith('```')) {
      const match = trimmed.match(/^```([a-zA-Z0-9_-]*)/);
      const language = match ? match[1] : 'text';
      const codeLines: string[] = [];
      const codeStartLine = i + 1;
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // skip closing ```
      const code = codeLines.join('\n');
      const blockKey = elementKey++;

      if (language === 'mermaid' && !isScopedMarkdown) {
        const FlowDiagram = mdxComponents.FlowDiagram;
        elements.push(
          wrapDiff(
            <ComponentErrorBoundary key={blockKey} name="FlowDiagram">
              <FlowDiagram chart={code} />
            </ComponentErrorBoundary>,
            loopStartI,
            i - 1,
            blockKey
          )
        );
      } else {
        const CodeBlock = mdxComponents.CodeBlock;
        const diffLineStatuses = activeDiff
          ? codeLines.map((_, codeIdx) => {
              const cls = classifyPreviewRange(
                activeDiff,
                codeStartLine + codeIdx,
                codeStartLine + codeIdx,
                baseLineOffset
              );
              return cls.status;
            })
          : undefined;
        elements.push(
          wrapDiff(
            <ComponentErrorBoundary key={blockKey} name="CodeBlock">
              <CodeBlock
                language={language || 'text'}
                code={code}
                diffLineStatuses={diffLineStatuses}
              />
            </ComponentErrorBoundary>,
            loopStartI,
            i - 1,
            blockKey
          )
        );
      }
      continue;
    }

    // 1.5 NeuralTabs Component (<NeuralTabs>...</NeuralTabs>)
    if (effectiveAllowComponents && NEURAL_TABS_START_RE.test(trimmed)) {
      const scannedTabs = scanNeuralTabsFromLines(lines, i);
      if (scannedTabs) {
        if (!effectiveAllowTabs) {
          elements.push(
            <div
              key={elementKey++}
              className="my-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300"
            >
              Nested &lt;NeuralTabs&gt; inside another tab is not supported.
            </div>
          );
          i = scannedTabs.endLineIndex + 1;
          continue;
        }

        const tabsContainerCls = activeDiff
          ? classifyPreviewRange(activeDiff, loopStartI, scannedTabs.endLineIndex, baseLineOffset)
          : null;
        let tabSearchStart = loopStartI;

        const tabItems: NeuralTabsRenderItem[] = scannedTabs.items.map((item) => {
          const itemHeadingIds = collectHeadingIdsInMarkdown(item.rawBody, generateHeadingId);
          let tabLineOffset = baseLineOffset;
          let tabDiffStatus: 'unchanged' | 'added' | 'modified' = 'unchanged';

          if (activeDiff && item.rawBody.trim()) {
            const firstBodyLine = normalizeFirstLine(item.rawBody);
            for (let k = tabSearchStart; k <= scannedTabs.endLineIndex; k++) {
              if (lines[k].trim() === firstBodyLine) {
                tabLineOffset = baseLineOffset + k;
                const bodyLineCount = item.rawBody.split(/\r?\n/).length;
                const tabCls = classifyPreviewRange(
                  activeDiff,
                  k,
                  k + bodyLineCount - 1,
                  baseLineOffset
                );
                tabDiffStatus = tabCls.status;
                tabSearchStart = k + bodyLineCount;
                break;
              }
            }
          }

          return {
            id: item.id,
            label: item.label,
            headingIds: itemHeadingIds,
            diffStatus: tabDiffStatus,
            renderContent: () => (
              <DynamicMarkdown
                content={item.rawBody}
                allowNeuralTabs={false}
                fixedHeadingIds={itemHeadingIds}
                isNestedTab
                previewDiff={
                  activeDiff
                    ? { enabled: true, diff: activeDiff, lineOffset: tabLineOffset }
                    : undefined
                }
              />
            ),
          };
        });

        const blockKey = elementKey++;
        const node = (
          <ComponentErrorBoundary key={blockKey} name="NeuralTabs">
            <NeuralTabs items={tabItems} />
          </ComponentErrorBoundary>
        );
        elements.push(
          tabsContainerCls && tabsContainerCls.status !== 'unchanged' ? (
            <DiffPreviewBlock
              key={`nd-wrap-${blockKey}`}
              status={tabsContainerCls.status}
              changeGroupId={tabsContainerCls.changeGroupId}
              sourceBlockId={enableSourceAnchors ? `nf-block-${baseLineOffset + loopStartI}` : undefined}
              sourceLineStart={enableSourceAnchors ? baseLineOffset + loopStartI : undefined}
              sourceLineEnd={enableSourceAnchors ? baseLineOffset + scannedTabs.endLineIndex : undefined}
            >
              {node}
            </DiffPreviewBlock>
          ) : enableSourceAnchors ? (
            <div
              key={`nf-wrap-${blockKey}`}
              data-nf-block-id={`nf-block-${baseLineOffset + loopStartI}`}
              data-nf-line-start={baseLineOffset + loopStartI}
              data-nf-line-end={baseLineOffset + scannedTabs.endLineIndex}
            >
              {node}
            </div>
          ) : (
            node
          )
        );
        i = scannedTabs.endLineIndex + 1;
        continue;
      }
    }

    // 2. Custom Component tags from Allowlist (disabled in pure-Markdown Neural IQ mode)
    const componentStartMatch = effectiveAllowComponents
      ? trimmed.match(COMPONENT_TAG_START_RE)
      : null;
    if (componentStartMatch) {
      const componentName = componentStartMatch[1];
      const ComponentToRender = getAllowedComponent(componentName);

      if (!ComponentToRender) {
        elements.push(
          <div
            key={elementKey++}
            className="my-4 rounded-xl border border-line bg-surface-2 p-4 text-xs font-mono text-muted"
          >
            Unsupported component &lt;{componentName} /&gt;
          </div>
        );
        i++;
        continue;
      }

      const scanned = scanJsxElement(lines, i);
      const isClosedSelfClosing =
        Boolean(scanned?.isSelfClosing) && (scanned?.endLineIndex ?? lines.length) < lines.length;
      const isClosedPaired =
        Boolean(scanned) &&
        !scanned!.isSelfClosing &&
        scanned!.rawJsx.includes(`</${componentName}>`);

      if (scanned && isClosedSelfClosing) {
        const props = parsePropsString(scanned.attrString);
        if ('src' in props) props.src = sanitizeUrl(props.src);
        if ('href' in props) props.href = sanitizeUrl(props.href);
        const blockKey = elementKey++;
        elements.push(
          wrapDiff(
            <ComponentErrorBoundary key={blockKey} name={componentName}>
              <ComponentToRender {...props} />
            </ComponentErrorBoundary>,
            loopStartI,
            scanned.endLineIndex,
            blockKey
          )
        );
        i = scanned.endLineIndex + 1;
        continue;
      }

      if (scanned && isClosedPaired) {
        const props = parsePropsString(scanned.attrString);
        if ('src' in props) props.src = sanitizeUrl(props.src);
        if ('href' in props) props.href = sanitizeUrl(props.href);
        const innerContent = scanned.innerChildren;
        const childrenToRender =
          componentName === 'CodeBlock'
            ? innerContent.replace(/^\r?\n/, '').replace(/\r?\n\s*$/, '')
            : componentName === 'Callout'
              ? (
                <DynamicMarkdown
                  content={innerContent}
                  variant="callout"
                  allowComponents={false}
                  allowNeuralTabs={false}
                />
              )
              : renderInline(innerContent.trim());
        const blockKey = elementKey++;
        elements.push(
          wrapDiff(
            <ComponentErrorBoundary key={blockKey} name={componentName}>
              <ComponentToRender {...props}>{childrenToRender}</ComponentToRender>
            </ComponentErrorBoundary>,
            loopStartI,
            scanned.endLineIndex,
            blockKey
          )
        );
        i = scanned.endLineIndex + 1;
        continue;
      }

      // Fallback if tag was unclosed or malformed during live editing
      i = scanned ? Math.min(scanned.endLineIndex + 1, lines.length) : i + 1;
      elements.push(
        <div key={elementKey++} className="my-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-600">
          Malformed component tag &lt;{componentName}&gt;
        </div>
      );
      continue;
    }

    // 3. Headings: #, ##, ###, ####
    const headingMatch = trimmed.match(HEADING_LINE_RE);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2].trim();
      const headingCls = activeDiff
        ? classifyPreviewRange(activeDiff, loopStartI, loopStartI, baseLineOffset)
        : null;
      const oldHeadingText =
        headingCls?.status === 'modified' && headingCls.annotations[0]?.originalText
          ? headingCls.annotations[0].originalText.trim().replace(/^#{1,4}\s+/, '').trim()
          : null;
      const renderedHeading = oldHeadingText
        ? renderInlineWithDiff(headingText, oldHeadingText)
        : renderInline(headingText);
      const blockKey = elementKey++;
      let headingNode: ReactNode;

      if (isNeuralIQ) {
        if (level === 1) {
          headingNode = (
            <h1
              key={blockKey}
              className="mt-6 first:mt-0 mb-3 text-xl font-bold tracking-tight text-[#F5F5F5] sm:text-2xl"
            >
              {renderedHeading}
            </h1>
          );
        } else if (level === 2) {
          headingNode = (
            <h2
              key={blockKey}
              className="mt-6 first:mt-0 mb-2.5 text-lg font-bold tracking-tight text-[#F5F5F5] sm:text-xl"
            >
              {renderedHeading}
            </h2>
          );
        } else if (level === 3) {
          headingNode = (
            <h3
              key={blockKey}
              className="mt-5 first:mt-0 mb-2 text-base font-semibold tracking-tight text-[#F5F5F5] sm:text-[17px]"
            >
              {renderedHeading}
            </h3>
          );
        } else {
          headingNode = (
            <h4
              key={blockKey}
              className="mt-4 first:mt-0 mb-1.5 text-sm font-semibold text-[#F5F5F5] sm:text-[15px]"
            >
              {renderedHeading}
            </h4>
          );
        }
      } else if (isNeuralInterview) {
        if (level === 1) {
          headingNode = (
            <h1 key={blockKey} className="mt-4 first:mt-0 mb-2 text-lg font-bold tracking-tight text-ink">
              {renderedHeading}
            </h1>
          );
        } else if (level === 2) {
          headingNode = (
            <h2 key={blockKey} className="mt-4 first:mt-0 mb-1.5 text-base font-bold tracking-tight text-ink">
              {renderedHeading}
            </h2>
          );
        } else if (level === 3) {
          headingNode = (
            <h3 key={blockKey} className="mt-3 first:mt-0 mb-1.5 text-sm font-semibold tracking-tight text-ink sm:text-[15px]">
              {renderedHeading}
            </h3>
          );
        } else {
          headingNode = (
            <h4 key={blockKey} className="mt-3 first:mt-0 mb-1 text-sm font-semibold text-ink">
              {renderedHeading}
            </h4>
          );
        }
      } else if (level === 2) {
        const H2 = mdxComponents.h2;
        headingNode = <H2 key={blockKey} id={resolveHeadingId(headingText)}>{renderedHeading}</H2>;
      } else if (level === 3) {
        const H3 = mdxComponents.h3;
        headingNode = <H3 key={blockKey} id={resolveHeadingId(headingText)}>{renderedHeading}</H3>;
      } else if (level === 1) {
        headingNode = (
          <h1 key={blockKey} className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            {renderedHeading}
          </h1>
        );
      } else {
        headingNode = (
          <h4 key={blockKey} className="text-base font-semibold text-ink">
            {renderedHeading}
          </h4>
        );
      }
      elements.push(wrapDiff(headingNode, loopStartI, loopStartI, blockKey));
      i++;
      continue;
    }

    // 4. Blockquotes: > quote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      const blockKey = elementKey++;
      const quoteCls = activeDiff
        ? classifyPreviewRange(activeDiff, loopStartI, i - 1, baseLineOffset)
        : null;
      const oldQuoteText =
        quoteCls?.status === 'modified' && quoteCls.annotations.length > 0
          ? quoteCls.annotations
              .map((a) => (a.originalText ?? a.text).trim().replace(/^>\s?/, ''))
              .join(' ')
          : null;
      elements.push(
        wrapDiff(
          <blockquote
            key={blockKey}
            className={
              isNeuralIQ
                ? 'my-4 rounded-r-xl border-l-2 border-[#FFA116]/75 bg-[#262626] py-2.5 pl-4 pr-3 text-sm italic leading-relaxed text-[#E5E5E5] sm:text-[15px]'
                : isNeuralInterview
                  ? 'my-3 first:mt-0 last:mb-0 rounded-r-lg border-l-2 border-accent/60 bg-surface-2/60 py-2 pl-3.5 pr-3 text-sm italic leading-relaxed text-ink/85'
                  : 'my-6 border-l-4 border-accent bg-surface-2 py-3 pl-4 pr-3 italic text-ink rounded-r-xl'
            }
          >
            {oldQuoteText
              ? renderInlineWithDiff(quoteLines.join(' '), oldQuoteText)
              : renderInline(quoteLines.join(' '))}
          </blockquote>,
          loopStartI,
          i - 1,
          blockKey
        )
      );
      continue;
    }

    // 5. Horizontal rule: --- or *** or ___
    if (HR_LINE_RE.test(trimmed)) {
      const blockKey = elementKey++;
      elements.push(
        wrapDiff(
          <hr
            key={blockKey}
            className={
              isNeuralIQ
                ? 'my-5 border-white/[0.10]'
                : isNeuralInterview
                  ? 'my-4 border-line'
                  : 'my-8 border-line'
            }
          />,
          loopStartI,
          loopStartI,
          blockKey
        )
      );
      i++;
      continue;
    }

    // 6. Markdown Tables: | ... |
    if (isTableLine(trimmed)) {
      const tableLines: string[] = [];
      while (i < lines.length && isTableLine(lines[i].trim())) {
        tableLines.push(lines[i].trim());
        i++;
      }

      const alignments = tableLines.length >= 2 ? parseTableSeparatorRow(tableLines[1]) : null;
      if (tableLines.length < 2 || !alignments) {
        const blockKey = elementKey++;
        elements.push(
          wrapDiff(
            <p
              key={blockKey}
              className={
                isNeuralIQ
                  ? 'my-3 first:mt-0 last:mb-0 text-sm leading-relaxed text-[#E5E5E5] sm:text-[15px]'
                  : isNeuralInterview
                    ? 'my-4 first:mt-0 last:mb-0 whitespace-pre-line text-sm leading-relaxed text-inherit'
                    : 'my-4 text-base leading-relaxed text-muted'
              }
            >
              {renderInline(tableLines.join(isNeuralInterview ? '\n' : ' '))}
            </p>,
            loopStartI,
            i - 1,
            blockKey
          )
        );
        continue;
      }

      const headerRow = splitTableCells(tableLines[0]);
      const colCount = Math.max(headerRow.length, alignments.length);
      const bodyRows = tableLines.slice(2).map((r) => {
        const parsed = splitTableCells(r);
        while (parsed.length < colCount) parsed.push('');
        return parsed.slice(0, colCount);
      });

      const alignClass = (colIdx: number) => {
        const align = alignments[colIdx] ?? 'left';
        return align === 'center' ? 'text-center' : align === 'right' ? 'text-right' : 'text-left';
      };

      const headerCls = activeDiff
        ? classifyPreviewRange(activeDiff, loopStartI, loopStartI, baseLineOffset)
        : null;
      const oldHeaderCells =
        headerCls?.status === 'modified' && headerCls.annotations[0]?.originalText
          ? splitTableCells(headerCls.annotations[0].originalText)
          : null;

      const renderTableRow = (row: string[], rIdx: number, isDarkIQ: boolean) => {
        const rowLineIdx = loopStartI + 2 + rIdx;
        const rowCls = activeDiff
          ? classifyPreviewRange(activeDiff, rowLineIdx, rowLineIdx, baseLineOffset)
          : null;
        const rowStatus = rowCls?.status ?? 'unchanged';
        const oldCells =
          rowStatus === 'modified' && rowCls?.annotations[0]?.originalText
            ? splitTableCells(rowCls.annotations[0].originalText)
            : null;
        const rowStyle =
          rowStatus === 'added'
            ? {
                backgroundColor: 'rgb(var(--nd-added-bg))',
                boxShadow: 'inset 3px 0 0 rgb(var(--nd-added-gutter))',
              }
            : rowStatus === 'modified'
              ? {
                  backgroundColor: 'rgb(var(--nd-modified-bg))',
                  boxShadow: 'inset 3px 0 0 rgb(var(--nd-modified-gutter))',
                }
              : undefined;

        return (
          <tr
            key={rIdx}
            data-nd-status={rowStatus !== 'unchanged' ? rowStatus : undefined}
            data-nf-line-start={enableSourceAnchors ? baseLineOffset + rowLineIdx : undefined}
            data-nf-line-end={enableSourceAnchors ? baseLineOffset + rowLineIdx : undefined}
            style={rowStyle}
            className={
              isDarkIQ
                ? 'border-b border-white/[0.07] last:border-0 transition-colors hover:bg-white/[0.03]'
                : 'border-b border-line last:border-0 hover:bg-surface-2/40'
            }
          >
            {row.map((cell, cIdx) => (
              <td
                key={cIdx}
                className={
                  isDarkIQ
                    ? `px-3.5 py-2.5 align-top leading-relaxed text-[#E5E5E5] ${alignClass(cIdx)}`
                    : `px-4 py-3 text-muted ${alignClass(cIdx)}`
                }
              >
                {oldCells && oldCells[cIdx] !== undefined
                  ? renderInlineWithDiff(cell, oldCells[cIdx])
                  : renderInline(cell)}
              </td>
            ))}
          </tr>
        );
      };

      const blockKey = elementKey++;
      const tableWholeCls = activeDiff
        ? classifyPreviewRange(activeDiff, loopStartI, i - 1, baseLineOffset)
        : null;
      const wrapWholeTable = tableWholeCls?.status === 'added';

      if (isNeuralIQ) {
        const tableNode = (
          <div
            key={blockKey}
            className="scrollbar-thin scrollbar-dark my-4 overflow-x-auto rounded-xl border border-white/[0.09] bg-[#262626]"
          >
            <table className="w-full min-w-[24rem] border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-white/[0.09] bg-[#2C2C2C]">
                  {headerRow.map((cell, cIdx) => (
                    <th
                      key={cIdx}
                      scope="col"
                      className={`px-3.5 py-2.5 font-semibold text-[#F5F5F5] ${alignClass(cIdx)}`}
                    >
                      {oldHeaderCells && oldHeaderCells[cIdx] !== undefined
                        ? renderInlineWithDiff(cell, oldHeaderCells[cIdx])
                        : renderInline(cell)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>{bodyRows.map((row, rIdx) => renderTableRow(row, rIdx, true))}</tbody>
            </table>
          </div>
        );
        elements.push(
          wrapWholeTable ? (
            <DiffPreviewBlock
              key={`nd-wrap-${blockKey}`}
              status="added"
              sourceBlockId={enableSourceAnchors ? `nf-block-${baseLineOffset + loopStartI}` : undefined}
              sourceLineStart={enableSourceAnchors ? baseLineOffset + loopStartI : undefined}
              sourceLineEnd={enableSourceAnchors ? baseLineOffset + i - 1 : undefined}
            >
              {tableNode}
            </DiffPreviewBlock>
          ) : enableSourceAnchors ? (
            <div
              key={`nf-wrap-${blockKey}`}
              data-nf-block-id={`nf-block-${baseLineOffset + loopStartI}`}
              data-nf-line-start={baseLineOffset + loopStartI}
              data-nf-line-end={baseLineOffset + i - 1}
            >
              {tableNode}
            </div>
          ) : (
            tableNode
          )
        );
      } else {
        const MarkdownTable = mdxComponents.table;
        const tableNode = (
          <MarkdownTable key={blockKey}>
            <thead>
              <tr className="border-b border-line bg-surface-2">
                {headerRow.map((cell, cIdx) => (
                  <th key={cIdx} className={`px-4 py-3 font-semibold text-ink ${alignClass(cIdx)}`}>
                    {oldHeaderCells && oldHeaderCells[cIdx] !== undefined
                      ? renderInlineWithDiff(cell, oldHeaderCells[cIdx])
                      : renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>{bodyRows.map((row, rIdx) => renderTableRow(row, rIdx, false))}</tbody>
          </MarkdownTable>
        );
        elements.push(
          wrapWholeTable ? (
            <DiffPreviewBlock
              key={`nd-wrap-${blockKey}`}
              status="added"
              sourceBlockId={enableSourceAnchors ? `nf-block-${baseLineOffset + loopStartI}` : undefined}
              sourceLineStart={enableSourceAnchors ? baseLineOffset + loopStartI : undefined}
              sourceLineEnd={enableSourceAnchors ? baseLineOffset + i - 1 : undefined}
            >
              {tableNode}
            </DiffPreviewBlock>
          ) : enableSourceAnchors ? (
            <div
              key={`nf-wrap-${blockKey}`}
              data-nf-block-id={`nf-block-${baseLineOffset + loopStartI}`}
              data-nf-line-start={baseLineOffset + loopStartI}
              data-nf-line-end={baseLineOffset + i - 1}
            >
              {tableNode}
            </div>
          ) : (
            tableNode
          )
        );
      }
      continue;
    }

    // 7 & 8. Nested & Flat Ordered/Unordered Lists
    const listMatch = line.match(LIST_ITEM_RE);
    if (listMatch) {
      const baseIndent = getIndentWidth(listMatch[1]);
      const ordered = /^\d+\.$/.test(listMatch[2]);
      const parsed = parseMarkdownList(lines, i, baseIndent, ordered);
      if (parsed.node.items.length > 0) {
        const listKey = elementKey++;
        const listNode = renderParsedList(
          parsed.node,
          listKey,
          variant,
          0,
          previewDiff,
          baseLineOffset,
          enableSourceAnchors
        );
        elements.push(
          enableSourceAnchors ? (
            <div
              key={`nf-wrap-${listKey}`}
              data-nf-block-id={`nf-block-${baseLineOffset + loopStartI}`}
              data-nf-line-start={baseLineOffset + loopStartI}
              data-nf-line-end={baseLineOffset + parsed.nextIndex - 1}
            >
              {listNode}
            </div>
          ) : (
            listNode
          )
        );
      }
      i = parsed.nextIndex;
      continue;
    }

    // 8.5 Standalone Markdown Image: ![alt](url) or ![alt](url "title")
    const standaloneImg = parseStandaloneMarkdownImage(trimmed);
    if (standaloneImg) {
      const safeSrc = sanitizeUrl(standaloneImg.url);
      if (safeSrc && safeSrc !== '#') {
        const ImageBlockComp = mdxComponents.ImageBlock;
        const blockKey = elementKey++;
        elements.push(
          wrapDiff(
            <ImageBlockComp
              key={blockKey}
              src={safeSrc}
              alt={standaloneImg.alt}
              caption={standaloneImg.title}
              title={standaloneImg.title}
            />,
            loopStartI,
            loopStartI,
            blockKey
          )
        );
      }
      i++;
      continue;
    }

    // 9. Standard Paragraph
    const paragraphLines: string[] = [];
    while (i < lines.length && !isBlockStartLine(lines[i].trim(), effectiveAllowComponents)) {
      paragraphLines.push(lines[i].trim());
      i++;
    }

    if (paragraphLines.length > 0) {
      const blockKey = elementKey++;
      const paraCls = activeDiff
        ? classifyPreviewRange(activeDiff, loopStartI, i - 1, baseLineOffset)
        : null;
      const oldParaText =
        paraCls?.status === 'modified' && paraCls.annotations.length > 0
          ? paraCls.annotations
              .map((a) => (a.originalText ?? (a.kind === 'added' ? '' : a.text)).trim())
              .filter(Boolean)
              .join(' ')
          : null;
      elements.push(
        wrapDiff(
          <p
            key={blockKey}
            className={
              isNeuralIQ
                ? 'my-3 first:mt-0 last:mb-0 text-sm leading-relaxed text-[#E5E5E5] sm:text-[15px]'
                : isNeuralInterview
                  ? 'my-2.5 first:mt-0 last:mb-0 whitespace-pre-line text-sm leading-relaxed text-inherit'
                  : isCallout
                    ? 'my-0 leading-relaxed text-inherit'
                    : 'my-4 text-base leading-relaxed text-muted'
            }
          >
            {oldParaText
              ? renderInlineWithDiff(paragraphLines.join(isNeuralInterview ? '\n' : ' '), oldParaText)
              : renderInline(paragraphLines.join(isNeuralInterview ? '\n' : ' '))}
          </p>,
          loopStartI,
          i - 1,
          blockKey
        )
      );
      continue;
    }

    // Strict forward-progress invariant: guarantee the outer loop never stalls on any line
    if (i === loopStartI) {
      if (trimmed) {
        const blockKey = elementKey++;
        elements.push(
          wrapDiff(
            <p
              key={blockKey}
              className={
                isNeuralIQ
                  ? 'my-3 first:mt-0 last:mb-0 text-sm leading-relaxed text-[#E5E5E5] sm:text-[15px]'
                  : isNeuralInterview
                    ? 'my-4 first:mt-0 last:mb-0 whitespace-pre-line text-sm leading-relaxed text-inherit'
                    : 'my-4 text-base leading-relaxed text-muted'
              }
            >
              {renderInline(trimmed)}
            </p>,
            loopStartI,
            loopStartI,
            blockKey
          )
        );
      }
      i++;
    }
  }

  return <>{elements}</>;
}
