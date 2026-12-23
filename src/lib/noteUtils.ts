import type { Note, TocHeading } from '../types/content.ts';
import { createHeadingIdGenerator, slugify } from './text.ts';
import { structuredBlocksToMarkdown } from './mdxConverter.ts';

export function toPlainText(source: string): string {
  return source
    .replace(/^export\s+const\s+meta[\s\S]*?^\};?/m, ' ')
    .replace(/^import\s.*$/gm, ' ')
    .replace(/<TabItem\b[^>]*\blabel=(?:"([^"]+)"|'([^']+)'|\{["'`]([^"'`]+)["'`]\})[^>]*>/g, ' $1$2$3 ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_`>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countCodeExamples(source: string): number {
  const fencedCode = source.match(/^```(?!mermaid)[\w-]+/gm)?.length ?? 0;
  const codeBlocks = source.match(/<CodeBlock\b/g)?.length ?? 0;
  return fencedCode + codeBlocks;
}

export function extractHeadings(source: string): TocHeading[] {
  const headings: TocHeading[] = [];
  const nextHeadingId = createHeadingIdGenerator();
  const lines = source.split(/\r?\n/);
  let inFence = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const match = trimmed.match(/^(#{2,3})\s+(.+)$/);
    if (match) {
      const level = match[1].length as 2 | 3;
      const rawText = match[2].trim().replace(/`([^`]+)`/g, '$1');
      const id = nextHeadingId(rawText);
      headings.push({ id, text: rawText, level });
    }
  }
  return headings;
}

export function estimateReadingTime(content: string): number {
  const plain = toPlainText(content);
  const words = plain.trim().split(/\s+/).filter(Boolean).length;
  const codeCount = countCodeExamples(content);
  const readingTime = Math.ceil(words / 200) + Math.floor(codeCount / 2);
  return Math.max(1, readingTime);
}

export function generateSlug(title: string): string {
  const base = slugify(title);
  return base || 'untitled-note';
}

export function stripMdxMeta(source: string): string {
  return source.replace(/^export\s+const\s+meta[\s\S]*?^\};?\s*/m, '').trim();
}

/**
 * Resolves the complete editable/copyable raw Markdown/MDX content for a note,
 * supporting canonical notes, personal notes, and user overrides identically to
 * the Markdown editor.
 */
export function resolveNoteMarkdownContent(
  note?: Pick<Note, 'content' | 'contentBlocks' | 'plainText'> | null
): string {
  if (!note) return '';
  if (
    note.contentBlocks &&
    note.contentBlocks.length > 0 &&
    (!note.content || note.content === note.plainText)
  ) {
    return structuredBlocksToMarkdown(note.contentBlocks);
  }
  if (note.content) {
    return stripMdxMeta(note.content);
  }
  if (note.contentBlocks && note.contentBlocks.length > 0) {
    return structuredBlocksToMarkdown(note.contentBlocks);
  }
  return '';
}
