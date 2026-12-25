import test from 'node:test';
import assert from 'node:assert/strict';

import {
  appendQuestionToNoteMarkdown,
  canManageNoteInterviewQuestions,
  extractNeuralInterviewBlocks,
  extractNeuralInterviewFromMarkdown,
  formatNeuralInterviewMarkdown,
  INTERVIEW_CODE_LANGUAGE_OPTIONS,
  normalizeInterviewQuestions,
  normalizeNeuralInterviewBlock,
  removeNeuralInterviewInMarkdown,
  removeQuestionFromNoteMarkdown,
  replaceNeuralInterviewInMarkdown,
  updateQuestionInNoteMarkdown,
  validateNeuralInterviewQuestions,
} from '../src/lib/neuralInterview.ts';
import {
  aggregateInterviewQuestions,
  buildMockInterviewSequence,
  computeInterviewMetrics,
  filterInterviewQuestions,
  groupInterviewQuestionsByNote,
} from '../src/lib/neuralInterviewAggregation.ts';
import {
  parseMarkdownToStructuredBlocks,
  structuredBlocksToMarkdown,
} from '../src/lib/mdxConverter.ts';
import { buildContentTocFromBlocks } from '../src/lib/toc.ts';
import type { Note } from '../src/types/content.ts';
import type { ContentBlock, NeuralInterviewQuestion } from '../src/types/structuredContent.ts';

function makeNote(overrides: Partial<Note> & { id: string; title: string; slug: string; category: string }): Note {
  return {
    id: overrides.id,
    meta: {
      id: overrides.id,
      slug: overrides.slug,
      title: overrides.title,
      category: overrides.category,
      description: '',
      tags: [],
      readingTime: 5,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
      source: 'user',
      ...overrides.meta,
    },
    plainText: overrides.plainText ?? '',
    codeExamples: overrides.codeExamples ?? 0,
    toc: overrides.toc ?? [],
    content: overrides.content,
    contentBlocks: overrides.contentBlocks,
  };
}

test('normalizeInterviewQuestions validates required fields, preserves IDs, and deduplicates IDs', () => {
  const input = [
    { id: 'q-1', question: '  What is closure?  ', answer: '  A function with lexical scope.  ' },
    { id: 'q-1', question: 'What is hoisting?', answer: 'Declarations move to top.', difficulty: 'basic' },
    { id: 'q-empty-q', question: '   ', answer: 'Valid answer' },
    { id: 'q-empty-a', question: 'Valid question', answer: '' },
    {
      id: 'q-full',
      question: 'Explain event loop',
      answer: 'Coordinates call stack and queues.',
      difficulty: 'advanced',
      explanation: 'Microtasks run before macrotasks.',
      codeExample: { language: 'JavaScript', code: 'queueMicrotask(() => {});' },
      followUps: [
        { id: 'fu-1', question: 'What is a microtask?', answer: 'Promise callbacks.' },
        { id: 'fu-empty', question: '', answer: 'Dropped' },
      ],
    },
  ];

  const normalized = normalizeInterviewQuestions(input);
  assert.equal(normalized.length, 3);
  assert.equal(normalized[0].id, 'q-1');
  assert.equal(normalized[0].question, 'What is closure?');
  assert.equal(normalized[0].answer, 'A function with lexical scope.');
  assert.equal(normalized[0].difficulty, 'basic');

  assert.equal(normalized[1].id, 'q-1-2');
  assert.equal(normalized[1].difficulty, 'basic');

  assert.equal(normalized[2].id, 'q-full');
  assert.equal(normalized[2].codeExample?.language, 'javascript');
  assert.equal(normalized[2].followUps?.length, 1);
  assert.equal(normalized[2].followUps?.[0].id, 'fu-1');
});

test('validateNeuralInterviewQuestions rejects empty questions, answers, and empty follow-ups', () => {
  const invalid = validateNeuralInterviewQuestions([
    {
      id: 'q1',
      question: '   ',
      answer: '',
      followUps: [{ id: 'f1', question: '', answer: 'ans' }],
    },
  ]);
  assert.equal(invalid.isValid, false);
  assert.ok(invalid.errorsById.q1?.question);
  assert.ok(invalid.errorsById.q1?.answer);
  assert.ok(invalid.errorsById.q1?.followUps?.f1?.question);

  const valid = validateNeuralInterviewQuestions([
    { id: 'q1', question: 'What is Big O?', answer: 'Asymptotic upper bound.' },
  ]);
  assert.equal(valid.isValid, true);
  assert.equal(valid.normalized.length, 1);
});

