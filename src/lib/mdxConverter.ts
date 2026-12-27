import { slugToUUID } from './uuid.ts';
import { createHeadingIdGenerator } from './text.ts';
import { jsToJson, parsePropsString, parsePropValue } from './propParser.ts';
import { parseStandaloneMarkdownImage } from './themedIllustrationRegistry.ts';
import { formatNoteLinkTag } from './neuralLinks.ts';
import {
  buildNeuralTabsBlock,
  formatNeuralTabsMarkdown,
  scanNeuralTabsFromLines,
} from './neuralTabs.ts';
import {
  formatNeuralInterviewMarkdown,
  normalizeInterviewQuestions,
} from './neuralInterview.ts';
import type { TopicMeta } from '../types/content.ts';
import type {
  ContentBlock,
  CodeBlock,
  MermaidBlock,
  CalloutBlock,
  ComparisonTableBlock,
  DataTableBlock,
  KeyTakeawaysBlock,
  FormulaBlock,
  AnnotationBlock,
  BeforeAfterBlock,
  ConceptCardBlock,
  ImageBlock,
  StepGuideBlock,
  BlockquoteBlock,
  NoteLinkBlock,
  NeuralTabItem,
  NeuralTabsBlock,
  NeuralInterviewBlock,
  CustomBlock,
  StructuredDocument,
  CalloutVariant,
  HeadingLevel,
} from '../types/structuredContent.ts';

export interface NoteConversionResult {
  id: string;
  slug: string;
  meta: TopicMeta;
  document: StructuredDocument;
  plainText: string;
  codeExamples: number;
  toc: { id: string; text: string; level: 2 | 3 }[];
  blockCounts: Record<string, number>;
  warnings: string[];
}

export interface DryRunMigrationReport {
  totalFiles: number;
  successfulConversions: number;
  failedConversions: number;
  totalBlocks: number;
  totalWarnings: number;
  blockTypeBreakdown: Record<string, number>;
  results: NoteConversionResult[];
  unsupportedFeatures: string[];
}

/**
 * Extracts and parses the `export const meta = { ... }` block from an MDX source.
 * Supports single-line and multi-line objects, arrays, and properties safely.
 */
export function parseMdxMeta(source: string): TopicMeta {
  const metaMatch = source.match(/export\s+const\s+meta\s*=\s*(\{[\s\S]*?\n\};?)/m);
  if (!metaMatch) {
    throw new Error('Missing "export const meta = { ... }" declaration in MDX file.');
  }

  const metaStr = metaMatch[1].replace(/;?\s*$/, '');
  let parsedMeta: Record<string, unknown> = {};

  try {
    parsedMeta = JSON.parse(jsToJson(metaStr));
  } catch {
    // Robust fallback: line-by-line parsing if full object JSON conversion has quirks
    const lines = metaStr.split('\n');
    for (const line of lines) {
      const fieldMatch = line.match(/^\s*([a-zA-Z0-9_]+)\s*:\s*(.+?),?\s*$/);
      if (fieldMatch) {
        const key = fieldMatch[1];
        const valStr = fieldMatch[2];
        parsedMeta[key] = parsePropValue(valStr);
      }
    }
  }

  if (!parsedMeta.slug || !parsedMeta.title || !parsedMeta.category) {
    throw new Error('Incomplete metadata in MDX: missing required fields (slug, title, category).');
  }

  return {
    slug: String(parsedMeta.slug),
    title: String(parsedMeta.title),
    category: String(parsedMeta.category),
    subcategory: parsedMeta.subcategory ? String(parsedMeta.subcategory) : undefined,
    description: parsedMeta.description ? String(parsedMeta.description) : '',
    tags: Array.isArray(parsedMeta.tags) ? (parsedMeta.tags as string[]) : [],
    readingTime: typeof parsedMeta.readingTime === 'number' ? parsedMeta.readingTime : 5,
    createdAt: parsedMeta.createdAt ? String(parsedMeta.createdAt) : new Date().toISOString().split('T')[0],
    updatedAt: parsedMeta.updatedAt ? String(parsedMeta.updatedAt) : new Date().toISOString().split('T')[0],
    featured: Boolean(parsedMeta.featured),
    order: typeof parsedMeta.order === 'number' ? parsedMeta.order : undefined,
    related: Array.isArray(parsedMeta.related) ? (parsedMeta.related as string[]) : undefined,
  };
}

