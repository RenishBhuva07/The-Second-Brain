import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildShowChangesOnlyItems,
  computeInlineWordCharDiff,
  computeNeuralDiff,
  computeRoadmapNeuralDiff,
  getLineCharRange,
  normalizeRoadmapLineForDiff,
} from '../src/lib/neuralDiff/index.ts';
import {
  createEditorHistory,
  recordTypingChange,
  redoEditorHistory,
  undoEditorHistory,
} from '../src/lib/editorHistory.ts';
import { serializeRoadmapToMarkdown } from '../src/lib/roadmap.ts';
import { LocalNoteRepository } from '../src/repositories/LocalNoteRepository.ts';
import { createMemoryNotesDb } from '../src/lib/notesIndexedDb.ts';

test('1. Unchanged Markdown produces zero changes and clean summary', () => {
  const md = '# Title\n\nParagraph text.\n\n- Item 1\n- Item 2';
  const diff = computeNeuralDiff(md, md);

  assert.equal(diff.hasBaseline, true);
  assert.equal(diff.isDirty, false);
  assert.equal(diff.summary.hasChanges, false);
  assert.equal(diff.summary.addedLines, 0);
  assert.equal(diff.summary.modifiedLines, 0);
  assert.equal(diff.summary.deletedLines, 0);
  assert.equal(diff.summary.totalChangeGroups, 0);
  assert.ok(diff.draftLines.every((l) => l.kind === 'unchanged'));
});

test('2. New note without baseline does not highlight document as added', () => {
  const draft = '# Brand New Note\n\nSome initial lines.';
  const diff = computeNeuralDiff(null, draft, { hasBaseline: false });

  assert.equal(diff.hasBaseline, false);
  assert.equal(diff.isDirty, false);
  assert.equal(diff.summary.hasChanges, false);
  assert.equal(diff.summary.addedLines, 0);
  assert.ok(diff.draftLines.every((l) => l.kind === 'unchanged'));
});

test('3. Single-line and multi-line additions are classified as added', () => {
  const baseline = 'Line 1\nLine 2';
  const draftSingle = 'Line 1\nInserted\nLine 2';
  const diffSingle = computeNeuralDiff(baseline, draftSingle);

  assert.equal(diffSingle.summary.addedLines, 1);
  assert.equal(diffSingle.summary.modifiedLines, 0);
  assert.equal(diffSingle.summary.deletedLines, 0);
  assert.equal(diffSingle.draftLines[0].kind, 'unchanged');
  assert.equal(diffSingle.draftLines[1].kind, 'added');
  assert.equal(diffSingle.draftLines[2].kind, 'unchanged');

  const draftMulti = 'Line 1\nLine 2\n\n## New Section\n\nParagraph line A\nParagraph line B';
  const diffMulti = computeNeuralDiff(baseline, draftMulti);
  assert.equal(diffMulti.summary.addedLines, 5);
  assert.equal(diffMulti.summary.modifiedLines, 0);
  assert.equal(diffMulti.summary.deletedLines, 0);
});

test('4. Word-level and character-level highlighting on modified lines (O(n²) -> O(n))', () => {
  const baseline = 'The best-case time complexity is O(n²).';
  const draft = 'The best-case time complexity is O(n).';
  const diff = computeNeuralDiff(baseline, draft);

  assert.equal(diff.summary.modifiedLines, 1);
  assert.equal(diff.summary.addedLines, 0);
  assert.equal(diff.summary.deletedLines, 0);
  assert.equal(diff.draftLines[0].kind, 'modified');

  const { oldSegments, newSegments } = computeInlineWordCharDiff(baseline, draft);
  assert.equal(
    oldSegments.filter((s) => s.kind === 'removed').map((s) => s.text).join(''),
    '²'
  );
  assert.equal(
    newSegments.filter((s) => s.kind === 'unchanged').map((s) => s.text).join(''),
    draft
  );
});

test('5. Single-line and multi-line deletions anchor accurately and appear in unified/side-by-side views', () => {
  const baseline = 'Header\nLine A\nLine B\nFooter';
  const draft = 'Header\nFooter';
  const diff = computeNeuralDiff(baseline, draft);

  assert.equal(diff.summary.deletedLines, 2);
  assert.equal(diff.summary.addedLines, 0);
  assert.equal(diff.summary.modifiedLines, 0);
  assert.equal(diff.draftLines[0].kind, 'unchanged');
  assert.equal(diff.draftLines[1].kind, 'unchanged');
  assert.deepEqual(diff.draftLines[1].deletedLinesBefore, ['Line A', 'Line B']);

  const removedRows = diff.unifiedRows.filter((r) => r.kind === 'removed');
  assert.equal(removedRows.length, 2);
  assert.deepEqual(
    removedRows.map((r) => r.text),
    ['Line A', 'Line B']
  );

  // Clearing entire document yields deletions without phantom added line
  const clearedDiff = computeNeuralDiff('Only line', '');
  assert.equal(clearedDiff.summary.deletedLines, 1);
  assert.equal(clearedDiff.summary.addedLines, 0);
  assert.deepEqual(clearedDiff.trailingDeletedLines, ['Only line']);
});