test('neuralInterview block round-trips losslessly through Markdown and preserves block position', () => {
  const questions: NeuralInterviewQuestion[] = [
    {
      id: 'q-space-1',
      question: 'Difference between auxiliary and total space?',
      answer: 'Auxiliary space excludes input; total includes input.',
      difficulty: 'basic',
      explanation: 'In-place algorithms use O(1) auxiliary space.',
      codeExample: { language: 'typescript', code: 'function swap(a: number[]) { /* ... */ }' },
      followUps: [{ id: 'fu-1', question: 'Does recursion use auxiliary space?', answer: 'Yes, call stack.' }],
    },
  ];

  const blocks: ContentBlock[] = [
    { type: 'heading', level: 2, id: 'overview', text: 'Overview' },
    { type: 'paragraph', text: 'Space complexity measures memory usage.' },
    { type: 'neuralInterview', id: 'ni-block-1', questions },
    { type: 'heading', level: 2, id: 'summary', text: 'Summary' },
  ];

  const md = structuredBlocksToMarkdown(blocks);
  assert.ok(md.includes('<NeuralInterview'));

  const reparsed = parseMarkdownToStructuredBlocks(md);
  assert.equal(reparsed.length, 4);
  assert.equal(reparsed[0].type, 'heading');
  assert.equal(reparsed[1].type, 'paragraph');
  assert.equal(reparsed[2].type, 'neuralInterview');
  assert.equal(reparsed[3].type, 'heading');

  if (reparsed[2].type === 'neuralInterview') {
    assert.equal(reparsed[2].id, 'ni-block-1');
    assert.deepEqual(reparsed[2].questions, questions);
  }
});

test('ordinary Interview Questions markdown headings and lists are preserved untouched', () => {
  const md = `## Interview Questions\n\n1. What is a closure?\n2. What is hoisting?`;
  const blocks = parseMarkdownToStructuredBlocks(md);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'list');
  assert.equal(extractNeuralInterviewBlocks(blocks).length, 0);
});

test('Markdown edit/replace/remove helpers preserve surrounding content and IDs', () => {
  const q1: NeuralInterviewQuestion = { id: 'id-1', question: 'Q1?', answer: 'A1.' };
  const q2: NeuralInterviewQuestion = { id: 'id-2', question: 'Q2?', answer: 'A2.' };
  const md = `# Intro\n\n${formatNeuralInterviewMarkdown([q1])}\n\n## Outro`;

  const extracted = extractNeuralInterviewFromMarkdown(md);
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].questions[0].id, 'id-1');

  const replaced = replaceNeuralInterviewInMarkdown(md, 0, [q1, q2]);
  const extractedAfterReplace = extractNeuralInterviewFromMarkdown(replaced);
  assert.equal(extractedAfterReplace[0].questions.length, 2);
  assert.ok(replaced.includes('# Intro'));
  assert.ok(replaced.includes('## Outro'));

  const removed = removeNeuralInterviewInMarkdown(replaced, 0);
  assert.equal(extractNeuralInterviewFromMarkdown(removed).length, 0);
  assert.ok(removed.includes('# Intro'));
  assert.ok(removed.includes('## Outro'));
});

test('buildContentTocFromBlocks includes multiple neuralInterview blocks with unique anchor IDs', () => {
  const blocks: ContentBlock[] = [
    { type: 'heading', level: 2, id: 'intro', text: 'Intro' },
    {
      type: 'neuralInterview',
      questions: [{ id: 'q1', question: 'Q1', answer: 'A1' }],
    },
    {
      type: 'neuralInterview',
      questions: [{ id: 'q2', question: 'Q2', answer: 'A2' }],
    },
  ];
  const toc = buildContentTocFromBlocks(blocks);
  assert.deepEqual(
    toc.map((t) => t.id),
    ['intro', 'neural-interview', 'neural-interview-2']
  );
});