/**
 * Robust state-machine scanner for extracting a JSX component element from lines.
 * Correctly accounts for quotes, template strings, brace nesting, and self-closing tags.
 * Never performs vulnerable backtracking regexes.
 */
export function scanJsxElement(
  lines: string[],
  startIndex: number
): {
  componentName: string;
  attrString: string;
  innerChildren: string;
  isSelfClosing: boolean;
  endLineIndex: number;
  rawJsx: string;
} | null {
  const firstLine = lines[startIndex].trim();
  const tagMatch = firstLine.match(/^<([A-Z][a-zA-Z0-9]+)/);
  if (!tagMatch) return null;

  const componentName = tagMatch[1];
  let lineIdx = startIndex;
  let charIdx = lines[lineIdx].indexOf(`<${componentName}`) + componentName.length + 1;

  let inString: string | null = null;
  let braceDepth = 0;
  let attrString = '';
  let isOpeningTagDone = false;
  let isSelfClosing = false;
  let rawJsx = lines[startIndex];

  // 1. Scan opening tag attributes
  while (lineIdx < lines.length && !isOpeningTagDone) {
    const currentLine = lines[lineIdx];

    while (charIdx < currentLine.length) {
      const ch = currentLine[charIdx];

      if (inString) {
        if (ch === '\\') {
          attrString += ch;
          charIdx++;
          if (charIdx < currentLine.length) {
            attrString += currentLine[charIdx];
          }
        } else if (ch === inString) {
          inString = null;
          attrString += ch;
        } else {
          attrString += ch;
        }
      } else {
        if (ch === '"' || ch === "'" || ch === '`') {
          inString = ch;
          attrString += ch;
        } else if (ch === '{') {
          braceDepth++;
          attrString += ch;
        } else if (ch === '}') {
          if (braceDepth > 0) braceDepth--;
          attrString += ch;
        } else if (braceDepth === 0) {
          // Check for self-closing />
          if (ch === '/' && currentLine[charIdx + 1] === '>') {
            isSelfClosing = true;
            isOpeningTagDone = true;
            charIdx += 2;
            break;
          }
          // Check for opening tag close >
          if (ch === '>') {
            isOpeningTagDone = true;
            charIdx++;
            break;
          }
          attrString += ch;
        } else {
          attrString += ch;
        }
      }

      charIdx++;
    }

    if (!isOpeningTagDone) {
      lineIdx++;
      if (lineIdx < lines.length) {
        attrString += '\n';
        rawJsx += '\n' + lines[lineIdx];
        charIdx = 0;
      }
    }
  }

  if (isSelfClosing || lineIdx >= lines.length) {
    return {
      componentName,
      attrString: attrString.trim(),
      innerChildren: '',
      isSelfClosing: true,
      endLineIndex: lineIdx,
      rawJsx,
    };
  }

  // 2. Scan for closing tag </componentName>
  const closingTag = `</${componentName}>`;
  const childrenLines: string[] = [];
  const remainingInLine = lines[lineIdx].slice(charIdx).trim();

  if (remainingInLine.includes(closingTag)) {
    const endIdx = remainingInLine.indexOf(closingTag);
    const children = remainingInLine.slice(0, endIdx).trim();
    return {
      componentName,
      attrString: attrString.trim(),
      innerChildren: children,
      isSelfClosing: false,
      endLineIndex: lineIdx,
      rawJsx,
    };
  }

  if (remainingInLine) {
    childrenLines.push(remainingInLine);
  }

  lineIdx++;
  while (lineIdx < lines.length) {
    const curLine = lines[lineIdx];
    rawJsx += '\n' + curLine;

    if (curLine.includes(closingTag)) {
      const parts = curLine.split(closingTag);
      if (parts[0].trim()) {
        childrenLines.push(parts[0].trim());
      }
      break;
    } else {
      childrenLines.push(curLine);
    }
    lineIdx++;
  }

  return {
    componentName,
    attrString: attrString.trim(),
    innerChildren: childrenLines.join('\n').trim(),
    isSelfClosing: false,
    endLineIndex: Math.min(lineIdx, lines.length - 1),
    rawJsx,
  };
}

