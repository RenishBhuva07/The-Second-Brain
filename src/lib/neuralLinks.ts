import { parsePropsString } from './propParser.ts';
import type { Note } from '../types/content.ts';
import type { ContentBlock } from '../types/structuredContent.ts';

export interface ParsedNoteLinkOccurrence {
  targetNoteId: string;
  label?: string;
  raw: string;
  startIndex: number;
  endIndex: number;
}

/**
 * Formats a `<NoteLink ... />` JSX block tag for insertion into Markdown note bodies.
 */
export function formatNoteLinkTag(targetNoteId: string, label?: string): string {
  const cleanId = targetNoteId.trim();
  const cleanLabel = label ? label.replace(/\r?\n/g, ' ').trim() : '';

  if (!cleanLabel) {
    return `<NoteLink targetNoteId="${cleanId}" />`;
  }

  const labelAttr = cleanLabel.includes('"')
    ? `label={${JSON.stringify(cleanLabel)}}`
    : `label="${cleanLabel}"`;

  return `<NoteLink targetNoteId="${cleanId}" ${labelAttr} />`;
}

/**
 * Scans markdown content for `<NoteLink ... />` elements outside fenced code blocks.
 * Uses deterministic character scanning (no backtracking regexes).
 */
export function extractNoteLinksFromMarkdown(markdown: string): ParsedNoteLinkOccurrence[] {
  if (!markdown) return [];

  const occurrences: ParsedNoteLinkOccurrence[] = [];
  const len = markdown.length;
  let i = 0;
  let inFence = false;

  while (i < len) {
    const atLineStart = i === 0 || markdown[i - 1] === '\n';
    if (atLineStart) {
      let lineScan = i;
      while (lineScan < len && (markdown[lineScan] === ' ' || markdown[lineScan] === '\t')) {
        lineScan++;
      }
      if (markdown.startsWith('```', lineScan)) {
        inFence = !inFence;
        const nextNl = markdown.indexOf('\n', lineScan);
        i = nextNl === -1 ? len : nextNl + 1;
        continue;
      }
    }

    if (!inFence && markdown.startsWith('<NoteLink', i)) {
      const nextCh = markdown[i + 9];
      if (nextCh === ' ' || nextCh === '\t' || nextCh === '\n' || nextCh === '\r' || nextCh === '/' || nextCh === '>') {
        const scanned = scanNoteLinkTagAt(markdown, i);
        if (scanned) {
          const props = parsePropsString(scanned.propsString);
          const targetNoteId = props.targetNoteId ? String(props.targetNoteId).trim() : '';
          const rawLabel =
            props.label !== undefined && props.label !== null
              ? String(props.label).trim()
              : '';
          if (targetNoteId) {
            occurrences.push({
              targetNoteId,
              ...(rawLabel ? { label: rawLabel } : {}),
              raw: scanned.raw,
              startIndex: i,
              endIndex: scanned.endIndex,
            });
          }
          i = scanned.endIndex;
          continue;
        }
      }
    }

    i++;
  }

  return occurrences;
}

function scanNoteLinkTagAt(
  text: string,
  startIndex: number
): { propsString: string; raw: string; endIndex: number } | null {
  let i = startIndex + '<NoteLink'.length;
  let inQuote: string | null = null;
  let braceDepth = 0;
  let propsEnd = -1;
  let isSelfClosing = false;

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
          propsEnd = i;
          isSelfClosing = true;
          i += 2;
          break;
        }
        if (ch === '>') {
          propsEnd = i;
          i++;
          break;
        }
      }
    }
    i++;
  }

  if (propsEnd === -1) return null;

  const propsString = text.slice(startIndex + '<NoteLink'.length, propsEnd);
  let endIndex = i;

  if (!isSelfClosing) {
    const closeIdx = text.indexOf('</NoteLink>', i);
    if (closeIdx !== -1) {
      endIndex = closeIdx + '</NoteLink>'.length;
    }
  }

  return {
    propsString,
    raw: text.slice(startIndex, endIndex),
    endIndex,
  };
}

