import { parsePropsString } from './propParser.ts';
import { createHeadingIdGenerator, resolveContentHeadingId, slugify } from './text.ts';
import type { Note } from '../types/content.ts';
import type { ContentBlock, NeuralTabItem, NeuralTabsBlock } from '../types/structuredContent.ts';

export interface ParsedTabItem {
  id: string;
  label: string;
  rawBody: string;
  hasContent: boolean;
}

export interface ParsedNeuralTabsOccurrence {
  items: ParsedTabItem[];
  innerContent: string;
  raw: string;
  startIndex: number;
  endIndex: number;
  closed: boolean;
}

/**
 * Normalizes a tab ID so every tab in a NeuralTabs block has a unique, stable identifier.
 */
export function resolveUniqueTabId(
  preferredId: string | undefined,
  label: string,
  index: number,
  usedIds: Set<string>
): string {
  const rawBase =
    typeof preferredId === 'string' && preferredId.trim()
      ? preferredId.trim()
      : slugify(label) || `tab-${index + 1}`;
  let candidate = rawBase;
  let suffix = 2;
  while (usedIds.has(candidate)) {
    candidate = `${rawBase}-${suffix}`;
    suffix++;
  }
  usedIds.add(candidate);
  return candidate;
}

function formatJsxAttr(name: string, value: string): string {
  if (value.includes('"')) {
    return `${name}={${JSON.stringify(value)}}`;
  }
  return `${name}="${value}"`;
}

/**
 * Formats a `<NeuralTabs>` JSX/Markdown block from a list of tab items.
 */
export function formatNeuralTabsMarkdown(
  items: Array<{ id?: string; label: string; rawBody?: string }>
): string {
  const usedIds = new Set<string>();
  const tabBlocks = items.map((item, idx) => {
    const label = item.label.trim() || `Tab ${idx + 1}`;
    const id = resolveUniqueTabId(item.id, label, idx, usedIds);
    const body = (item.rawBody ?? '').replace(/^\r?\n+/, '').replace(/\r?\n+$/, '');
    const attrs = `${formatJsxAttr('id', id)} ${formatJsxAttr('label', label)}`;
    return body
      ? `<TabItem ${attrs}>\n\n${body}\n\n</TabItem>`
      : `<TabItem ${attrs}>\n\n</TabItem>`;
  });

  return `<NeuralTabs>\n\n${tabBlocks.join('\n\n')}\n\n</NeuralTabs>`;
}

function isTagBoundaryChar(ch: string | undefined): boolean {
  return (
    ch === undefined ||
    ch === ' ' ||
    ch === '\t' ||
    ch === '\n' ||
    ch === '\r' ||
    ch === '>' ||
    ch === '/'
  );
}

function scanTagHeaderAt(
  text: string,
  startIndex: number,
  tagName: string
): { propsString: string; isSelfClosing: boolean; headerEndIndex: number } | null {
  const prefix = `<${tagName}`;
  if (!text.startsWith(prefix, startIndex)) return null;
  if (!isTagBoundaryChar(text[startIndex + prefix.length])) return null;

  let i = startIndex + prefix.length;
  let inQuote: string | null = null;
  let braceDepth = 0;

  while (i < text.length) {
    const ch = text[i];
    if (inQuote) {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === inQuote) {
        inQuote = null;
      }
    } else {
      if (ch === '"' || ch === "'" || ch === '`') {
        inQuote = ch;
      } else if (ch === '{') {
        braceDepth++;
      } else if (ch === '}') {
        if (braceDepth > 0) braceDepth--;
      } else if (braceDepth === 0) {
        if (ch === '/' && text[i + 1] === '>') {
          return {
            propsString: text.slice(startIndex + prefix.length, i),
            isSelfClosing: true,
            headerEndIndex: i + 2,
          };
        }
        if (ch === '>') {
          return {
            propsString: text.slice(startIndex + prefix.length, i),
            isSelfClosing: false,
            headerEndIndex: i + 1,
          };
        }
      }
    }
    i++;
  }

  return null;
}

function scanAnyUpperTagHeaderAt(text: string, startIndex: number): number | null {
  const match = text.slice(startIndex, startIndex + 64).match(/^<([A-Z][a-zA-Z0-9_]*)(?=[\s>/])/);
  if (!match) return null;
  const scanned = scanTagHeaderAt(text, startIndex, match[1]);
  return scanned ? scanned.headerEndIndex : null;
}