/**
 * Converts raw MDX source into a structured document and metadata.
 * Enforces a strict loop invariant ensuring forward progress on every iteration.
 */
export function convertMdxToStructuredNote(source: string, filePath?: string): NoteConversionResult {
  const meta = parseMdxMeta(source);
  const id = slugToUUID(meta.slug);

  const body = source.replace(/export\s+const\s+meta\s*=\s*\{[\s\S]*?\n\};?/m, '').trim();
  const { blocks, toc, blockCounts, warnings } = parseBodyToBlocks(body, {
    filePath: filePath || meta.slug,
    extendedHeadings: false,
  });

  // Count code examples and calculate plain text (recursing into neuralTabs)
  let codeExamples = 0;
  const plainTextParts: string[] = [];

  function collectStats(blockList: ContentBlock[]) {
    for (const block of blockList) {
      if (block.type === 'code_block') codeExamples++;
      if ('text' in block && typeof block.text === 'string') {
        plainTextParts.push(block.text);
      } else if (block.type === 'callout') {
        plainTextParts.push((block.title ? block.title + ': ' : '') + block.content);
      } else if (block.type === 'key_takeaways') {
        plainTextParts.push(block.items.join(' '));
      } else if (block.type === 'neuralTabs' && Array.isArray(block.items)) {
        for (const item of block.items) {
          if (item.label) plainTextParts.push(item.label);
          if (Array.isArray(item.contentBlocks)) {
            collectStats(item.contentBlocks);
          }
        }
      } else if (block.type === 'neuralInterview' && Array.isArray(block.questions)) {
        for (const q of block.questions) {
          if (q.question) plainTextParts.push(q.question);
          if (q.answer) plainTextParts.push(q.answer);
          if (q.explanation) plainTextParts.push(q.explanation);
          if (q.codeExample?.code) codeExamples++;
          if (Array.isArray(q.followUps)) {
            for (const fu of q.followUps) {
              if (fu.question) plainTextParts.push(fu.question);
              if (fu.answer) plainTextParts.push(fu.answer);
            }
          }
        }
      }
    }
  }

  collectStats(blocks);
  const plainText = plainTextParts.join(' ');

  const document: StructuredDocument = {
    version: 1,
    schemaVersion: '1.0',
    metadata: {
      wordCount: plainText.split(/\s+/).filter(Boolean).length,
      readingTime: meta.readingTime,
      generatedAt: new Date().toISOString(),
    },
    blocks,
  };

  return {
    id,
    slug: meta.slug,
    meta,
    document,
    plainText,
    codeExamples,
    toc,
    blockCounts,
    warnings,
  };
}

/**
 * Parses a raw markdown/MDX note body (without requiring `export const meta`) into structured ContentBlock[].
 * Used for persisting user-created notes and Copy-on-Write overrides in `content_blocks` JSONB.
 */
export function parseMarkdownToStructuredBlocks(markdown: string): ContentBlock[] {
  if (!markdown || !markdown.trim()) return [];
  const body = markdown
    .replace(/^export\s+const\s+meta[\s\S]*?^\};?\s*/m, '')
    .replace(/^import\s.*$/gm, '')
    .trim();
  if (!body) return [];
  return parseBodyToBlocks(body, { extendedHeadings: true }).blocks;
}

/**
 * Reconstructs editable Markdown/JSX from structured ContentBlock[].
 * Enables editing canonical notes even when raw MDX source is unavailable (e.g. production builds).
 */
