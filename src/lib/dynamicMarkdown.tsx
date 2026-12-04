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
const UNORDERED_LIST_RE = /^[-*]\s+/;
const ORDERED_LIST_RE = /^\d+\.\s+/;

function isTableLine(trimmed: string): boolean {
  return trimmed.startsWith('|') && trimmed.endsWith('|');
}

function isBlockStartLine(trimmed: string): boolean {
  return (
    !trimmed ||
    trimmed.startsWith('```') ||
    NEURAL_TABS_START_RE.test(trimmed) ||
    COMPONENT_TAG_START_RE.test(trimmed) ||
    HEADING_LINE_RE.test(trimmed) ||
    trimmed.startsWith('>') ||
    HR_LINE_RE.test(trimmed) ||
    UNORDERED_LIST_RE.test(trimmed) ||
    ORDERED_LIST_RE.test(trimmed) ||
    isTableLine(trimmed)
  );
}

export interface DynamicMarkdownProps {
  content: string;
  allowNeuralTabs?: boolean;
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
  fixedHeadingIds,
  isNestedTab = false,
}: DynamicMarkdownProps) {
  if (!content || !content.trim()) {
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

  // Remove MDX export meta block if present in raw content
  const cleanedContent = content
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

      if (language === 'mermaid') {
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
    if (NEURAL_TABS_START_RE.test(trimmed)) {
      const scannedTabs = scanNeuralTabsFromLines(lines, i);
      if (scannedTabs) {
        if (!allowNeuralTabs) {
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

    // 2. Custom Component tags from Allowlist
    const componentStartMatch = trimmed.match(COMPONENT_TAG_START_RE);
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
      if (level === 2) {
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
          className="my-6 border-l-4 border-accent bg-surface-2 py-3 pl-4 pr-3 italic text-ink rounded-r-xl"
        >
          {renderInline(quoteLines.join(' '))}
        </blockquote>
      );
      continue;
    }

    // 5. Horizontal rule: --- or ***
    if (HR_LINE_RE.test(trimmed)) {
      elements.push(<hr key={elementKey++} className="my-8 border-line" />);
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

      if (tableLines.length < 2) {
        elements.push(
          <p key={elementKey++} className="my-4 text-base leading-relaxed text-muted">
            {renderInline(tableLines[0])}
          </p>
        );
        continue;
      }

      const headerRow = tableLines[0]
        .slice(1, -1)
        .split('|')
        .map((s) => s.trim());
      // Row 1 is usually divider |---|---|
      const bodyRows = tableLines.slice(2).map((r) =>
        r
          .slice(1, -1)
          .split('|')
          .map((s) => s.trim())
      );

      const MarkdownTable = mdxComponents.table;
      elements.push(
        <MarkdownTable key={elementKey++}>
          <thead>
            <tr className="border-b border-line bg-surface-2">
              {headerRow.map((cell, cIdx) => (
                <th key={cIdx} className="px-4 py-3 text-left font-semibold text-ink">
                  {renderInline(cell)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bodyRows.map((row, rIdx) => (
              <tr key={rIdx} className="border-b border-line last:border-0 hover:bg-surface-2/40">
                {row.map((cell, cIdx) => (
                  <td key={cIdx} className="px-4 py-3 text-muted">
                    {renderInline(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </MarkdownTable>
      );
      continue;
    }

    // 7. Unordered Lists: - item or * item
    if (UNORDERED_LIST_RE.test(trimmed)) {
      const listItems: string[] = [];
      while (i < lines.length && UNORDERED_LIST_RE.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(UNORDERED_LIST_RE, ''));
        i++;
      }
      elements.push(
        <ul key={elementKey++} className="my-4 list-disc space-y-1.5 pl-6 text-muted">
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // 8. Ordered Lists: 1. item
    if (ORDERED_LIST_RE.test(trimmed)) {
      const listItems: string[] = [];
      while (i < lines.length && ORDERED_LIST_RE.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(ORDERED_LIST_RE, ''));
        i++;
      }
      elements.push(
        <ol key={elementKey++} className="my-4 list-decimal space-y-1.5 pl-6 text-muted">
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // 9. Standard Paragraph
    const paragraphLines: string[] = [];
    while (i < lines.length && !isBlockStartLine(lines[i].trim())) {
      paragraphLines.push(lines[i].trim());
      i++;
    }

    if (paragraphLines.length > 0) {
      elements.push(
        <p key={elementKey++} className="my-4 text-base leading-relaxed text-muted">
          {renderInline(paragraphLines.join(' '))}
        </p>
      );
      continue;
    }

    // Strict forward-progress invariant: guarantee the outer loop never stalls on any line
    if (i === loopStartI) {
      if (trimmed) {
        elements.push(
          <p key={elementKey++} className="my-4 text-base leading-relaxed text-muted">
            {renderInline(trimmed)}
          </p>
        );
      }
      i++;
    }
  }

  return <>{elements}</>;
}
