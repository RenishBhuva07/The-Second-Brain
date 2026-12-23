import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { resolveNoteMarkdownContent } from '../src/lib/noteUtils.ts';
import { copyTextToClipboard } from '../src/lib/clipboard.ts';
import type { StructuredBlock } from '../src/types/structuredContent.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

test('resolveNoteMarkdownContent strips MDX meta and preserves formatting, ChartBlock, code blocks, tables, and whitespace', () => {
  const rawBody = [
    '## Overview',
    '',
    'Line one with   trailing spaces   and **bold**.',
    '',
    '<ChartBlock type="bar" title="Latency" data={[{ name: "A", value: 10 }]} />',
    '',
    '| Col A | Col B |',
    '| --- | --- |',
    '| 1 | 2 |',
    '',
    '```ts',
    'const x = 1;',
    '```',
  ].join('\n');

  const canonicalNote = {
    content: `export const meta = {\n  title: "Test",\n};\n\n${rawBody}`,
    plainText: 'Overview Line one',
    contentBlocks: undefined,
  };

  assert.equal(resolveNoteMarkdownContent(canonicalNote), rawBody);
});

test('resolveNoteMarkdownContent supports personal notes and user overrides with content', () => {
  const overrideMarkdown = '# My Override\n\nCustom paragraph\n\n<Callout type="info">Note</Callout>';
  const personalNote = {
    content: overrideMarkdown,
    plainText: 'My Override Custom paragraph Note',
    contentBlocks: [{ type: 'heading', level: 2, text: 'Fallback' } as StructuredBlock],
  };

  assert.equal(resolveNoteMarkdownContent(personalNote), overrideMarkdown);
});

test('resolveNoteMarkdownContent falls back to structuredBlocksToMarkdown when content is missing or plainText-only', () => {
  const blocks: StructuredBlock[] = [
    { type: 'heading', level: 2, text: 'Structured Heading' },
    { type: 'paragraph', text: 'Structured body text.' },
  ];

  const legacyNote = {
    content: 'Structured Heading Structured body text.',
    plainText: 'Structured Heading Structured body text.',
    contentBlocks: blocks,
  };

  const resolved = resolveNoteMarkdownContent(legacyNote);
  assert.match(resolved, /## Structured Heading/);
  assert.match(resolved, /Structured body text\./);
});

test('copyTextToClipboard uses navigator.clipboard.writeText when available', async () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  let copiedText = '';

  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      clipboard: {
        writeText: async (text: string) => {
          copiedText = text;
        },
      },
    },
  });

  try {
    await copyTextToClipboard('# Hello Markdown');
    assert.equal(copiedText, '# Hello Markdown');
  } finally {
    if (originalNavigator) {
      Object.defineProperty(globalThis, 'navigator', originalNavigator);
    } else {
      Reflect.deleteProperty(globalThis, 'navigator');
    }
  }
});

test('copyTextToClipboard throws when Clipboard API fails and document is unavailable', async () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      clipboard: {
        writeText: async () => {
          throw new Error('Permission denied');
        },
      },
    },
  });

  try {
    await assert.rejects(() => copyTextToClipboard('test'), /Clipboard is unavailable/);
  } finally {
    if (originalNavigator) {
      Object.defineProperty(globalThis, 'navigator', originalNavigator);
    } else {
      Reflect.deleteProperty(globalThis, 'navigator');
    }
  }
});

test('CopyMarkdownButton is placed immediately after BookmarkActionButton and before NoteMoreActions and matches neutral 3D styling', () => {
  const toolbarSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/notes/hero/NoteManagementActions.tsx'),
    'utf8'
  );
  const bookmarkIdx = toolbarSrc.indexOf('<BookmarkActionButton');
  const copyIdx = toolbarSrc.indexOf('<CopyMarkdownButton');
  const moreIdx = toolbarSrc.indexOf('<NoteMoreActions');

  assert.ok(bookmarkIdx !== -1, 'BookmarkActionButton must be present');
  assert.ok(copyIdx !== -1, 'CopyMarkdownButton must be present');
  assert.ok(moreIdx !== -1, 'NoteMoreActions must be present');
  assert.ok(
    bookmarkIdx < copyIdx && copyIdx < moreIdx,
    'CopyMarkdownButton must appear immediately after BookmarkActionButton and before NoteMoreActions'
  );

  const copyBtnSrc = fs.readFileSync(
    path.join(ROOT, 'src/components/notes/hero/CopyMarkdownButton.tsx'),
    'utf8'
  );
  assert.match(copyBtnSrc, /from '@\/components\/ui\/NeuralActionButton'/);
  assert.match(copyBtnSrc, /variant="neutral"/);
  assert.match(copyBtnSrc, /className="!w-9 !px-0"/);
  assert.match(copyBtnSrc, /Copy Markdown/);
  assert.match(copyBtnSrc, /Markdown copied!/);
  assert.match(copyBtnSrc, /2000/);
  assert.match(copyBtnSrc, /role="tooltip"/);
});