/**
 * Replaces a specific `<NoteLink />` occurrence by index with a new targetNoteId / label.
 */
export function replaceNoteLinkInMarkdown(
  markdown: string,
  occurrenceIndex: number,
  targetNoteId: string,
  label?: string
): string {
  const occurrences = extractNoteLinksFromMarkdown(markdown);
  const target = occurrences[occurrenceIndex];
  if (!target) return markdown;

  const replacement = formatNoteLinkTag(targetNoteId, label);
  return markdown.slice(0, target.startIndex) + replacement + markdown.slice(target.endIndex);
}

/**
 * Removes a specific `<NoteLink />` occurrence by index cleanly without leaving triple blank lines.
 */
export function removeNoteLinkInMarkdown(markdown: string, occurrenceIndex: number): string {
  const occurrences = extractNoteLinksFromMarkdown(markdown);
  const target = occurrences[occurrenceIndex];
  if (!target) return markdown;

  const before = markdown.slice(0, target.startIndex).replace(/[ \t]+$/, '');
  const after = markdown.slice(target.endIndex).replace(/^[ \t]*\r?\n/, '');
  const combined = before && after ? `${before.replace(/\n{2,}$/, '\n\n')}${after}` : `${before}${after}`;
  return combined.replace(/\n{3,}/g, '\n\n').trimEnd();
}

/**
 * Collects all unique `targetNoteId` values referenced by NoteLink blocks in structured content.
 */
export function extractTargetNoteIdsFromBlocks(blocks: ContentBlock[]): string[] {
  const ids: string[] = [];

  function walk(list: ContentBlock[]) {
    for (const block of list) {
      if (block.type === 'noteLink' && typeof block.targetNoteId === 'string' && block.targetNoteId.trim()) {
        ids.push(block.targetNoteId.trim());
      } else if (block.type === 'neuralTabs' && Array.isArray(block.items)) {
        for (const tab of block.items) {
          if (Array.isArray(tab.contentBlocks)) {
            walk(tab.contentBlocks);
          }
        }
      } else if (block.type === 'tab_group' && Array.isArray(block.tabs)) {
        for (const tab of block.tabs) {
          if (Array.isArray(tab.blocks)) {
            walk(tab.blocks);
          }
        }
      }
    }
  }

  walk(blocks);
  return Array.from(new Set(ids));
}

/**
 * Extracts all unique outgoing target note IDs from a note's effective content.
 * Respects structured `contentBlocks` first (e.g., canonical notes & synced overrides),
 * falling back to raw markdown `<NoteLink />` tags when `contentBlocks` is absent.
 * Always prevents self-links (`targetNoteId === note.id`).
 */
export function extractTargetNoteIdsFromNote(note: Note): string[] {
  let rawIds: string[] = [];

  if (note.contentBlocks && note.contentBlocks.length > 0) {
    rawIds = extractTargetNoteIdsFromBlocks(note.contentBlocks);
  } else if (note.content) {
    rawIds = extractNoteLinksFromMarkdown(note.content).map((occ) => occ.targetNoteId);
  }

  const unique = new Set<string>();
  for (const id of rawIds) {
    if (id && id !== note.id) {
      unique.add(id);
    }
  }
  return Array.from(unique);
}

/**
 * Builds an in-memory backlink index (`targetNoteId -> Note[]`) in a single O(N + B) pass
 * over the effective note collection (`N` notes, `B` total content blocks across notes).
 * - Deduplicates multiple links from the same source note.
 * - Excludes self-links and deleted/hidden/unavailable notes automatically.
 */
export function buildBacklinksIndex(notes: Note[]): Map<string, Note[]> {
  const index = new Map<string, Note[]>();
  const validIds = new Set(notes.map((n) => n.id));

  for (const sourceNote of notes) {
    const targetIds = extractTargetNoteIdsFromNote(sourceNote);
    for (const targetId of targetIds) {
      if (!validIds.has(targetId) || targetId === sourceNote.id) continue;
      let list = index.get(targetId);
      if (!list) {
        list = [];
        index.set(targetId, list);
      }
      list.push(sourceNote);
    }
  }

  return index;
}