test('6. Code blocks, tables, lists, repeated lines, empty lines, whitespace, and Unicode', () => {
  const baseline = [
    '```ts',
    'const x = 1;',
    'const y = 2;',
    '```',
    '',
    '| Col A | Col B |',
    '| --- | --- |',
    '| 1 | 2 |',
    '',
    '- alpha',
    '- alpha',
    '- 🚀 rocket',
  ].join('\n');

  const draft = [
    '```ts',
    'const x = 1;',
    'const y = 42;',
    'const z = 3;',
    '```',
    '',
    '| Col A | Col B |',
    '| --- | --- |',
    '| 1 | 99 |',
    '',
    '- alpha',
    '- alpha',
    '- 🚀 fast rocket',
  ].join('\n');

  const diff = computeNeuralDiff(baseline, draft);
  assert.equal(diff.summary.modifiedLines, 3); // y=42, | 1 | 99 |, fast rocket
  assert.equal(diff.summary.addedLines, 1); // const z = 3;
  assert.equal(diff.summary.deletedLines, 0);
  assert.equal(diff.draftLines[2].kind, 'modified');
  assert.equal(diff.draftLines[3].kind, 'added');
  assert.equal(diff.draftLines[8].kind, 'modified');
  assert.equal(diff.draftLines[10].kind, 'unchanged');
  assert.equal(diff.draftLines[11].kind, 'unchanged');
  assert.equal(diff.draftLines[12].kind, 'modified');
});

test('7. Real-world Bubble Sort acceptance scenario classifications and navigation groups', () => {
  const original = `# Bubble Sort

Bubble Sort is a comparison-based sorting algorithm.

## Configuration

- Compare adjacent elements.
- Swap elements when they are in the wrong order.

## Time Complexity

- Best Case: O(n²)
- Average Case: O(n²)
- Worst Case: O(n²)`;

  const updated = `# Bubble Sort

Bubble Sort is a comparison-based sorting algorithm.

## Configuration

- Compare adjacent elements.
- Swap elements when they are in the wrong order.
- Repeat until the array is sorted.
- Stop early if no swaps occur.

## Time Complexity

- Best Case: O(n) with early termination
- Average Case: O(n²)
- Worst Case: O(n²)

## Space Complexity

- Auxiliary Space: O(1)`;

  const diff = computeNeuralDiff(original, updated);

  assert.equal(diff.summary.addedLines, 6);
  assert.equal(diff.summary.modifiedLines, 1);
  assert.equal(diff.summary.deletedLines, 0);
  assert.equal(diff.changeGroups.length, 3);

  // Added list items
  assert.equal(diff.draftLines[8].kind, 'added');
  assert.equal(diff.draftLines[9].kind, 'added');
  // Modified Best Case line
  const bestCaseLine = diff.draftLines[13];
  assert.equal(bestCaseLine.kind, 'modified');
  assert.equal(bestCaseLine.text, '- Best Case: O(n) with early termination');
  assert.ok(
    bestCaseLine.wordDiffDraft?.some(
      (seg) => seg.kind === 'added' && seg.text.includes('with early termination')
    )
  );
  assert.ok(
    bestCaseLine.wordDiffOriginal?.some((seg) => seg.kind === 'removed' && seg.text === '²')
  );
  // Unchanged lines remain untouched
  assert.equal(diff.draftLines[0].kind, 'unchanged');
  assert.equal(diff.draftLines[14].kind, 'unchanged');
  assert.equal(diff.draftLines[15].kind, 'unchanged');
});

test('8. Undo, Redo, and restoring original content clears diff highlights', () => {
  const original = 'Hello world\nSecond line';
  let history = createEditorHistory(original);

  history = recordTypingChange(
    history,
    { content: 'Hello Neural Diff\nSecond line', selectionStart: 17, selectionEnd: 17 },
    1000
  );
  assert.equal(computeNeuralDiff(original, history.present.content).summary.modifiedLines, 1);

  history = undoEditorHistory(history);
  assert.equal(history.present.content, original);
  assert.equal(computeNeuralDiff(original, history.present.content).summary.hasChanges, false);

  history = redoEditorHistory(history);
  assert.equal(computeNeuralDiff(original, history.present.content).summary.modifiedLines, 1);
});

test('9. Show Changes Only collapses unchanged regions and preserves context + expansion', () => {
  const baselineLines = Array.from({ length: 20 }, (_, i) => `Line ${i + 1}`);
  const draftLines = [...baselineLines];
  draftLines[14] = 'Line 15 updated';

  const diff = computeNeuralDiff(baselineLines.join('\n'), draftLines.join('\n'));
  const collapsed = buildShowChangesOnlyItems(diff.unifiedRows, new Set(), 2);

  assert.ok(collapsed.some((item) => item.type === 'collapsed'));
  const collapsedItem = collapsed.find((item) => item.type === 'collapsed');
  assert.ok(collapsedItem && collapsedItem.type === 'collapsed');

  const expanded = buildShowChangesOnlyItems(
    diff.unifiedRows,
    new Set([collapsedItem.id]),
    2
  );
  assert.equal(
    expanded.filter((item) => item.type === 'collapsed').length,
    collapsed.filter((item) => item.type === 'collapsed').length - 1
  );
});