test('aggregateInterviewQuestions, filtering, grouping, and metrics work across notes and exclude archived/duplicates', () => {
  const note1 = makeNote({
    id: 'n1',
    slug: 'closures',
    title: 'JavaScript Closures',
    category: 'javascript',
    contentBlocks: [
      {
        type: 'neuralInterview',
        questions: [
          { id: 'q1', question: 'What is a closure?', answer: 'Lexical scope.', difficulty: 'basic' },
          { id: 'q2', question: 'What is a closure?', answer: 'Duplicate text, distinct question.', difficulty: 'advanced' },
        ],
      },
    ],
  });

  const note2 = makeNote({
    id: 'n2',
    slug: 'caching',
    title: 'Caching Strategies',
    category: 'system-design',
    contentBlocks: [
      {
        type: 'neuralInterview',
        questions: [{ id: 'q3', question: 'Write-through vs write-back?', answer: 'Sync vs async.' }],
      },
    ],
  });

  const archivedNote = makeNote({
    id: 'n3',
    slug: 'archived',
    title: 'Archived Note',
    category: 'javascript',
    meta: {
      id: 'n3',
      slug: 'archived',
      title: 'Archived Note',
      category: 'javascript',
      description: '',
      tags: [],
      readingTime: 1,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
      source: 'user',
      isArchived: true,
    },
    contentBlocks: [
      {
        type: 'neuralInterview',
        questions: [{ id: 'q4', question: 'Should be excluded?', answer: 'Yes.' }],
      },
    ],
  });

  // Pass note1 twice to verify duplicate note ID protection
  const aggregated = aggregateInterviewQuestions([note1, note1, note2, archivedNote]);
  assert.equal(aggregated.length, 3);

  const metrics = computeInterviewMetrics(aggregated);
  assert.deepEqual(metrics, {
    totalQuestions: 3,
    uniqueTopics: 2,
    representedCategories: 2,
  });

  // Legacy questions without difficulty resolve to 'basic' and are included in Basic filter
  const basicFiltered = filterInterviewQuestions(aggregated, { difficulty: 'basic' });
  assert.equal(basicFiltered.length, 2);
  assert.deepEqual(
    basicFiltered.map((item) => item.question.id),
    ['q1', 'q3']
  );
  assert.equal(basicFiltered[1].question.difficulty, 'basic');

  // Filter by search query matching note title
  const byTitle = filterInterviewQuestions(aggregated, { query: 'Caching' });
  assert.equal(byTitle.length, 1);
  assert.equal(byTitle[0].noteId, 'n2');

  // Group by note
  const groups = groupInterviewQuestionsByNote(aggregated);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].questions.length, 2);
  assert.equal(groups[1].questions.length, 1);
});

test('buildMockInterviewSequence randomizes without repetition, bounds count, and does not mutate source', () => {
  const note = makeNote({
    id: 'n1',
    slug: 'hooks',
    title: 'React Hooks',
    category: 'react',
    contentBlocks: [
      {
        type: 'neuralInterview',
        questions: [
          { id: 'q1', question: 'Q1', answer: 'A1' },
          { id: 'q2', question: 'Q2', answer: 'A2' },
          { id: 'q3', question: 'Q3', answer: 'A3' },
          { id: 'q4', question: 'Q4', answer: 'A4' },
        ],
      },
    ],
  });

  const source = aggregateInterviewQuestions([note]);
  const originalIds = source.map((s) => s.compositeId);

  const seq = buildMockInterviewSequence(source, 2, () => 0.5);
  assert.equal(seq.length, 2);
  assert.equal(new Set(seq.map((s) => s.compositeId)).size, 2);
  // Source order untouched
  assert.deepEqual(source.map((s) => s.compositeId), originalIds);

  // Bounded when requestedCount exceeds available
  const bounded = buildMockInterviewSequence(source, 100);
  assert.equal(bounded.length, 4);
  assert.equal(new Set(bounded.map((s) => s.compositeId)).size, 4);
});

test('normalizeNeuralInterviewBlock safely drops invalid blocks and empty questions', () => {
  assert.equal(normalizeNeuralInterviewBlock(null), null);
  assert.equal(normalizeNeuralInterviewBlock({ type: 'paragraph', text: 'hi' }), null);
  assert.equal(normalizeNeuralInterviewBlock({ type: 'neuralInterview', questions: [] }), null);
});

