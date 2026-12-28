import test from 'node:test';
import assert from 'node:assert/strict';
import {
  searchMarkdownDraft,
  scanSourceBlockAnchors,
  stripInlineMarkdownWithMap,
  createDraftRevisionKey,
  resolveJumpToSourceTarget,
  computeCaretLineColumn,
  clampSplitRatio,
  stepSplitRatio,
  computePreviewScrollBoundaries,
} from '../src/lib/neuralFind/index.ts';
import { shouldHandleGlobalSearchShortcut } from '../src/lib/keyboardShortcuts.ts';
import { createEmptyChallengeDraft } from '../src/lib/neuralChallenges.ts';

test('1. Single-word, case-insensitive, multiple occurrences, and partial-word search', () => {
  const md = [
    '## Heap Memory',
    '',
    'The heap allocates objects dynamically. Heap fragmentation can occur.',
  ].join('\n');

  const res = searchMarkdownDraft(md, 'heap');
  assert.equal(res.total, 3);
  assert.equal(res.matches[0].lineIndex, 0);
  assert.equal(res.matches[0].matchedText, 'Heap');
  assert.equal(res.matches[1].lineIndex, 2);
  assert.equal(res.matches[1].matchedText, 'heap');
  assert.equal(res.matches[2].lineIndex, 2);
  assert.equal(res.matches[2].matchedText, 'Heap');

  const partial = searchMarkdownDraft(md, 'frag');
  assert.equal(partial.total, 1);
  assert.equal(partial.matches[0].matchedText, 'frag');
});

test('2. Multi-word, special characters (literal, non-regex), and Unicode search', () => {
  const md = [
    'Time complexity is O(n log n) for [0..k].',
    'Price: $100 + tax? Yes ^100%*.',
    'Unicode: café résumé 🚀 αβγ 日本語.',
  ].join('\n');

  const multi = searchMarkdownDraft(md, 'O(n log n)');
  assert.equal(multi.total, 1);
  assert.equal(multi.matches[0].matchedText, 'O(n log n)');

  const special = searchMarkdownDraft(md, '$100 + tax? Yes ^100%*.');
  assert.equal(special.total, 1);

  const bracket = searchMarkdownDraft(md, '[0..k]');
  assert.equal(bracket.total, 1);

  const unicode = searchMarkdownDraft(md, 'café résumé 🚀');
  assert.equal(unicode.total, 1);
  assert.equal(unicode.matches[0].matchedText, 'café résumé 🚀');

  const jp = searchMarkdownDraft(md, '日本語');
  assert.equal(jp.total, 1);
});

test('3. Empty query and no matching content', () => {
  const md = '## Intro\n\nSome content here.';
  assert.equal(searchMarkdownDraft(md, '').total, 0);
  assert.equal(searchMarkdownDraft(md, 'nonexistent-xyz').total, 0);
});

test('4. Search across inline Markdown formatting without double counting', () => {
  const md = 'This is **bold** text and `useEffect` hook with [React docs](https://react.dev).';

  const stripped = stripInlineMarkdownWithMap(md);
  assert.equal(
    stripped.plain,
    'This is bold text and useEffect hook with React docs.'
  );

  // Searching across **bold** text
  const acrossBold = searchMarkdownDraft(md, 'bold text');
  assert.equal(acrossBold.total, 1);
  assert.equal(acrossBold.matches[0].classification, 'inline-formatted');
  assert.equal(md.slice(acrossBold.matches[0].startOffset, acrossBold.matches[0].endOffset), 'bold** text');

  // Searching for "bold" directly should count once (Pass 1 raw match, not duplicated by Pass 2)
  const exactBold = searchMarkdownDraft(md, 'bold');
  assert.equal(exactBold.total, 1);
  assert.equal(exactBold.matches[0].classification, 'rendered');

  // Searching across [React docs](url)
  const linkMatch = searchMarkdownDraft(md, 'with React docs');
  assert.equal(linkMatch.total, 1);
  assert.equal(linkMatch.matches[0].classification, 'inline-formatted');
});