export function structuredBlocksToMarkdown(blocks: ContentBlock[]): string {
  if (!Array.isArray(blocks) || blocks.length === 0) return '';

  const parts: string[] = [];

  for (const block of blocks) {
    switch (block.type) {
      case 'heading': {
        const prefix = '#'.repeat(Math.min(Math.max(block.level || 2, 1), 4));
        parts.push(`${prefix} ${block.text}`);
        break;
      }
      case 'paragraph': {
        parts.push(block.text);
        break;
      }
      case 'image': {
        const ib = block as ImageBlock;
        const alt = ib.alt ?? '';
        const titlePart = ib.caption ? ` ${JSON.stringify(ib.caption)}` : '';
        parts.push(`![${alt}](${ib.src}${titlePart})`);
        break;
      }
      case 'list': {
        const lines = block.items.map((item, idx) =>
          block.ordered ? `${(block.start ?? 1) + idx}. ${item.text}` : `- ${item.text}`
        );
        parts.push(lines.join('\n'));
        break;
      }
      case 'blockquote': {
        if (block.author) {
          parts.push(`<QuoteBlock author={${JSON.stringify(block.author)}}>\n${block.text}\n</QuoteBlock>`);
        } else {
          parts.push(`> ${block.text}`);
        }
        break;
      }
      case 'code_block': {
        const attrs: string[] = [];
        if (block.language) attrs.push(`language={${JSON.stringify(block.language)}}`);
        if (block.filename) attrs.push(`title={${JSON.stringify(block.filename)}}`);
        if (block.highlightLines?.length) attrs.push(`highlightLines={${JSON.stringify(block.highlightLines)}}`);
        if (block.annotations && Object.keys(block.annotations).length > 0) {
          attrs.push(`annotations={${JSON.stringify(block.annotations)}}`);
        }
        attrs.push(`code={${JSON.stringify(block.code)}}`);
        parts.push(`<CodeBlock ${attrs.join(' ')} />`);
        break;
      }
      case 'callout': {
        const titleAttr = block.title ? ` title={${JSON.stringify(block.title)}}` : '';
        parts.push(`<Callout type=${JSON.stringify(block.variant || 'info')}${titleAttr}>\n${block.content}\n</Callout>`);
        break;
      }
      case 'mermaid': {
        const captionAttr = block.caption ? ` caption={${JSON.stringify(block.caption)}}` : '';
        parts.push(`<FlowDiagram chart={${JSON.stringify(block.diagram)}}${captionAttr} />`);
        break;
      }
      case 'formula': {
        const inlineAttr = block.displayMode === 'inline' ? ' inline' : '';
        parts.push(`<FormulaBlock tex={${JSON.stringify(block.formula)}}${inlineAttr} />`);
        break;
      }
      case 'key_takeaways': {
        parts.push(`<KeyTakeaways items={${JSON.stringify(block.items)}} />`);
        break;
      }
      case 'comparison_table': {
        const captionAttr = block.caption ? ` title={${JSON.stringify(block.caption)}}` : '';
        parts.push(`<ComparisonTable${captionAttr} headers={${JSON.stringify(block.headers)}} rows={${JSON.stringify(block.rows)}} />`);
        break;
      }
      case 'data_table': {
        const attrs = [
          `headers={${JSON.stringify(block.headers)}}`,
          `rows={${JSON.stringify(block.rows)}}`,
        ];
        if (block.caption) attrs.push(`caption={${JSON.stringify(block.caption)}}`);
        parts.push(`<DataTable ${attrs.join(' ')} />`);
        break;
      }
      case 'annotation_block': {
        const note = block.note || block.explanation || '';
        parts.push(`<Annotation note={${JSON.stringify(note)}}>\n${block.term}\n</Annotation>`);
        break;
      }
      case 'before_after': {
        parts.push(`<BeforeAfter before={${JSON.stringify(block.before)}} after={${JSON.stringify(block.after)}} />`);
        break;
      }
      case 'concept_card': {
        parts.push(`<ConceptCard title={${JSON.stringify(block.title)}}>\n${block.content}\n</ConceptCard>`);
        break;
      }
      case 'step_guide': {
        parts.push(`<StepList steps={${JSON.stringify(block.steps)}} />`);
        break;
      }
      case 'noteLink': {
        parts.push(formatNoteLinkTag(block.targetNoteId, block.label));
        break;
      }
      case 'neuralTabs': {
        const nb = block as NeuralTabsBlock;
        const formatted = formatNeuralTabsMarkdown(
          (nb.items || []).map((item) => ({
            id: item.id,
            label: item.label,
            rawBody: structuredBlocksToMarkdown(item.contentBlocks || []),
          }))
        );
        parts.push(formatted);
        break;
      }
      case 'neuralInterview': {
        const ib = block as NeuralInterviewBlock;
        parts.push(formatNeuralInterviewMarkdown(ib.questions || [], ib.id));
        break;
      }
      case 'custom': {
        if (block.componentName === 'ComparisonTable' && block.props) {
          const propPairs = Object.entries(block.props).map(([k, v]) => `${k}={${JSON.stringify(v)}}`);
          parts.push(`<ComparisonTable ${propPairs.join(' ')} />`);
        } else if (block.rawContent) {
          parts.push(block.rawContent);
        }
        break;
      }
      case 'raw_fallback': {
        parts.push(block.content);
        break;
      }
      default:
        break;
    }
  }

  return parts.join('\n\n');
}