test('INTERVIEW_CODE_LANGUAGE_OPTIONS maps formatted labels to internal values', () => {
  const byValue = new Map(INTERVIEW_CODE_LANGUAGE_OPTIONS.map((opt) => [opt.value, opt.label]));
  assert.equal(byValue.get('typescript'), 'TypeScript');
  assert.equal(byValue.get('javascript'), 'JavaScript');
  assert.equal(byValue.get('python'), 'Python');
  assert.equal(byValue.get('cpp'), 'C++');
  assert.equal(byValue.get('sql'), 'SQL');
});

test('appendQuestionToNoteMarkdown appends to the targeted block among multiple blocks and preserves IDs', () => {
  const b1q1: NeuralInterviewQuestion = { id: 'b1-q1', question: 'Block 1 Q1', answer: 'Block 1 A1' };
  const b2q1: NeuralInterviewQuestion = { id: 'b2-q1', question: 'Block 2 Q1', answer: 'Block 2 A1' };
  const newQ: NeuralInterviewQuestion = {
    id: 'b2-q2',
    question: 'Block 2 Q2',
    answer: 'Block 2 A2',
    difficulty: 'intermediate',
  };

  const md = [
    '## Section A',
    formatNeuralInterviewMarkdown([b1q1], 'block-alpha'),
    '## Section B',
    formatNeuralInterviewMarkdown([b2q1], 'block-beta'),
  ].join('\n\n');

  const note = makeNote({
    id: 'note-multi',
    slug: 'multi-interview',
    title: 'Multi Interview',
    category: 'javascript',
    content: md,
    contentBlocks: parseMarkdownToStructuredBlocks(md),
  });

  // Target second block by blockId
  const resById = appendQuestionToNoteMarkdown(note, { blockId: 'block-beta' }, newQ);
  assert.equal(resById.targetIndex, 1);
  assert.equal(resById.updatedQuestions.length, 2);
  assert.equal(resById.updatedQuestions[0].id, 'b2-q1');
  assert.equal(resById.updatedQuestions[1].id, 'b2-q2');

  const reparsed = parseMarkdownToStructuredBlocks(resById.updatedMarkdown);
  const interviewBlocks = extractNeuralInterviewBlocks(reparsed);
  assert.equal(interviewBlocks.length, 2);
  // First block untouched
  assert.equal(interviewBlocks[0].questions.length, 1);
  assert.equal(interviewBlocks[0].questions[0].id, 'b1-q1');
  // Second block updated
  assert.equal(interviewBlocks[1].questions.length, 2);
  assert.equal(interviewBlocks[1].questions[1].question, 'Block 2 Q2');

  // Target first block by blockIndex
  const resByIdx = appendQuestionToNoteMarkdown(note, { blockIndex: 0 }, {
    id: 'b1-q2',
    question: 'Block 1 Q2',
    answer: 'Block 1 A2',
  });
  assert.equal(resByIdx.targetIndex, 0);
  assert.equal(resByIdx.updatedQuestions.length, 2);

  // Centralized aggregation reflects appended question immediately
  const updatedNote = makeNote({
    id: 'note-multi',
    slug: 'multi-interview',
    title: 'Multi Interview',
    category: 'javascript',
    content: resById.updatedMarkdown,
    contentBlocks: reparsed,
  });
  const aggregated = aggregateInterviewQuestions([updatedNote]);
  assert.equal(aggregated.length, 3);
  assert.ok(aggregated.some((item) => item.questionId === 'b2-q2'));
});

test('appendQuestionToNoteMarkdown throws when no Neural Interview block exists', () => {
  const note = makeNote({
    id: 'n-empty',
    slug: 'no-interview',
    title: 'No Interview',
    category: 'javascript',
    content: '## Just prose',
  });
  assert.throws(
    () =>
      appendQuestionToNoteMarkdown(
        note,
        { blockIndex: 0 },
        { id: 'q1', question: 'Q', answer: 'A' }
      ),
    /could not be found/i
  );
});