function readFenceLineAt(
  text: string,
  lineStart: number
): { char: '`' | '~'; count: number; lineEnd: number; restAfterFence: string } | null {
  let i = lineStart;
  while (i < text.length && (text[i] === ' ' || text[i] === '\t')) {
    i++;
  }
  const ch = text[i];
  if (ch !== '`' && ch !== '~') return null;

  let count = 0;
  while (i + count < text.length && text[i + count] === ch) {
    count++;
  }
  if (count < 3) return null;

  const nlIdx = text.indexOf('\n', i + count);
  const lineEnd = nlIdx === -1 ? text.length : nlIdx + 1;
  const restAfterFence = text.slice(i + count, nlIdx === -1 ? text.length : nlIdx);
  return { char: ch, count, lineEnd, restAfterFence };
}

function advanceInlineBackticks(text: string, startIndex: number): number | null {
  if (text[startIndex] !== '`') return null;
  let tickCount = 0;
  while (startIndex + tickCount < text.length && text[startIndex + tickCount] === '`') {
    tickCount++;
  }
  const closing = '`'.repeat(tickCount);
  const closeIdx = text.indexOf(closing, startIndex + tickCount);
  if (closeIdx === -1) return startIndex + tickCount;
  // Do not span across blank lines for inline code
  const between = text.slice(startIndex + tickCount, closeIdx);
  if (between.includes('\n\n')) return startIndex + tickCount;
  return closeIdx + tickCount;
}

/**
 * Parses `<TabItem ...>...</TabItem>` blocks inside a `<NeuralTabs>` body.
 * Skips fenced code blocks, inline code spans, and JSX tag attribute literals.
 */
export function parseTabItemsFromInnerMarkdown(innerMarkdown: string): ParsedTabItem[] {
  if (!innerMarkdown) return [];

  const items: ParsedTabItem[] = [];
  const usedIds = new Set<string>();
  const len = innerMarkdown.length;
  let i = 0;
  let activeFence: { char: '`' | '~'; count: number } | null = null;

  while (i < len) {
    const atLineStart = i === 0 || innerMarkdown[i - 1] === '\n';
    if (atLineStart) {
      const fence = readFenceLineAt(innerMarkdown, i);
      if (fence) {
        if (!activeFence) {
          activeFence = { char: fence.char, count: fence.count };
          i = fence.lineEnd;
          continue;
        }
        if (
          fence.char === activeFence.char &&
          fence.count >= activeFence.count &&
          fence.restAfterFence.trim() === ''
        ) {
          activeFence = null;
          i = fence.lineEnd;
          continue;
        }
      }
    }

    if (activeFence) {
      const nextNl = innerMarkdown.indexOf('\n', i);
      i = nextNl === -1 ? len : nextNl + 1;
      continue;
    }

    if (innerMarkdown[i] === '`') {
      const next = advanceInlineBackticks(innerMarkdown, i);
      if (next !== null) {
        i = next;
        continue;
      }
    }

    if (innerMarkdown[i] === '<') {
      const tabHeader = scanTagHeaderAt(innerMarkdown, i, 'TabItem');
      if (tabHeader) {
        const props = parsePropsString(tabHeader.propsString);
        const rawLabel =
          props.label !== undefined && props.label !== null ? String(props.label).trim() : '';
        const label = rawLabel || `Tab ${items.length + 1}`;
        const rawId = props.id !== undefined && props.id !== null ? String(props.id).trim() : undefined;
        const id = resolveUniqueTabId(rawId, label, items.length, usedIds);

        if (tabHeader.isSelfClosing) {
          items.push({ id, label, rawBody: '', hasContent: false });
          i = tabHeader.headerEndIndex;
          continue;
        }

        // Find matching </TabItem> outside fences, inline code, and JSX tag attribute literals
        const bodyStart = tabHeader.headerEndIndex;
        let j = bodyStart;
        let bodyFence: { char: '`' | '~'; count: number } | null = null;
        let bodyEnd = len;
        let nextCursor = len;

        while (j < len) {
          const jAtLineStart = j === 0 || innerMarkdown[j - 1] === '\n';
          if (jAtLineStart) {
            const fence = readFenceLineAt(innerMarkdown, j);
            if (fence) {
              if (!bodyFence) {
                bodyFence = { char: fence.char, count: fence.count };
                j = fence.lineEnd;
                continue;
              }
              if (
                fence.char === bodyFence.char &&
                fence.count >= bodyFence.count &&
                fence.restAfterFence.trim() === ''
              ) {
                bodyFence = null;
                j = fence.lineEnd;
                continue;
              }
            }
          }

          if (bodyFence) {
            const nextNl = innerMarkdown.indexOf('\n', j);
            j = nextNl === -1 ? len : nextNl + 1;
            continue;
          }

          if (innerMarkdown[j] === '`') {
            const next = advanceInlineBackticks(innerMarkdown, j);
            if (next !== null) {
              j = next;
              continue;
            }
          }

          if (innerMarkdown[j] === '<') {
            if (innerMarkdown.startsWith('</TabItem>', j)) {
              bodyEnd = j;
              nextCursor = j + '</TabItem>'.length;
              break;
            }
            const nestedTabs = scanTagHeaderAt(innerMarkdown, j, 'NeuralTabs');
            if (nestedTabs) {
              const scannedNested = scanNeuralTabsAt(innerMarkdown, j);
              if (scannedNested) {
                j = scannedNested.endIndex;
                continue;
              }
            }
            // If an unclosed <TabItem> is followed by another <TabItem>, recover cleanly
            const nextTab = scanTagHeaderAt(innerMarkdown, j, 'TabItem');
            if (nextTab) {
              bodyEnd = j;
              nextCursor = j;
              break;
            }
            const upperEnd = scanAnyUpperTagHeaderAt(innerMarkdown, j);
            if (upperEnd !== null) {
              j = upperEnd;
              continue;
            }
          }

          j++;
        }

        const rawBody = innerMarkdown
          .slice(bodyStart, bodyEnd)
          .replace(/^\r?\n+/, '')
          .replace(/\r?\n+$/, '');
        items.push({
          id,
          label,
          rawBody,
          hasContent: rawBody.trim().length > 0,
        });
        i = nextCursor;
        continue;
      }

      const upperEnd = scanAnyUpperTagHeaderAt(innerMarkdown, i);
      if (upperEnd !== null) {
        i = upperEnd;
        continue;
      }
    }

    i++;
  }

  return items;
}