test('5. Code blocks, tables, lists, and custom components mapping & source-only classification', () => {
  const md = [
    '## Overview',
    '',
    '- First item',
    '- Second item',
    '',
    '| Col A | Col B |',
    '| --- | --- |',
    '| alpha | beta |',
    '',
    '```typescript',
    'const value = 42;',
    '```',
    '',
    '<Callout type="tip" title="Pro Tip">',
    'Remember to clean up listeners.',
    '</Callout>',
    '',
    '<FlowDiagram',
    '  title="Flow"',
    '  chart={`flowchart TD\n    A --> B`}',
    '/>',
  ].join('\n');

  const anchors = scanSourceBlockAnchors(md);
  assert.ok(anchors.some((a) => a.blockType === 'heading' && a.startLine === 0));
  assert.ok(anchors.some((a) => a.blockType === 'list' && a.startLine === 2 && a.endLine === 3));
  assert.ok(anchors.some((a) => a.blockType === 'table' && a.startLine === 5 && a.endLine === 7));
  assert.ok(anchors.some((a) => a.blockType === 'code' && a.startLine === 9 && a.endLine === 11));
  assert.ok(anchors.some((a) => a.blockType === 'component' && a.componentName === 'Callout'));
  assert.ok(anchors.some((a) => a.blockType === 'component' && a.componentName === 'FlowDiagram'));

  const tableRes = searchMarkdownDraft(md, 'alpha', anchors);
  assert.equal(tableRes.total, 1);
  assert.equal(tableRes.matches[0].classification, 'rendered');

  const codeRes = searchMarkdownDraft(md, 'const value = 42', anchors);
  assert.equal(codeRes.total, 1);
  assert.equal(codeRes.matches[0].classification, 'rendered');

  const fenceRes = searchMarkdownDraft(md, '```typescript', anchors);
  assert.equal(fenceRes.total, 1);
  assert.equal(fenceRes.matches[0].classification, 'source-only');

  const flowRes = searchMarkdownDraft(md, 'flowchart TD', anchors);
  assert.equal(flowRes.total, 1);
  assert.equal(flowRes.matches[0].classification, 'source-only');
  assert.ok(flowRes.matches[0].blockId !== null);
});

test('6. Revision key detects draft edits to prevent stale mappings', () => {
  const draftA = '## Title\n\nInitial draft';
  const draftB = '## Title\n\nUpdated draft';
  assert.notEqual(createDraftRevisionKey(draftA), createDraftRevisionKey(draftB));
  assert.equal(createDraftRevisionKey(draftA), createDraftRevisionKey(draftA));
});

test('7. Jump to Source resolves heading, list item, paragraph, and clicked-text offsets accurately', () => {
  const md = [
    '## Heap Memory',
    '',
    'Objects are allocated on the heap.',
    '',
    '- Garbage collection sweeps unreachable objects.',
  ].join('\n');

  const headingTarget = resolveJumpToSourceTarget(md, 0, 0);
  assert.equal(headingTarget.lineIndex, 0);
  assert.equal(md.slice(headingTarget.startOffset), 'Heap Memory\n\nObjects are allocated on the heap.\n\n- Garbage collection sweeps unreachable objects.');

  const listTarget = resolveJumpToSourceTarget(md, 4, 4);
  assert.equal(listTarget.lineIndex, 4);
  assert.equal(md.slice(listTarget.startOffset), 'Garbage collection sweeps unreachable objects.');

  const wordTarget = resolveJumpToSourceTarget(md, 2, 2, 'allocated');
  assert.equal(wordTarget.lineIndex, 2);
  assert.equal(md.slice(wordTarget.startOffset, wordTarget.endOffset), 'allocated');
});

test('8. Large note performance: searching a 5,000-line note completes rapidly', () => {
  const block = [
    '## Section Title',
    '',
    'This is a **technical** paragraph with `inlineCode()` and [a link](https://example.com).',
    '',
    '- List item one with keyword target',
    '- List item two',
    '',
  ].join('\n');
  const largeMd = Array.from({ length: 700 }, () => block).join('\n');
  const start = performance.now();
  const anchors = scanSourceBlockAnchors(largeMd);
  const res = searchMarkdownDraft(largeMd, 'target', anchors);
  const elapsedMs = performance.now() - start;

  assert.equal(res.total, 700);
  assert.ok(elapsedMs < 250, `Expected < 250ms, got ${elapsedMs.toFixed(1)}ms`);
});

