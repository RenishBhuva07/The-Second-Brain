import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMarkdownFormat,
  commitEditorChange,
  createEditorHistory,
  insertMarkdownSnippet,
  MAX_HISTORY_ENTRIES,
  recordTypingChange,
  redoEditorHistory,
  TYPING_COALESCE_MS,
  undoEditorHistory,
} from '../src/lib/editorHistory.ts';

test('1. createEditorHistory initializes with empty past/future and initial content', () => {
  const history = createEditorHistory('# Hello');
  assert.equal(history.present.content, '# Hello');
  assert.deepEqual(history.past, []);
  assert.deepEqual(history.future, []);
});

test('2. recordTypingChange coalesces rapid single-char typing within burst window and splits on pause or new word', () => {
  let state = createEditorHistory('');
  state = recordTypingChange(state, { content: 'h', selectionStart: 1, selectionEnd: 1 }, 1000);
  state = recordTypingChange(state, { content: 'he', selectionStart: 2, selectionEnd: 2 }, 1050);
  state = recordTypingChange(state, { content: 'hel', selectionStart: 3, selectionEnd: 3 }, 1100);
  state = recordTypingChange(state, { content: 'hell', selectionStart: 4, selectionEnd: 4 }, 1150);
  state = recordTypingChange(state, { content: 'hello', selectionStart: 5, selectionEnd: 5 }, 1200);

  // Coalesced into 1 undo step back to ''
  assert.equal(state.past.length, 1);
  assert.equal(state.past[0].content, '');
  assert.equal(state.present.content, 'hello');

  // Typing space stays in current burst, next non-space char starts a new word burst
  state = recordTypingChange(state, { content: 'hello ', selectionStart: 6, selectionEnd: 6 }, 1250);
  assert.equal(state.past.length, 1);
  state = recordTypingChange(state, { content: 'hello w', selectionStart: 7, selectionEnd: 7 }, 1300);
  assert.equal(state.past.length, 2);
  assert.equal(state.past[1].content, 'hello ');

  // Pause longer than TYPING_COALESCE_MS also starts a new step
  state = recordTypingChange(
    state,
    { content: 'hello wo', selectionStart: 8, selectionEnd: 8 },
    1300 + TYPING_COALESCE_MS + 10
  );
  assert.equal(state.past.length, 3);
  assert.equal(state.past[2].content, 'hello w');
});

test('3. toolbar formatting commits discrete undo step and undo/redo restores content and cursor', () => {
  let state = createEditorHistory('Hello world');
  // User selects "world" (6..11) and clicks Bold
  const boldSnap = applyMarkdownFormat(state.present.content, 6, 11, 'bold');
  assert.equal(boldSnap.content, 'Hello **world**');
  assert.equal(boldSnap.selectionStart, 8);
  assert.equal(boldSnap.selectionEnd, 13);

  state = commitEditorChange(state, boldSnap, { start: 6, end: 11 });
  assert.equal(state.present.content, 'Hello **world**');
  assert.equal(state.past.length, 1);

  // Undo restores original text and original selection (6..11)
  state = undoEditorHistory(state, { start: boldSnap.selectionStart, end: boldSnap.selectionEnd });
  assert.equal(state.present.content, 'Hello world');
  assert.equal(state.present.selectionStart, 6);
  assert.equal(state.present.selectionEnd, 11);
  assert.equal(state.past.length, 0);
  assert.equal(state.future.length, 1);

  // Redo reapplies Bold and restores selection around "world"
  state = redoEditorHistory(state, { start: 6, end: 11 });
  assert.equal(state.present.content, 'Hello **world**');
  assert.equal(state.present.selectionStart, 8);
  assert.equal(state.present.selectionEnd, 13);
  assert.equal(state.future.length, 0);
});

test('4. new edit after undo clears redo future stack', () => {
  let state = createEditorHistory('Base');
  const h2 = applyMarkdownFormat(state.present.content, 4, 4, 'h2');
  state = commitEditorChange(state, h2, { start: 4, end: 4 });
  state = undoEditorHistory(state);
  assert.equal(state.future.length, 1);

  const code = applyMarkdownFormat(state.present.content, 4, 4, 'code');
  state = commitEditorChange(state, code, { start: 4, end: 4 });
  assert.equal(state.future.length, 0);
  assert.equal(state.present.content, 'Base`inline code`');
});

test('5. applyMarkdownFormat handles H2, H3, Bold, Code, List with and without selection', () => {
  assert.deepEqual(applyMarkdownFormat('', 0, 0, 'h2'), {
    content: '## Heading Title\n\n',
    selectionStart: 3,
    selectionEnd: 16,
  });
  assert.deepEqual(applyMarkdownFormat('', 0, 0, 'h3'), {
    content: '### Subheading\n\n',
    selectionStart: 4,
    selectionEnd: 14,
  });
  assert.deepEqual(applyMarkdownFormat('', 0, 0, 'bold'), {
    content: '**bold text**',
    selectionStart: 2,
    selectionEnd: 11,
  });
  assert.deepEqual(applyMarkdownFormat('', 0, 0, 'code'), {
    content: '`inline code`',
    selectionStart: 1,
    selectionEnd: 12,
  });
  assert.deepEqual(applyMarkdownFormat('', 0, 0, 'list'), {
    content: '- List item\n- List item\n',
    selectionStart: 2,
    selectionEnd: 11,
  });

  // Multi-line list wrapping
  const multiList = applyMarkdownFormat('One\nTwo', 0, 7, 'list');
  assert.equal(multiList.content, '- One\n- Two');
  assert.equal(multiList.selectionStart, 0);
  assert.equal(multiList.selectionEnd, 11);

  // Extended actions for Neural IQ editor toolbar
  assert.deepEqual(applyMarkdownFormat('text', 0, 4, 'italic'), {
    content: '*text*',
    selectionStart: 1,
    selectionEnd: 5,
  });
  const tableSnap = applyMarkdownFormat('Header', 6, 6, 'table');
  assert.ok(tableSnap.content.includes('| Column 1 | Column 2 |'));
  const codeBlockSnap = applyMarkdownFormat('let x = 1;', 0, 10, 'codeblock');
  assert.equal(codeBlockSnap.content, '```ts\nlet x = 1;\n```\n\n');
});

test('6. insertMarkdownSnippet inserts at exact range and history respects MAX_HISTORY_ENTRIES', () => {
  const inserted = insertMarkdownSnippet('abef', 2, 2, 'cd');
  assert.deepEqual(inserted, {
    content: 'abcdef',
    selectionStart: 4,
    selectionEnd: 4,
  });

  let state = createEditorHistory('0');
  for (let i = 1; i <= MAX_HISTORY_ENTRIES + 20; i++) {
    state = commitEditorChange(state, {
      content: String(i),
      selectionStart: 1,
      selectionEnd: 1,
    });
  }
  assert.equal(state.past.length, MAX_HISTORY_ENTRIES);
  assert.equal(state.present.content, String(MAX_HISTORY_ENTRIES + 20));
});
