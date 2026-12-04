import { Component, type ReactNode } from 'react';
import { mdxComponents } from '../components/content/MdxComponents.tsx';
import { NeuralTabs, type NeuralTabsRenderItem } from '../components/content/NeuralTabs.tsx';
import { scanNeuralTabsFromLines } from './neuralTabs.ts';
import { parsePropsString, sanitizeUrl } from './propParser.ts';
import { createHeadingIdGenerator } from './text.ts';

/**
 * Safe component allowlist mapping to validated MDX components.
 * Arbitrary tags and scripts outside this list are rejected.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ALLOWED_COMPONENTS: Record<string, React.ComponentType<any>> = {
  Annotation: mdxComponents.Annotation,
  BeforeAfter: mdxComponents.BeforeAfter,
  Callout: mdxComponents.Callout,
  ChartBlock: mdxComponents.ChartBlock,
  CodeBlock: mdxComponents.CodeBlock,
  ComparisonTable: mdxComponents.ComparisonTable,
  ConceptCard: mdxComponents.ConceptCard,
  DataTable: mdxComponents.DataTable,
  FlowDiagram: mdxComponents.FlowDiagram,
  FormulaBlock: mdxComponents.FormulaBlock,
  HighlightText: mdxComponents.HighlightText,
  ImageBlock: mdxComponents.ImageBlock,
  KeyTakeaways: mdxComponents.KeyTakeaways,
  NeuralTabs: mdxComponents.NeuralTabs,
  NoteLink: mdxComponents.NoteLink,
  QuoteBlock: mdxComponents.QuoteBlock,
  StepList: mdxComponents.StepList,
  TabItem: mdxComponents.TabItem,
};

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
    isTableLine(trimmed)
  );
}

interface ParsedListItem {
  text: string;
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

      items.push({ text: match[3].trim(), children: [] });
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
  isNeuralIQ: boolean,
  depth = 0
): ReactNode {
  const Tag = node.ordered ? 'ol' : 'ul';
  const listClass = isNeuralIQ
    ? `${depth === 0 ? 'my-3 first:mt-0 last:mb-0' : 'mt-1.5 mb-0.5'} ${
        node.ordered ? 'list-decimal' : 'list-disc'
      } space-y-1.5 pl-5 text-sm leading-relaxed text-[#E5E5E5] sm:text-[15px]`
    : `${depth === 0 ? 'my-4' : 'mt-1.5 mb-0.5'} ${
        node.ordered ? 'list-decimal' : 'list-disc'
      } space-y-1.5 pl-6 text-muted`;

  return (
    <Tag key={key} className={listClass}>
      {node.items.map((item, idx) => (
        <li key={idx} className="leading-relaxed">
          {item.text.includes('\n') ? (
            <span className="whitespace-pre-wrap">{renderInline(item.text)}</span>
          ) : (
            renderInline(item.text)
          )}
          {item.children.map((child, childIdx) =>
            renderParsedList(child, `${idx}-${childIdx}`, isNeuralIQ, depth + 1)
          )}
        </li>
      ))}
    </Tag>
  );
}

export interface DynamicMarkdownProps {
  content: string;
  allowNeuralTabs?: boolean;
  allowComponents?: boolean;
  variant?: 'default' | 'neuralIQ';
  fixedHeadingIds?: string[];
  isNestedTab?: boolean;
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
}: DynamicMarkdownProps) {
  const isNeuralIQ = variant === 'neuralIQ';
  const effectiveAllowComponents = isNeuralIQ ? false : allowComponents;
  const effectiveAllowTabs = isNeuralIQ ? false : allowNeuralTabs;

  if (!content || !content.trim()) {
    if (isNeuralIQ) {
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
  const cleanedContent = isNeuralIQ
    ? content.trim()
    : content
        .replace(/^export\s+const\s+meta[\s\S]*?^\};?\s*/m, '')
        .replace(/^import\s.*$/gm, '')
        .trim();

  const lines = cleanedContent.split(/\r?\n/);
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
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // skip closing ```
      const code = codeLines.join('\n');

      if (language === 'mermaid' && !isNeuralIQ) {
        const FlowDiagram = mdxComponents.FlowDiagram;
        elements.push(
          <ComponentErrorBoundary key={elementKey++} name="FlowDiagram">
            <FlowDiagram chart={code} />
          </ComponentErrorBoundary>
        );
      } else {
        const CodeBlock = mdxComponents.CodeBlock;
        elements.push(
          <ComponentErrorBoundary key={elementKey++} name="CodeBlock">
            <CodeBlock language={language || 'text'} code={code} />
          </ComponentErrorBoundary>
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

        const tabItems: NeuralTabsRenderItem[] = scannedTabs.items.map((item) => {
          const itemHeadingIds = collectHeadingIdsInMarkdown(item.rawBody, generateHeadingId);
          return {
            id: item.id,
            label: item.label,
            headingIds: itemHeadingIds,
            renderContent: () => (
              <DynamicMarkdown
                content={item.rawBody}
                allowNeuralTabs={false}
                fixedHeadingIds={itemHeadingIds}
                isNestedTab
              />
            ),
          };
        });

        elements.push(
          <ComponentErrorBoundary key={elementKey++} name="NeuralTabs">
            <NeuralTabs items={tabItems} />
          </ComponentErrorBoundary>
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
      const ComponentToRender = ALLOWED_COMPONENTS[componentName];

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

      // Check if self-closing on a single line or multi-line
      let tagBuffer = '';
      while (i < lines.length) {
        tagBuffer += (tagBuffer ? '\n' : '') + lines[i];
        if (tagBuffer.includes('/>') || tagBuffer.includes(`</${componentName}>`)) {
          i++;
          break;
        }
        i++;
      }

      // Check self-closing: <Component ... />
      const selfCloseMatch = tagBuffer.match(new RegExp(`^<${componentName}\\b([\\s\\S]*?)\\/>`));
      if (selfCloseMatch) {
        const props = parsePropsString(selfCloseMatch[1]);
        if ('src' in props) props.src = sanitizeUrl(props.src);
        if ('href' in props) props.href = sanitizeUrl(props.href);
        elements.push(
          <ComponentErrorBoundary key={elementKey++} name={componentName}>
            <ComponentToRender {...props} />
          </ComponentErrorBoundary>
        );
        continue;
      }

      // Paired tag: <Component ...>children</Component>
      const pairedMatch = tagBuffer.match(
        new RegExp(`^<${componentName}\\b([\\s\\S]*?)>([\\s\\S]*?)<\\/${componentName}>`)
      );
      if (pairedMatch) {
        const props = parsePropsString(pairedMatch[1]);
        if ('src' in props) props.src = sanitizeUrl(props.src);
        if ('href' in props) props.href = sanitizeUrl(props.href);
        const innerContent = pairedMatch[2];
        const childrenToRender =
          componentName === 'CodeBlock'
            ? innerContent.replace(/^\r?\n/, '').replace(/\r?\n\s*$/, '')
            : renderInline(innerContent.trim());
        elements.push(
          <ComponentErrorBoundary key={elementKey++} name={componentName}>
            <ComponentToRender {...props}>{childrenToRender}</ComponentToRender>
          </ComponentErrorBoundary>
        );
        continue;
      }

      // Fallback if tag was unclosed or malformed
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
      if (isNeuralIQ) {
        if (level === 1) {
          elements.push(
            <h1
              key={elementKey++}
              className="mt-6 first:mt-0 mb-3 text-xl font-bold tracking-tight text-[#F5F5F5] sm:text-2xl"
            >
              {renderInline(headingText)}
            </h1>
          );
        } else if (level === 2) {
          elements.push(
            <h2
              key={elementKey++}
              className="mt-6 first:mt-0 mb-2.5 text-lg font-bold tracking-tight text-[#F5F5F5] sm:text-xl"
            >
              {renderInline(headingText)}
            </h2>
          );
        } else if (level === 3) {
          elements.push(
            <h3
              key={elementKey++}
              className="mt-5 first:mt-0 mb-2 text-base font-semibold tracking-tight text-[#F5F5F5] sm:text-[17px]"
            >
              {renderInline(headingText)}
            </h3>
          );
        } else {
          elements.push(
            <h4
              key={elementKey++}
              className="mt-4 first:mt-0 mb-1.5 text-sm font-semibold text-[#F5F5F5] sm:text-[15px]"
            >
              {renderInline(headingText)}
            </h4>
          );
        }
      } else if (level === 2) {
        const H2 = mdxComponents.h2;
        elements.push(<H2 key={elementKey++} id={resolveHeadingId(headingText)}>{renderInline(headingText)}</H2>);
      } else if (level === 3) {
        const H3 = mdxComponents.h3;
        elements.push(<H3 key={elementKey++} id={resolveHeadingId(headingText)}>{renderInline(headingText)}</H3>);
      } else if (level === 1) {
        elements.push(
          <h1 key={elementKey++} className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">
            {renderInline(headingText)}
          </h1>
        );
      } else {
        elements.push(
          <h4 key={elementKey++} className="text-base font-semibold text-ink">
            {renderInline(headingText)}
          </h4>
        );
      }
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
      elements.push(
        <blockquote
          key={elementKey++}
          className={
            isNeuralIQ
              ? 'my-4 rounded-r-xl border-l-2 border-[#FFA116]/75 bg-[#262626] py-2.5 pl-4 pr-3 text-sm italic leading-relaxed text-[#E5E5E5] sm:text-[15px]'
              : 'my-6 border-l-4 border-accent bg-surface-2 py-3 pl-4 pr-3 italic text-ink rounded-r-xl'
          }
        >
          {renderInline(quoteLines.join(' '))}
        </blockquote>
      );
      continue;
    }

    // 5. Horizontal rule: --- or *** or ___
    if (HR_LINE_RE.test(trimmed)) {
      elements.push(
        <hr
          key={elementKey++}
          className={isNeuralIQ ? 'my-5 border-white/[0.10]' : 'my-8 border-line'}
        />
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
        elements.push(
          <p
            key={elementKey++}
            className={
              isNeuralIQ
                ? 'my-3 first:mt-0 last:mb-0 text-sm leading-relaxed text-[#E5E5E5] sm:text-[15px]'
                : 'my-4 text-base leading-relaxed text-muted'
            }
          >
            {renderInline(tableLines.join(' '))}
          </p>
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

      if (isNeuralIQ) {
        elements.push(
          <div
            key={elementKey++}
            className="scrollbar-thin my-4 overflow-x-auto rounded-xl border border-white/[0.09] bg-[#262626]"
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
                      {renderInline(cell)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bodyRows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className="border-b border-white/[0.07] last:border-0 transition-colors hover:bg-white/[0.03]"
                  >
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`px-3.5 py-2.5 align-top leading-relaxed text-[#E5E5E5] ${alignClass(cIdx)}`}
                      >
                        {renderInline(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      } else {
        const MarkdownTable = mdxComponents.table;
        elements.push(
          <MarkdownTable key={elementKey++}>
            <thead>
              <tr className="border-b border-line bg-surface-2">
                {headerRow.map((cell, cIdx) => (
                  <th key={cIdx} className={`px-4 py-3 font-semibold text-ink ${alignClass(cIdx)}`}>
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b border-line last:border-0 hover:bg-surface-2/40">
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className={`px-4 py-3 text-muted ${alignClass(cIdx)}`}>
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </MarkdownTable>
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
        elements.push(renderParsedList(parsed.node, elementKey++, isNeuralIQ));
      }
      i = parsed.nextIndex;
      continue;
    }

    // 9. Standard Paragraph
    const paragraphLines: string[] = [];
    while (i < lines.length && !isBlockStartLine(lines[i].trim(), effectiveAllowComponents)) {
      paragraphLines.push(lines[i].trim());
      i++;
    }

    if (paragraphLines.length > 0) {
      elements.push(
        <p
          key={elementKey++}
          className={
            isNeuralIQ
              ? 'my-3 first:mt-0 last:mb-0 text-sm leading-relaxed text-[#E5E5E5] sm:text-[15px]'
              : 'my-4 text-base leading-relaxed text-muted'
          }
        >
          {renderInline(paragraphLines.join(' '))}
        </p>
      );
      continue;
    }

    // Strict forward-progress invariant: guarantee the outer loop never stalls on any line
    if (i === loopStartI) {
      if (trimmed) {
        elements.push(
          <p
            key={elementKey++}
            className={
              isNeuralIQ
                ? 'my-3 first:mt-0 last:mb-0 text-sm leading-relaxed text-[#E5E5E5] sm:text-[15px]'
                : 'my-4 text-base leading-relaxed text-muted'
            }
          >
            {renderInline(trimmed)}
          </p>
        );
      }
      i++;
    }
  }

  return <>{elements}</>;
}