test('9. Global Search shortcut yields to active Edit Note modal and resumes after close', () => {
  const cmdF = { key: 'f', metaKey: true, ctrlKey: false, altKey: false, shiftKey: false };
  const ctrlF = { key: 'f', metaKey: false, ctrlKey: true, altKey: false, shiftKey: false };

  // When Edit Note ([data-neural-find-owner="true"]) is open, Global Search must NOT activate
  const editorOpenDoc = {
    querySelector: (selector: string) =>
      selector.includes('data-neural-find-owner') ? { tagName: 'DIV' } : null,
  };
  assert.equal(shouldHandleGlobalSearchShortcut(cmdF, editorOpenDoc), false);
  assert.equal(shouldHandleGlobalSearchShortcut(ctrlF, editorOpenDoc), false);

  // When Edit Note is closed, Global Search handles Cmd+F / Ctrl+F normally
  const editorClosedDoc = {
    querySelector: () => null,
  };
  assert.equal(shouldHandleGlobalSearchShortcut(cmdF, editorClosedDoc), true);
  assert.equal(shouldHandleGlobalSearchShortcut(ctrlF, editorClosedDoc), true);
});

test('10. Caret line/column indicator computes 1-based source coordinates', () => {
  const md = '## Title\n\nHello world\nThird line';
  assert.deepEqual(computeCaretLineColumn(md, 0), { line: 1, column: 1 });
  assert.deepEqual(computeCaretLineColumn(md, 8), { line: 1, column: 9 });
  assert.deepEqual(computeCaretLineColumn(md, 10), { line: 3, column: 1 });
  assert.deepEqual(computeCaretLineColumn(md, 16), { line: 3, column: 7 });
  assert.deepEqual(computeCaretLineColumn(md, 999), { line: 4, column: 11 });
});

test('11. Split panel resize constraints clamp within [0.3, 0.7] and step cleanly', () => {
  assert.equal(clampSplitRatio(0.1), 0.3);
  assert.equal(clampSplitRatio(0.9), 0.7);
  assert.equal(clampSplitRatio(0.55), 0.55);
  assert.equal(clampSplitRatio(Number.NaN), 0.5);
  assert.equal(stepSplitRatio(0.5, 0.04), 0.54);
  assert.equal(stepSplitRatio(0.7, 0.04), 0.7);
});

test('12. Preview scroll boundaries detect overflow, top, and bottom states accurately', () => {
  const noOverflow = computePreviewScrollBoundaries({
    scrollTop: 0,
    scrollHeight: 400,
    clientHeight: 400,
  });
  assert.equal(noOverflow.hasOverflow, false);
  assert.equal(noOverflow.canScrollUp, false);
  assert.equal(noOverflow.canScrollDown, false);

  const atTop = computePreviewScrollBoundaries({
    scrollTop: 0,
    scrollHeight: 1200,
    clientHeight: 400,
  });
  assert.equal(atTop.hasOverflow, true);
  assert.equal(atTop.canScrollUp, false);
  assert.equal(atTop.canScrollDown, true);

  const inMiddle = computePreviewScrollBoundaries({
    scrollTop: 350,
    scrollHeight: 1200,
    clientHeight: 400,
  });
  assert.equal(inMiddle.canScrollUp, true);
  assert.equal(inMiddle.canScrollDown, true);

  const atBottom = computePreviewScrollBoundaries({
    scrollTop: 800,
    scrollHeight: 1200,
    clientHeight: 400,
  });
  assert.equal(atBottom.canScrollUp, true);
  assert.equal(atBottom.canScrollDown, false);
});

test('13. Newly created Neural Challenge drafts default to Easy difficulty', () => {
  const first = createEmptyChallengeDraft();
  const second = createEmptyChallengeDraft();
  assert.equal(first.difficulty, 'easy');
  assert.equal(second.difficulty, 'easy');
  assert.notEqual(first.id, second.id);
  assert.equal(first.url, '');
  assert.equal(first.title, '');
  assert.equal(first.problemNumber, '');
});