test('questionIndexInBlock preserves original source block numbering even when filtered', () => {
  const note = makeNote({
    id: 'n-order',
    slug: 'order-test',
    title: 'Order Test',
    category: 'javascript',
    contentBlocks: [
      {
        type: 'neuralInterview',
        questions: [
          { id: 'q1', question: 'First basic', answer: 'A1', difficulty: 'basic' },
          { id: 'q2', question: 'Second intermediate', answer: 'A2', difficulty: 'intermediate' },
          { id: 'q3', question: 'Third advanced', answer: 'A3', difficulty: 'advanced' },
        ],
      },
    ],
  });

  const all = aggregateInterviewQuestions([note]);
  assert.deepEqual(
    all.map((item) => item.questionIndexInBlock),
    [1, 2, 3]
  );

  const onlyAdvanced = filterInterviewQuestions(all, { difficulty: 'advanced' });
  assert.equal(onlyAdvanced.length, 1);
  assert.equal(onlyAdvanced[0].questionIndexInBlock, 3);
});

test('updateQuestionInNoteMarkdown updates only the targeted question, preserves IDs/order/prose, and round-trips', () => {
  const q1: NeuralInterviewQuestion = {
    id: 'q-dup-1',
    question: 'What is closure?',
    answer: 'Original answer 1',
    difficulty: 'basic',
  };
  const q2: NeuralInterviewQuestion = {
    id: 'q-dup-2',
    question: 'What is closure?', // Identical question text to q1
    answer: 'Original answer 2',
    difficulty: 'intermediate',
    explanation: 'Original explanation',
    codeExample: { language: 'javascript', code: 'const fn = () => 1;' },
    followUps: [{ id: 'fu-1', question: 'Follow up?', answer: 'Original FU' }],
  };
  const b2q1: NeuralInterviewQuestion = {
    id: 'b2-q1',
    question: 'Block 2 question',
    answer: 'Block 2 answer',
  };

  const md = [
    '# Intro Heading',
    'Preserved intro paragraph.',
    formatNeuralInterviewMarkdown([q1, q2], 'block-1'),
    '## Middle Heading',
    formatNeuralInterviewMarkdown([b2q1], 'block-2'),
    'Preserved outro paragraph.',
  ].join('\n\n');

  const note = makeNote({
    id: 'note-edit',
    slug: 'edit-test',
    title: 'Edit Test',
    category: 'javascript',
    content: md,
    contentBlocks: parseMarkdownToStructuredBlocks(md),
  });

  // Update q2 (the second question with identical text)
  const { updatedMarkdown, updatedQuestions, targetIndex } = updateQuestionInNoteMarkdown(
    note,
    { blockId: 'block-1', questionId: 'q-dup-2' },
    {
      id: 'ignored-different-id',
      question: 'What is lexical closure?',
      answer: 'Updated answer 2',
      difficulty: 'advanced',
      explanation: 'Updated explanation',
      codeExample: { language: 'typescript', code: 'const fn = (): number => 2;' },
      followUps: [{ id: 'fu-1', question: 'Updated follow up?', answer: 'Updated FU' }],
    }
  );

  assert.equal(targetIndex, 0);
  assert.equal(updatedQuestions.length, 2);
  // Ordering and IDs preserved
  assert.equal(updatedQuestions[0].id, 'q-dup-1');
  assert.equal(updatedQuestions[0].answer, 'Original answer 1');
  assert.equal(updatedQuestions[1].id, 'q-dup-2');
  assert.equal(updatedQuestions[1].question, 'What is lexical closure?');
  assert.equal(updatedQuestions[1].answer, 'Updated answer 2');
  assert.equal(updatedQuestions[1].difficulty, 'advanced');
  assert.equal(updatedQuestions[1].codeExample?.language, 'typescript');
  assert.equal(updatedQuestions[1].followUps?.[0].id, 'fu-1');

  // Markdown round-trip preserves surrounding content and second block
  const reparsed = parseMarkdownToStructuredBlocks(updatedMarkdown);
  const roundTrippedMd = structuredBlocksToMarkdown(reparsed);
  assert.ok(roundTrippedMd.includes('Preserved intro paragraph.'));
  assert.ok(roundTrippedMd.includes('Preserved outro paragraph.'));

  const blocks = extractNeuralInterviewBlocks(reparsed);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].id, 'block-1');
  assert.equal(blocks[0].questions[0].answer, 'Original answer 1');
  assert.equal(blocks[0].questions[1].answer, 'Updated answer 2');
  assert.equal(blocks[1].id, 'block-2');
  assert.equal(blocks[1].questions[0].id, 'b2-q1');
});