/**
 * Scans a `<NeuralTabs>...</NeuralTabs>` block starting at `startIndex`.
 */
export function scanNeuralTabsAt(
  text: string,
  startIndex: number
): ParsedNeuralTabsOccurrence | null {
  const header = scanTagHeaderAt(text, startIndex, 'NeuralTabs');
  if (!header) return null;

  if (header.isSelfClosing) {
    return {
      items: [],
      innerContent: '',
      raw: text.slice(startIndex, header.headerEndIndex),
      startIndex,
      endIndex: header.headerEndIndex,
      closed: true,
    };
  }

  const len = text.length;
  let i = header.headerEndIndex;
  let depth = 1;
  let activeFence: { char: '`' | '~'; count: number } | null = null;
  let innerEnd = len;
  let endIndex = len;
  let closed = false;

  while (i < len) {
    const atLineStart = i === 0 || text[i - 1] === '\n';
    if (atLineStart) {
      const fence = readFenceLineAt(text, i);
      if (fence) {
        if (!activeFence) {
          activeFence = { char: fence.char, count: fence.count };
          i = fence.lineEnd;
          continue;
        }
        if (
          fence.char === activeFence.char &&
          fence.count >= activeFence.count &&
          fence.restAfterFence.trim() === ''
        ) {
          activeFence = null;
          i = fence.lineEnd;
          continue;
        }
      }
    }

    if (activeFence) {
      const nextNl = text.indexOf('\n', i);
      i = nextNl === -1 ? len : nextNl + 1;
      continue;
    }

    if (text[i] === '`') {
      const next = advanceInlineBackticks(text, i);
      if (next !== null) {
        i = next;
        continue;
      }
    }

    if (text[i] === '<') {
      if (text.startsWith('</NeuralTabs>', i)) {
        depth--;
        if (depth === 0) {
          innerEnd = i;
          endIndex = i + '</NeuralTabs>'.length;
          closed = true;
          break;
        }
        i += '</NeuralTabs>'.length;
        continue;
      }

      const nestedHeader = scanTagHeaderAt(text, i, 'NeuralTabs');
      if (nestedHeader) {
        if (!nestedHeader.isSelfClosing) {
          depth++;
        }
        i = nestedHeader.headerEndIndex;
        continue;
      }

      const upperEnd = scanAnyUpperTagHeaderAt(text, i);
      if (upperEnd !== null) {
        i = upperEnd;
        continue;
      }
    }

    i++;
  }

  const innerContent = text.slice(header.headerEndIndex, innerEnd);
  return {
    items: parseTabItemsFromInnerMarkdown(innerContent),
    innerContent,
    raw: text.slice(startIndex, endIndex),
    startIndex,
    endIndex,
    closed,
  };
}