test('10. Neural Roadmap diff ignores auto-generated section renumbering without hiding real edits', () => {
  const baseline = serializeRoadmapToMarkdown([
    {
      id: 'sec-1',
      title: 'Arrays & Hashing',
      topics: [{ id: 't-1', title: 'Two Sum', completed: false }],
    },
    {
      id: 'sec-2',
      title: 'Two Pointers',
      topics: [{ id: 't-2', title: 'Valid Palindrome', completed: false }],
    },
  ]);

  // Insert a new first section so Two Pointers shifts from ## 2. -> ## 3.
  const draftWithNewSection = serializeRoadmapToMarkdown([
    {
      id: 'sec-0',
      title: 'Foundations',
      topics: [{ id: 't-0', title: 'Big O', completed: true }],
    },
    {
      id: 'sec-1',
      title: 'Arrays & Hashing',
      topics: [{ id: 't-1', title: 'Two Sum', completed: false }],
    },
    {
      id: 'sec-2',
      title: 'Two Pointers',
      topics: [{ id: 't-2', title: 'Valid Palindrome', completed: false }],
    },
  ]);

  assert.equal(
    normalizeRoadmapLineForDiff('## 2. Arrays & Hashing'),
    normalizeRoadmapLineForDiff('## 3. Arrays & Hashing')
  );

  const roadmapDiff = computeRoadmapNeuralDiff(baseline, draftWithNewSection);
  assert.equal(roadmapDiff.summary.modifiedLines, 0);
  assert.equal(roadmapDiff.summary.deletedLines, 0);
  assert.equal(roadmapDiff.summary.addedLines, 4); // "## 1. Foundations", "", "- [x] Big O", ""

  // Real checkbox + topic title edits ARE detected
  const editedDraft = baseline
    .replace('- [ ] Two Sum', '- [x] Two Sum')
    .replace('- [ ] Valid Palindrome', '- [ ] Valid Palindrome II');
  const editedDiff = computeRoadmapNeuralDiff(baseline, editedDraft);
  assert.equal(editedDiff.summary.modifiedLines, 2);
});

test('11. Large document (4000 lines) performance stays fast (< 150ms)', () => {
  const baseLines = Array.from({ length: 4000 }, (_, i) => `- Topic line ${i + 1}: O(n log n)`);
  const draftLines = [...baseLines];
  draftLines[500] = '- Topic line 501: O(n) optimized';
  draftLines.splice(2500, 0, '## Inserted Section', '- New item A', '- New item B');

  const baseline = baseLines.join('\n');
  const draft = draftLines.join('\n');

  const start = performance.now();
  const diff = computeNeuralDiff(baseline, draft);
  const elapsedMs = performance.now() - start;

  assert.equal(diff.summary.modifiedLines, 1);
  assert.equal(diff.summary.addedLines, 3);
  assert.ok(elapsedMs < 150, `Expected < 150ms, got ${elapsedMs.toFixed(2)}ms`);

  const range = getLineCharRange(draft, 500);
  assert.equal(draft.slice(range.start, range.end), '- Topic line 501: O(n) optimized');
});

test('12. Persistence contract: saved Markdown contains zero diff metadata, save failure preserves draft, reopen is clean', async () => {
  const db = createMemoryNotesDb();
  const repo = new LocalNoteRepository(db);

  const original = `# Bubble Sort

- Best Case: O(n²)`;
  const created = await repo.createNote({
    title: 'Bubble Sort Test',
    category: 'dsa',
    content: original,
  });

  const updated = `# Bubble Sort

- Best Case: O(n) with early termination`;

  const preSaveDiff = computeNeuralDiff(created.content ?? '', updated);
  assert.equal(preSaveDiff.summary.modifiedLines, 1);

  // Simulate failed save: reject before persisting -> baseline & draft remain unchanged
  await assert.rejects(repo.updateNote('non-existent-id', { content: updated }));
  const stillOriginal = await repo.getNoteById(created.id);
  assert.equal(stillOriginal?.content, original);
  assert.equal(computeNeuralDiff(stillOriginal?.content ?? '', updated).summary.modifiedLines, 1);

  // Successful save: persisted content has zero diff markers and reopening has zero diff
  const saved = await repo.updateNote(created.id, { content: updated });
  assert.equal(saved.content, updated);
  assert.equal(saved.content?.includes('nd-'), false);
  assert.equal(saved.content?.includes('data-nd-'), false);

  const reopened = await repo.getNoteById(created.id);
  const reopenDiff = computeNeuralDiff(reopened?.content ?? '', reopened?.content ?? '');
  assert.equal(reopenDiff.summary.hasChanges, false);
});