test('centralized Study mode aggregation provides blockId and reflects edit and delete immediately', () => {
  const md = formatNeuralInterviewMarkdown(
    [
      { id: 's-q1', question: 'Q1', answer: 'A1', difficulty: 'basic' },
      { id: 's-q2', question: 'Q2', answer: 'A2', difficulty: 'intermediate' },
    ],
    'study-block-1'
  );
  const note = makeNote({
    id: 'builtin-note-1',
    slug: 'canonical-topic',
    title: 'Canonical Topic',
    category: 'javascript',
    meta: { source: 'builtin' } as Note['meta'],
    content: md,
    contentBlocks: parseMarkdownToStructuredBlocks(md),
  });

  const initialAgg = aggregateInterviewQuestions([note]);
  assert.equal(initialAgg.length, 2);
  assert.equal(initialAgg[1].blockId, 'study-block-1');
  assert.equal(computeInterviewMetrics(initialAgg).totalQuestions, 2);

  // Simulate editing from Study mode on a canonical note
  const edited = updateQuestionInNoteMarkdown(
    note,
    {
      blockId: initialAgg[1].blockId,
      blockIndex: initialAgg[1].blockIndex,
      questionId: initialAgg[1].questionId,
    },
    { id: initialAgg[1].questionId, question: 'Q2 Edited', answer: 'A2 Edited', difficulty: 'advanced' }
  );

  const updatedNote = makeNote({
    ...note,
    content: edited.updatedMarkdown,
    contentBlocks: parseMarkdownToStructuredBlocks(edited.updatedMarkdown),
  });
  const afterEditAgg = aggregateInterviewQuestions([updatedNote]);
  assert.equal(afterEditAgg.length, 2);
  assert.equal(afterEditAgg[1].question.question, 'Q2 Edited');
  assert.equal(afterEditAgg[1].question.difficulty, 'advanced');

  // Simulate deleting one question from Study mode
  const deletedOne = removeQuestionFromNoteMarkdown(updatedNote, {
    blockId: afterEditAgg[0].blockId,
    blockIndex: afterEditAgg[0].blockIndex,
    questionId: afterEditAgg[0].questionId,
  });
  assert.equal(deletedOne.removedBlock, false);
  assert.equal(deletedOne.updatedQuestions.length, 1);

  const afterDeleteOneNote = makeNote({
    ...updatedNote,
    content: deletedOne.updatedMarkdown,
    contentBlocks: parseMarkdownToStructuredBlocks(deletedOne.updatedMarkdown),
  });
  const afterDeleteOneAgg = aggregateInterviewQuestions([afterDeleteOneNote]);
  assert.equal(afterDeleteOneAgg.length, 1);
  assert.equal(afterDeleteOneAgg[0].questionId, 's-q2');
  assert.equal(computeInterviewMetrics(afterDeleteOneAgg).totalQuestions, 1);
});