function parseBodyToBlocks(
  body: string,
  options: {
    filePath?: string;
    extendedHeadings?: boolean;
    allowNeuralTabs?: boolean;
    nextHeadingId?: (text: string) => string;
  } = {}
): {
  blocks: ContentBlock[];
  toc: { id: string; text: string; level: 2 | 3 }[];
  blockCounts: Record<string, number>;
  warnings: string[];
} {
  const warnings: string[] = [];
  const blocks: ContentBlock[] = [];
  const toc: { id: string; text: string; level: 2 | 3 }[] = [];
  const blockCounts: Record<string, number> = {};
  const nextHeadingId = options.nextHeadingId || createHeadingIdGenerator();

  function addBlock(block: ContentBlock) {
    blocks.push(block);
    blockCounts[block.type] = (blockCounts[block.type] || 0) + 1;
  }

  const lines = body.split('\n');
  let i = 0;

  while (i < lines.length) {
    const loopStartI = i;
    const line = lines[i];
    const trimmed = line.trim();

    // 0. Skip empty lines
    if (!trimmed) {
      i++;
      continue;
    }

    // 1. Headings
    const headingRegex = options.extendedHeadings ? /^(#{1,4})\s+(.+)$/ : /^(#{2,3})\s+(.+)$/;
    const headingMatch = trimmed.match(headingRegex);
    if (headingMatch) {
      const level = headingMatch[1].length as HeadingLevel;
      const text = headingMatch[2].trim().replace(/`([^`]+)`/g, '$1');
      const headingId = nextHeadingId(text);
      if (level === 2 || level === 3) {
        toc.push({ id: headingId, text, level });
      }
      addBlock({
        type: 'heading',
        level,
        id: headingId,
        text,
      });
      i++;
      continue;
    }

    // 2. Fenced Code Blocks (including ```mermaid)
    if (trimmed.startsWith('```')) {
      const langMatch = trimmed.match(/^```([\w-]+)?/);
      const language = langMatch?.[1] || 'text';
      i++;
      const codeLines: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && lines[i].trim().startsWith('```')) {
        i++; // consume closing ```
      }

      const codeContent = codeLines.join('\n');
      if (language === 'mermaid') {
        addBlock({
          type: 'mermaid',
          diagram: codeContent,
        });
      } else {
        addBlock({
          type: 'code_block',
          language,
          code: codeContent,
        });
      }
      continue;
    }

    // 2.5 Neural Tabs Component (<NeuralTabs>...</NeuralTabs>)
    if (/^<NeuralTabs(?=[\s>/]|$)/.test(trimmed)) {
      const scannedTabs = scanNeuralTabsFromLines(lines, i);
      if (scannedTabs) {
        if (options.allowNeuralTabs === false) {
          warnings.push(`Nested <NeuralTabs> is not supported at ${options.filePath || 'note'}`);
          addBlock({
            type: 'raw_fallback',
            contentType: 'jsx',
            content: scannedTabs.raw,
            reason: 'Nested NeuralTabs blocks are not supported',
          });
        } else {
          const tabItems: NeuralTabItem[] = scannedTabs.items.map((item) => {
            const parsedInner = parseBodyToBlocks(item.rawBody, {
              ...options,
              allowNeuralTabs: false,
              nextHeadingId,
            });
            toc.push(...parsedInner.toc);
            warnings.push(...parsedInner.warnings);
            return {
              id: item.id,
              label: item.label,
              contentBlocks: parsedInner.blocks,
            };
          });
          addBlock(buildNeuralTabsBlock(tabItems));
        }
        i = scannedTabs.endLineIndex + 1;
        continue;
      }
    }

    // 3. Custom JSX Components (must begin with uppercase letter <[A-Z]...)
    if (trimmed.startsWith('<') && /^<[A-Z]/.test(trimmed)) {
      const scanResult = scanJsxElement(lines, i);
      if (scanResult) {
        const { componentName, attrString, innerChildren, rawJsx, endLineIndex } = scanResult;
        const props = parsePropsString(attrString);
        const converted = convertJsxComponent(
          componentName,
          props,
          innerChildren,
          rawJsx,
          options.extendedHeadings
        );

        if (converted) {
          addBlock(converted);
        } else {
          warnings.push(`Unrecognized JSX component <${componentName}> at ${options.filePath || 'note'}`);
          addBlock({
            type: 'raw_fallback',
            contentType: 'jsx',
            content: rawJsx,
            reason: `Component <${componentName}> preserved in recoverable format`,
          });
        }

        i = endLineIndex + 1;
        continue;
      }
    }

    // 4. Blockquotes: >
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      addBlock({
        type: 'blockquote',
        text: quoteLines.join(' '),
      });
      continue;
    }

    // 4.5 Horizontal rule in extended user markdown
    if (options.extendedHeadings && /^(\*\*\*|---|___)$/.test(trimmed)) {
      addBlock({
        type: 'custom',
        componentName: 'Hr',
        props: {},
        rawContent: trimmed,
      });
      i++;
      continue;
    }

    // 5. Lists (unordered - or *, ordered 1.)
    if (/^[-*]\s+/.test(trimmed) || /^\d+\.\s+/.test(trimmed)) {
      const isOrdered = /^\d+\.\s+/.test(trimmed);
      const items: { text: string }[] = [];

      while (i < lines.length) {
        const rawLine = lines[i];
        const currentTrim = rawLine.trim();
        const itemMatch = isOrdered
          ? currentTrim.match(/^\d+\.\s+(.+)$/)
          : currentTrim.match(/^[-*]\s+(.+)$/);

        if (itemMatch) {
          items.push({ text: itemMatch[1] });
          i++;
        } else if (currentTrim === '' || rawLine.startsWith('  ') || rawLine.startsWith('\t')) {
          if (items.length > 0 && currentTrim) {
            items[items.length - 1].text += ' ' + currentTrim;
          }
          i++;
        } else {
          break;
        }
      }

      addBlock({
        type: 'list',
        ordered: isOrdered,
        items,
      });
      continue;
    }

    // 6. Markdown Tables (| ... |)
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableLines: string[] = [];
      let j = i;
      while (j < lines.length && lines[j].trim().startsWith('|') && lines[j].trim().endsWith('|')) {
        tableLines.push(lines[j].trim());
        j++;
      }

      const splitRowCells = (rowLine: string): string[] => {
        const working = rowLine.slice(1, rowLine.endsWith('\\|') ? rowLine.length : -1);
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
      };

      const isSeparatorRow = (line: string): boolean => {
        const cells = splitRowCells(line);
        return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell.trim()));
      };

      if (tableLines.length >= 2 && isSeparatorRow(tableLines[1])) {
        i = j;
        const headers = splitRowCells(tableLines[0]);
        const colCount = headers.length;
        const rows = tableLines.slice(2).map((rowLine) => {
          const parsed = splitRowCells(rowLine);
          while (parsed.length < colCount) parsed.push('');
          return parsed.slice(0, colCount);
        });

        addBlock({
          type: 'comparison_table',
          headers,
          rows,
        });
        continue;
      }
    }

    // 6.5 Standalone Markdown Image: ![alt](url) or ![alt](url "title")
    const standaloneImg = parseStandaloneMarkdownImage(trimmed);
    if (standaloneImg) {
      addBlock({
        type: 'image',
        src: standaloneImg.url,
        alt: standaloneImg.alt,
        ...(standaloneImg.title ? { caption: standaloneImg.title } : {}),
      });
      i++;
      continue;
    }

    // 7. Regular Paragraph (handles plain text and lowercase HTML tags like <code>, <span>, <a>)
    const paragraphLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('```') &&
      !/^<[A-Z]/.test(lines[i].trim()) && // Only stop for custom uppercase JSX components
      !lines[i].trim().startsWith('>') &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !(lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) &&
      !parseStandaloneMarkdownImage(lines[i].trim())
    ) {
      paragraphLines.push(lines[i].trim());
      i++;
    }

    if (paragraphLines.length > 0) {
      addBlock({
        type: 'paragraph',
        text: paragraphLines.join(' '),
      });
      continue;
    }

    // STRICT LOOP INVARIANT:
    // If no block consumed any lines, force forward progress to prevent any infinite loops.
    if (i === loopStartI) {
      if (trimmed) {
        addBlock({
          type: 'paragraph',
          text: trimmed,
        });
      }
      i++;
    }
  }

  return { blocks, toc, blockCounts, warnings };
}

