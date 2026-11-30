import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Global localStorage mock for tests
const storage = new Map<string, string>();
const mockLocalStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => { storage.set(key, value); },
  removeItem: (key: string) => { storage.delete(key); },
  clear: () => { storage.clear(); },
};
(globalThis as unknown as { window: unknown }).window = {
  localStorage: mockLocalStorage,
};

import { parsePropValue, parsePropsString } from '../src/lib/propParser.ts';
import { estimateReadingTime, toPlainText, countCodeExamples, extractHeadings } from '../src/lib/noteUtils.ts';
import { CompositeNoteRepository } from '../src/repositories/CompositeNoteRepository.ts';
import { BuiltinNoteRepository } from '../src/repositories/BuiltinNoteRepository.ts';
import { LocalNoteRepository } from '../src/repositories/LocalNoteRepository.ts';
import { createMemoryNotesDb } from '../src/lib/notesIndexedDb.ts';
import type { Note } from '../src/types/content.ts';

function loadAllBuiltinMdxNotes(): Note[] {
  const contentDir = path.resolve('src/content');
  const files = fs.readdirSync(contentDir, { recursive: true })
    .map(String)
    .filter((f) => f.endsWith('.mdx'));

  const notes: Note[] = [];
  for (const relPath of files) {
    const fullPath = path.join(contentDir, relPath);
    const raw = fs.readFileSync(fullPath, 'utf8');

    const slugMatch = raw.match(/slug:\s*['"]([^'"]+)['"]/);
    const titleMatch = raw.match(/title:\s*['"]([^'"]+)['"]/);
    const descMatch = raw.match(/description:\s*['"]([^'"]+)['"]/);
    const catMatch = raw.match(/category:\s*['"]([^'"]+)['"]/);

    if (slugMatch && titleMatch && catMatch) {
      notes.push({
        id: `builtin-${slugMatch[1]}`,
        meta: {
          id: `builtin-${slugMatch[1]}`,
          slug: slugMatch[1],
          title: titleMatch[1],
          description: descMatch ? descMatch[1] : '',
          category: catMatch[1],
          tags: ['Builtin'],
          readingTime: 3,
          source: 'builtin',
        },
        content: raw,
        plainText: raw,
        codeExamples: 1,
        toc: [],
      });
    }
  }
  return notes;
}

test('1. propParser: template-literal newline parsing unescapes \\n and preserves real newlines', () => {
  // Escaped newline in template literal
  const templateVal = '`function test() {\\n  return 42;\\n}`';
  const parsed = parsePropValue(templateVal);
  assert.equal(parsed, 'function test() {\n  return 42;\n}');

  // In JSX prop string
  const propString = 'language="typescript" code={`const x = 1;\\nconst y = 2;`}';
  const props = parsePropsString(propString);
  assert.equal(props.language, 'typescript');
  assert.equal(props.code, 'const x = 1;\nconst y = 2;');

  // Physical multiline template literal
  const multilineProp = `code={\`line 1
line 2
line 3\`}`;
  const multilineParsed = parsePropsString(multilineProp);
  assert.equal(multilineParsed.code, 'line 1\nline 2\nline 3');
});

test('2. Editor Performance: 200+ line notes process reading time, plain text, and headings cleanly', () => {
  // Generate 250 lines of markdown content
  const lines: string[] = ['# Performance Test Note', '', '## Overview', 'This is a large test note with many lines.'];
  for (let i = 1; i <= 250; i++) {
    lines.push(`Line ${i}: Testing editor responsiveness and calculation speed with substantial content.`);
    if (i % 30 === 0) {
      lines.push('', `### Subheading Section ${i / 30}`, '');
    }
  }
  const bigContent = lines.join('\n');
  assert.ok(lines.length > 250);

  const t0 = performance.now();
  const time = estimateReadingTime(bigContent);
  const plain = toPlainText(bigContent);
  const codeCount = countCodeExamples(bigContent);
  const headings = extractHeadings(bigContent);
  const duration = performance.now() - t0;

  assert.ok(time >= 1);
  assert.ok(plain.length > 5000);
  assert.equal(codeCount, 0);
  assert.ok(headings.length >= 8);
  assert.ok(duration < 50, `Calculation took ${duration}ms, expected under 50ms`);
});

test('3. Copy-on-Write and Persistence: Builtin note editing preserves original source and persists in storage', async () => {
  const builtinNotes = loadAllBuiltinMdxNotes();
  const builtinRepo = new BuiltinNoteRepository(builtinNotes);
  const memoryDb = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(memoryDb);
  const composite = new CompositeNoteRepository(builtinRepo, localRepo);

  const targetSlug = 'javascript-closures';
  const original = await composite.getNoteBySlug(targetSlug);
  assert.ok(original);
  assert.equal(original.meta.source, 'builtin');
  const originalContent = original.content;

  // Simulate updating via Copy-on-Write
  const updatedNote = await composite.updateNote(original.id, {
    title: 'JavaScript Closures (Enhanced)',
    content: originalContent + '\n\n## Custom User Section\nAdded through COW editor.',
  });

  assert.equal(updatedNote.meta.source, 'user');
  assert.equal(updatedNote.meta.title, 'JavaScript Closures (Enhanced)');
  assert.ok(updatedNote.content.includes('Custom User Section'));

  // Ensure original builtin note repository is completely untouched
  const builtinFresh = await builtinRepo.getNoteBySlug(targetSlug);
  assert.ok(builtinFresh);
  assert.equal(builtinFresh.meta.source, 'builtin');
  assert.equal(builtinFresh.content, originalContent);
  assert.ok(!builtinFresh.content.includes('Custom User Section'));

  // Verify persistence across repository reload
  const reloadedLocalRepo = new LocalNoteRepository(memoryDb);
  const reloadedComposite = new CompositeNoteRepository(builtinRepo, reloadedLocalRepo);
  const retrieved = await reloadedComposite.getNoteBySlug(targetSlug);
  assert.ok(retrieved);
  assert.equal(retrieved.meta.title, 'JavaScript Closures (Enhanced)');
  assert.equal(retrieved.meta.source, 'user');
});

test('4. Data Integrity: Confirm all 27 original MDX content files remain untouched and intact', () => {
  const contentDir = path.resolve('src/content');
  const files = fs.readdirSync(contentDir, { recursive: true })
    .map(String)
    .filter((f) => f.endsWith('.mdx'));
  assert.equal(files.length, 27, 'Expected exactly 27 .mdx files in src/content');

  // Verify each file is non-empty and has export const meta
  for (const relPath of files) {
    const fullPath = path.join(contentDir, relPath);
    const raw = fs.readFileSync(fullPath, 'utf-8');
    assert.ok(raw.includes('export const meta'), `File ${relPath} missing export const meta`);
    assert.ok(raw.length > 100, `File ${relPath} is unexpectedly short`);
  }
});