test('removeQuestionFromNoteMarkdown removes empty block when deleting final question and preserves other blocks and prose', () => {
  const md = [
    '# Title',
    'Before block 1.',
    formatNeuralInterviewMarkdown([{ id: 'only-q', question: 'Only Q', answer: 'Only A' }], 'solo-block'),
    'Between blocks.',
    formatNeuralInterviewMarkdown([{ id: 'keep-q', question: 'Keep Q', answer: 'Keep A' }], 'keep-block'),
    'After block 2.',
  ].join('\n\n');

  const note = makeNote({
    id: 'n-final-del',
    slug: 'final-del',
    title: 'Final Del',
    category: 'javascript',
    content: md,
    contentBlocks: parseMarkdownToStructuredBlocks(md),
  });

  const res = removeQuestionFromNoteMarkdown(note, {
    blockId: 'solo-block',
    questionId: 'only-q',
  });

  assert.equal(res.removedBlock, true);
  assert.equal(res.updatedQuestions.length, 0);
  assert.ok(res.updatedMarkdown.includes('Before block 1.'));
  assert.ok(res.updatedMarkdown.includes('Between blocks.'));
  assert.ok(res.updatedMarkdown.includes('After block 2.'));
  assert.ok(!res.updatedMarkdown.includes('solo-block'));

  const reparsed = parseMarkdownToStructuredBlocks(res.updatedMarkdown);
  const remainingBlocks = extractNeuralInterviewBlocks(reparsed);
  assert.equal(remainingBlocks.length, 1);
  assert.equal(remainingBlocks[0].id, 'keep-block');
  assert.equal(remainingBlocks[0].questions[0].id, 'keep-q');

  // Verify centralized metrics drop to 1
  const updatedNote = makeNote({
    ...note,
    content: res.updatedMarkdown,
    contentBlocks: reparsed,
  });
  const agg = aggregateInterviewQuestions([updatedNote]);
  assert.equal(agg.length, 1);
  assert.equal(computeInterviewMetrics(agg).totalQuestions, 1);
});

test('updateQuestionInNoteMarkdown and removeQuestionFromNoteMarkdown reject concurrent/missing blocks or questions', () => {
  const md = formatNeuralInterviewMarkdown(
    [{ id: 'q-present', question: 'Present?', answer: 'Yes' }],
    'block-present'
  );
  const note = makeNote({
    id: 'n-concurrent',
    slug: 'concurrent',
    title: 'Concurrent',
    category: 'javascript',
    content: md,
    contentBlocks: parseMarkdownToStructuredBlocks(md),
  });

  // Missing question ID (e.g. deleted on another device)
  assert.throws(
    () =>
      updateQuestionInNoteMarkdown(
        note,
        { blockId: 'block-present', questionId: 'q-deleted-remotely' },
        { id: 'q-deleted-remotely', question: 'New', answer: 'Ans' }
      ),
    /could not be found/i
  );

  assert.throws(
    () =>
      removeQuestionFromNoteMarkdown(note, {
        blockId: 'block-present',
        questionId: 'q-deleted-remotely',
      }),
    /could not be found/i
  );

  // Missing block ID (e.g. block removed on another device)
  assert.throws(
    () =>
      removeQuestionFromNoteMarkdown(note, {
        blockId: 'block-deleted-remotely',
        blockIndex: 0,
        questionId: 'q-present',
      }),
    /could not be found/i
  );
});

test('canManageNoteInterviewQuestions enforces editable, non-archived, non-preview, authorized rules', () => {
  const activeNote = makeNote({
    id: 'n-active',
    slug: 'active',
    title: 'Active',
    category: 'javascript',
  });
  const archivedNote = makeNote({
    id: 'n-arch',
    slug: 'archived',
    title: 'Archived',
    category: 'javascript',
    meta: { isArchived: true } as Note['meta'],
  });

  assert.equal(canManageNoteInterviewQuestions(activeNote, { isAuthorized: true, isPreview: false }), true);
  assert.equal(canManageNoteInterviewQuestions(activeNote, { isAuthorized: false, isPreview: false }), false);
  assert.equal(canManageNoteInterviewQuestions(activeNote, { isAuthorized: true, isPreview: true }), false);
  assert.equal(canManageNoteInterviewQuestions(archivedNote, { isAuthorized: true, isPreview: false }), false);
  assert.equal(canManageNoteInterviewQuestions(undefined, { isAuthorized: true, isPreview: false }), false);
});