/**
 * Maps JSX components to strongly-typed content blocks.
 * Preserves all properties, variations, and semantic designations.
 */
function convertJsxComponent(
  compName: string,
  props: Record<string, unknown>,
  innerChildren: string,
  rawJsx: string,
  extendedUserMarkdown = false
): ContentBlock | null {
  switch (compName) {
    case 'NoteLink': {
      const targetNoteId = props.targetNoteId ? String(props.targetNoteId).trim() : '';
      if (!targetNoteId) return null;
      const rawLabel =
        props.label !== undefined && props.label !== null
          ? String(props.label).trim()
          : '';
      const noteLinkBlock: NoteLinkBlock = {
        type: 'noteLink',
        targetNoteId,
        ...(rawLabel ? { label: rawLabel } : {}),
      };
      return noteLinkBlock;
    }
    case 'Callout': {
      const rawType = String(props.type || 'info').toLowerCase();
      const variant: CalloutVariant =
        rawType === 'tip'
          ? 'tip'
          : rawType === 'warning'
          ? 'warning'
          : rawType === 'danger'
          ? 'danger'
          : rawType === 'caution'
          ? 'caution'
          : rawType === 'important'
          ? 'important'
          : rawType === 'remember'
          ? 'remember'
          : rawType === 'insight'
          ? 'insight'
          : rawType === 'success'
          ? 'success'
          : rawType === 'note'
          ? 'note'
          : 'info';

      const title = props.title ? String(props.title) : undefined;
      const content = innerChildren || String(props.content || '');

      const calloutBlock: CalloutBlock = {
        type: 'callout',
        variant,
        title,
        content,
      };
      return calloutBlock;
    }

    case 'CodeBlock': {
      const codeBlock: CodeBlock = {
        type: 'code_block',
        code: String(props.code || innerChildren || ''),
        language: props.language ? String(props.language) : undefined,
        filename: props.title ? String(props.title) : undefined,
        highlightLines: Array.isArray(props.highlightLines)
          ? (props.highlightLines as number[])
          : undefined,
        annotations:
          props.annotations && typeof props.annotations === 'object' && !Array.isArray(props.annotations)
            ? (props.annotations as Record<number, string>)
            : undefined,
      };
      return codeBlock;
    }

    case 'FlowDiagram': {
      const mermaidBlock: MermaidBlock = {
        type: 'mermaid',
        diagram: String(props.chart || innerChildren || ''),
        caption: props.caption ? String(props.caption) : undefined,
      };
      return mermaidBlock;
    }

    case 'ComparisonTable': {
      if (!Array.isArray(props.headers) && Array.isArray(props.columns)) {
        return {
          type: 'comparison_table',
          headers: props.columns as string[],
          rows: Array.isArray(props.rows) ? (props.rows as string[][]) : [],
          caption: (props.title || props.caption) ? String(props.title || props.caption) : undefined,
        };
      }
      const tableBlock: ComparisonTableBlock = {
        type: 'comparison_table',
        headers: Array.isArray(props.headers) ? (props.headers as string[]) : [],
        rows: Array.isArray(props.rows) ? (props.rows as string[][]) : [],
        caption: (props.title || props.caption) ? String(props.title || props.caption) : undefined,
      };
      return tableBlock;
    }

    case 'DataTable': {
      // Supports both headers/rows and columns/data conventions
      const headers = Array.isArray(props.headers)
        ? (props.headers as string[])
        : Array.isArray(props.columns)
        ? (props.columns as { label: string }[]).map((c) => c.label || '')
        : [];

      const rows = Array.isArray(props.rows)
        ? (props.rows as (string | number | boolean | null)[][])
        : Array.isArray(props.data)
        ? (props.data as Record<string, unknown>[]).map((d) => Object.values(d) as (string | number | boolean | null)[])
        : [];

      const dataBlock: DataTableBlock = {
        type: 'data_table',
        headers,
        rows,
        align: Array.isArray(props.align) ? (props.align as ('left' | 'center' | 'right')[]) : undefined,
        highlightRows: Array.isArray(props.highlightRows) ? (props.highlightRows as number[]) : undefined,
        caption: props.caption ? String(props.caption) : undefined,
      };
      return dataBlock;
    }

    case 'KeyTakeaways': {
      let items = Array.isArray(props.items) ? (props.items as string[]) : [];
      if (extendedUserMarkdown && items.length === 0 && innerChildren) {
        items = innerChildren
          .split('\n')
          .map((line) => line.trim().replace(/^[-*]\s+/, ''))
          .filter(Boolean);
      }
      const takeawaysBlock: KeyTakeawaysBlock = {
        type: 'key_takeaways',
        items,
      };
      return takeawaysBlock;
    }

    case 'FormulaBlock': {
      const formulaBlock: FormulaBlock = {
        type: 'formula',
        formula: extendedUserMarkdown
          ? String(props.tex || props.formula || '')
          : String(props.tex || ''),
        displayMode: props.inline ? 'inline' : 'block',
      };
      return formulaBlock;
    }

    case 'Annotation': {
      // Supports note, explanation, and term variations
      const note = String(props.note || props.explanation || '');
      const term = innerChildren || String(props.term || '');
      const annotationBlock: AnnotationBlock = {
        type: 'annotation_block',
        term,
        note,
        explanation: note,
      };
      return annotationBlock;
    }

    case 'BeforeAfter': {
      const beforeAfterBlock: BeforeAfterBlock = {
        type: 'before_after',
        before:
          typeof props.before === 'string'
            ? { text: props.before, label: props.beforeLabel ? String(props.beforeLabel) : undefined, language: props.language ? String(props.language) : undefined }
            : typeof props.before === 'object' && props.before
            ? (props.before as BeforeAfterBlock['before'])
            : { text: '' },
        after:
          typeof props.after === 'string'
            ? { text: props.after, label: props.afterLabel ? String(props.afterLabel) : undefined, language: props.language ? String(props.language) : undefined }
            : typeof props.after === 'object' && props.after
            ? (props.after as BeforeAfterBlock['after'])
            : { text: '' },
      };
      return beforeAfterBlock;
    }

    case 'ConceptCard': {
      const conceptBlock: ConceptCardBlock = {
        type: 'concept_card',
        title: String(props.title || ''),
        subtitle: props.subtitle ? String(props.subtitle) : undefined,
        content: innerChildren || String(props.content || ''),
        badge: props.badge ? String(props.badge) : undefined,
      };
      return conceptBlock;
    }

    case 'QuoteBlock': {
      const quoteBlock: BlockquoteBlock = {
        type: 'blockquote',
        text: innerChildren || String(props.text || ''),
        author: props.author ? String(props.author) : undefined,
      };
      return quoteBlock;
    }

    case 'StepList': {
      const stepGuideBlock: StepGuideBlock = {
        type: 'step_guide',
        steps: Array.isArray(props.steps) ? (props.steps as StepGuideBlock['steps']) : [],
      };
      return stepGuideBlock;
    }

    case 'NeuralInterview': {
      const questions = normalizeInterviewQuestions(props.questions);
      const id =
        typeof props.id === 'string' && props.id.trim().length > 0
          ? props.id.trim()
          : undefined;
      const interviewBlock: NeuralInterviewBlock = {
        type: 'neuralInterview',
        ...(id ? { id } : {}),
        questions,
      };
      return interviewBlock;
    }

    case 'ImageBlock': {
      if (!props.source) {
        const imageBlock: ImageBlock = {
          type: 'image',
          src: String(props.src || ''),
          alt: props.alt !== undefined ? String(props.alt) : undefined,
          caption: props.caption ? String(props.caption) : undefined,
        };
        return imageBlock;
      }
      const customBlock: CustomBlock = {
        type: 'custom',
        componentName: compName,
        props,
        rawContent: innerChildren || rawJsx,
      };
      return customBlock;
    }

    default: {
      // Preserve extensible custom block in full without discarding
      const customBlock: CustomBlock = {
        type: 'custom',
        componentName: compName,
        props,
        rawContent: innerChildren || rawJsx,
      };
      return customBlock;
    }
  }
}