/**
 * Line-oriented adapter for block parsers (`mdxConverter.ts` and `dynamicMarkdown.tsx`).
 */
export function scanNeuralTabsFromLines(
  lines: string[],
  startLineIndex: number
): (ParsedNeuralTabsOccurrence & { endLineIndex: number }) | null {
  const firstLine = lines[startLineIndex];
  if (firstLine === undefined) return null;

  const leadingOffset = firstLine.indexOf('<NeuralTabs');
  if (leadingOffset === -1) return null;

  const sliceText = lines.slice(startLineIndex).join('\n');
  const scanned = scanNeuralTabsAt(sliceText, leadingOffset);
  if (!scanned) return null;

  // Count newlines consumed up to endIndex (excluding trailing newline if any)
  let newlineCount = 0;
  for (let idx = 0; idx < scanned.endIndex; idx++) {
    if (sliceText[idx] === '\n') newlineCount++;
  }

  return {
    ...scanned,
    endLineIndex: Math.min(startLineIndex + newlineCount, lines.length - 1),
  };
}

/**
 * Extracts all `<NeuralTabs>` occurrences from Markdown outside fenced code blocks.
 */
export function extractNeuralTabsFromMarkdown(markdown: string): ParsedNeuralTabsOccurrence[] {
  if (!markdown) return [];

  const occurrences: ParsedNeuralTabsOccurrence[] = [];
  const len = markdown.length;
  let i = 0;
  let activeFence: { char: '`' | '~'; count: number } | null = null;

  while (i < len) {
    const atLineStart = i === 0 || markdown[i - 1] === '\n';
    if (atLineStart) {
      const fence = readFenceLineAt(markdown, i);
      if (fence) {
        if (!activeFence) {
          activeFence = { char: fence.char, count: fence.count };
          i = fence.lineEnd;
          continue;
        }
        if (
          fence.char === activeFence.char &&
          fence.count >= activeFence.count &&
          fence.restAfterFence.trim() === ''
        ) {
          activeFence = null;
          i = fence.lineEnd;
          continue;
        }
      }
    }

    if (activeFence) {
      const nextNl = markdown.indexOf('\n', i);
      i = nextNl === -1 ? len : nextNl + 1;
      continue;
    }

    if (markdown[i] === '`') {
      const next = advanceInlineBackticks(markdown, i);
      if (next !== null) {
        i = next;
        continue;
      }
    }

    if (markdown[i] === '<') {
      const scanned = scanNeuralTabsAt(markdown, i);
      if (scanned) {
        occurrences.push(scanned);
        i = scanned.endIndex;
        continue;
      }
      const upperEnd = scanAnyUpperTagHeaderAt(markdown, i);
      if (upperEnd !== null) {
        i = upperEnd;
        continue;
      }
    }

    i++;
  }

  return occurrences;
}

/**
 * Replaces a specific `<NeuralTabs>` occurrence by index while preserving tab content.
 */
export function replaceNeuralTabsInMarkdown(
  markdown: string,
  occurrenceIndex: number,
  items: Array<{ id?: string; label: string; rawBody?: string }>
): string {
  const occurrences = extractNeuralTabsFromMarkdown(markdown);
  const target = occurrences[occurrenceIndex];
  if (!target) return markdown;

  const replacement = formatNeuralTabsMarkdown(items);
  return markdown.slice(0, target.startIndex) + replacement + markdown.slice(target.endIndex);
}

/**
 * Removes a specific `<NeuralTabs>` occurrence by index cleanly.
 */
export function removeNeuralTabsInMarkdown(markdown: string, occurrenceIndex: number): string {
  const occurrences = extractNeuralTabsFromMarkdown(markdown);
  const target = occurrences[occurrenceIndex];
  if (!target) return markdown;

  const before = markdown.slice(0, target.startIndex).replace(/[ \t]+$/, '');
  const after = markdown.slice(target.endIndex).replace(/^[ \t]*\r?\n/, '');
  const combined = before && after ? `${before.replace(/\n{2,}$/, '\n\n')}${after}` : `${before}${after}`;
  return combined.replace(/\n{3,}/g, '\n\n').trimEnd();
}

/**
 * Checks whether a ContentBlock[] tree contains a heading with `headingId`.
 */
export function blocksContainHeadingId(blocks: ContentBlock[], headingId: string): boolean {
  for (const block of blocks) {
    if (block.type === 'heading') {
      const id = resolveContentHeadingId(block.id || slugify(block.text));
      if (id === headingId) return true;
    }
  }
  return false;
}