test('legacy questions without difficulty normalize to basic across markdown, aggregation, and persistence without overwriting valid difficulties', () => {
  const legacyMd = `<NeuralInterview id="legacy-block" questions={${JSON.stringify([
    { id: 'leg-1', question: 'Legacy no difficulty', answer: 'Legacy answer' },
    { id: 'leg-2', question: 'Existing intermediate', answer: 'Int answer', difficulty: 'intermediate' },
    { id: 'leg-3', question: 'Existing advanced', answer: 'Adv answer', difficulty: 'advanced' },
  ])}} />`;

  const parsedBlocks = parseMarkdownToStructuredBlocks(legacyMd);
  const interviewBlocks = extractNeuralInterviewBlocks(parsedBlocks);
  assert.equal(interviewBlocks.length, 1);
  assert.equal(interviewBlocks[0].questions[0].difficulty, 'basic');
  assert.equal(interviewBlocks[0].questions[1].difficulty, 'intermediate');
  assert.equal(interviewBlocks[0].questions[2].difficulty, 'advanced');

  const note = makeNote({
    id: 'n-legacy',
    slug: 'legacy-note',
    title: 'Legacy Note',
    category: 'javascript',
    content: legacyMd,
    contentBlocks: parsedBlocks,
  });

  const aggregated = aggregateInterviewQuestions([note]);
  assert.equal(aggregated[0].question.difficulty, 'basic');
  assert.equal(aggregated[1].question.difficulty, 'intermediate');
  assert.equal(aggregated[2].question.difficulty, 'advanced');

  // Filtering by basic includes the normalized legacy question
  const basicOnly = filterInterviewQuestions(aggregated, { difficulty: 'basic' });
  assert.equal(basicOnly.length, 1);
  assert.equal(basicOnly[0].questionId, 'leg-1');

  // Persisting an edit to leg-1 stores normalized 'basic' while preserving leg-2 and leg-3
  const { updatedMarkdown, updatedQuestions } = updateQuestionInNoteMarkdown(
    note,
    { blockId: 'legacy-block', questionId: 'leg-1' },
    { id: 'leg-1', question: 'Legacy edited', answer: 'Updated answer', difficulty: 'basic' }
  );
  assert.equal(updatedQuestions[0].difficulty, 'basic');
  assert.equal(updatedQuestions[1].difficulty, 'intermediate');
  assert.equal(updatedQuestions[2].difficulty, 'advanced');
  assert.ok(updatedMarkdown.includes('"difficulty":"basic"'));
});

test('Markdown formatting in interview questions, answers, explanations, and follow-ups round-trips losslessly', () => {
  const richQuestions: NeuralInterviewQuestion[] = [
    {
      id: 'q-md-1',
      question: "How does `Array.prototype.sort()` achieve `O(n log n)` with `'const'` comparator?",
      answer: [
        "**Timsort** combines **Merge Sort** and *Insertion Sort*.",
        '',
        'Key metrics:',
        '- Time complexity: `O(n log n)` average and worst case',
        '- Space complexity: `O(n)` auxiliary buffer with `count = 0`',
        '',
        'Steps:',
        '1. Partition into runs of size `32`',
        '2. Merge runs with [MDN reference](https://developer.mozilla.org)',
        '',
        '```ts',
        "const nums = [3, 1, 2];",
        "nums.sort((a, b) => a - b);",
        '```',
      ].join('\n'),
      difficulty: 'intermediate',
      explanation:
        "Use `'const'` for immutable bindings; `{key: value}` objects are compared via `a.val - b.val`.",
      followUps: [
        {
          id: 'fu-md-1',
          question: 'What is the **best-case** complexity for `almostSorted`?',
          answer: 'It drops to `O(n)` because existing runs are detected in a single pass.\nLine break preserved.',
        },
      ],
    },
  ];

  const md = `# Sorting\n\n${formatNeuralInterviewMarkdown(richQuestions, 'ni-md')}\n`;
  const extracted = extractNeuralInterviewFromMarkdown(md);
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0].id, 'ni-md');
  assert.deepEqual(extracted[0].questions, richQuestions);

  // Full structured block round-trip (parseMarkdownToStructuredBlocks -> structuredBlocksToMarkdown)
  const blocks = parseMarkdownToStructuredBlocks(md);
  const interviewBlock = blocks.find((b) => b.type === 'neuralInterview');
  assert.ok(interviewBlock, 'parseMarkdownToStructuredBlocks must preserve neuralInterview block');
  if (interviewBlock && interviewBlock.type === 'neuralInterview') {
    assert.deepEqual(interviewBlock.questions, richQuestions);
  }

  const reconstructed = structuredBlocksToMarkdown(blocks);
  const reExtracted = extractNeuralInterviewFromMarkdown(reconstructed);
  assert.equal(reExtracted.length, 1);
  assert.deepEqual(reExtracted[0].questions, richQuestions);
});