/**
 * Finds the tab ID inside `items` whose content contains the heading `headingId`.
 */
export function findTabIdForHeading(
  items: Array<{ id: string; contentBlocks?: ContentBlock[]; headingIds?: string[] }>,
  headingId: string
): string | null {
  if (!headingId) return null;
  for (const item of items) {
    if (Array.isArray(item.headingIds) && item.headingIds.includes(headingId)) {
      return item.id;
    }
    if (Array.isArray(item.contentBlocks) && blocksContainHeadingId(item.contentBlocks, headingId)) {
      return item.id;
    }
  }
  return null;
}

function collectSearchableTextFromBlocks(blocks: ContentBlock[]): string {
  const parts: string[] = [];
  for (const block of blocks) {
    switch (block.type) {
      case 'heading':
      case 'paragraph':
      case 'blockquote':
        parts.push(block.text);
        break;
      case 'code_block':
        parts.push(block.code);
        if (block.filename) parts.push(block.filename);
        break;
      case 'callout':
        if (block.title) parts.push(block.title);
        parts.push(block.content);
        break;
      case 'list':
        parts.push(block.items.map((it) => it.text).join(' '));
        break;
      case 'key_takeaways':
        parts.push(block.items.join(' '));
        break;
      case 'comparison_table':
      case 'data_table':
        parts.push(block.headers.join(' '));
        parts.push(block.rows.flat().map(String).join(' '));
        break;
      case 'formula':
        parts.push(block.formula);
        break;
      case 'mermaid':
        parts.push(block.diagram);
        break;
      case 'annotation_block':
        parts.push(block.term, block.note || block.explanation || '');
        break;
      case 'concept_card':
        parts.push(block.title, block.content);
        break;
      case 'step_guide':
        parts.push(block.steps.map((s) => `${s.title} ${s.description}`).join(' '));
        break;
      case 'before_after':
        parts.push(block.before.code || block.before.text || '', block.after.code || block.after.text || '');
        break;
      case 'noteLink':
        if (block.label) parts.push(block.label);
        break;
      default:
        break;
    }
  }
  return parts.join(' ').toLowerCase();
}

/**
 * Finds the first tab matching a search query inside any NeuralTabs block of a note,
 * enabling search navigation to reveal the relevant tab (and heading if matched).
 */
export function findTabMatchForQuery(
  note: Note,
  query: string
): { tabId: string; headingId?: string } | null {
  const terms = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  if (terms.length === 0) return null;

  if (note.contentBlocks && note.contentBlocks.length > 0) {
    for (const block of note.contentBlocks) {
      if (block.type !== 'neuralTabs') continue;
      for (const item of block.items) {
        // Prefer heading match so we can also scroll right to the heading
        for (const child of item.contentBlocks) {
          if (child.type === 'heading') {
            const lowerHeading = child.text.toLowerCase();
            if (terms.every((t) => lowerHeading.includes(t))) {
              return { tabId: item.id, headingId: resolveContentHeadingId(child.id || slugify(child.text)) };
            }
          }
        }
        const tabText = `${item.label.toLowerCase()} ${collectSearchableTextFromBlocks(item.contentBlocks)}`;
        if (terms.every((t) => tabText.includes(t))) {
          return { tabId: item.id };
        }
      }
    }
    return null;
  }

  if (note.content) {
    const nextHeadingId = createHeadingIdGenerator();
    const groups = extractNeuralTabsFromMarkdown(note.content);
    for (const group of groups) {
      for (const item of group.items) {
        const lines = item.rawBody.split(/\r?\n/);
        let inFence = false;
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('```')) {
            inFence = !inFence;
            continue;
          }
          if (!inFence) {
            const hMatch = trimmed.match(/^(#{2,3})\s+(.+)$/);
            if (hMatch) {
              const text = hMatch[2].trim().replace(/`([^`]+)`/g, '$1');
              const hid = nextHeadingId(text);
              if (terms.every((t) => text.toLowerCase().includes(t))) {
                return { tabId: item.id, headingId: hid };
              }
            }
          }
        }
        const tabText = `${item.label.toLowerCase()} ${item.rawBody.toLowerCase()}`;
        if (terms.every((t) => tabText.includes(t))) {
          return { tabId: item.id };
        }
      }
    }
  }

  return null;
}

/**
 * Helper to create a clean NeuralTabsBlock from parsed items.
 */
export function buildNeuralTabsBlock(items: NeuralTabItem[]): NeuralTabsBlock {
  return {
    type: 'neuralTabs',
    items,
  };
}
