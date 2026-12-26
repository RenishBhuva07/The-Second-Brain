import test from 'node:test';
import assert from 'node:assert/strict';
import {
  convertMdxToStructuredNote,
  parseMarkdownToStructuredBlocks,
  scanJsxElement,
  structuredBlocksToMarkdown,
} from '../src/lib/mdxConverter.ts';

test('Regression 1: Lowercase <code> at line start does not cause infinite loop', () => {
  const mdx = `export const meta = {
  slug: 'test-code-loop',
  title: 'Test Code Loop',
  category: 'javascript',
  tags: ['test'],
  readingTime: 1,
  createdAt: '2026-11-29',
  updatedAt: '2026-11-29',
};

## Heading

<code>async/await</code> is built directly on promises.

More text here.
`;

  const start = Date.now();
  const result = convertMdxToStructuredNote(mdx);
  const elapsed = Date.now() - start;

  assert.ok(elapsed < 200, `Expected conversion under 200ms, took ${elapsed}ms`);
  assert.equal(result.slug, 'test-code-loop');
  assert.equal(result.document.blocks.length, 3);
  assert.equal(result.document.blocks[0].type, 'heading');
  assert.equal(result.document.blocks[1].type, 'paragraph');
  assert.match((result.document.blocks[1] as { text: string }).text, /async\/await/);
});

test('Regression 2: JSX boundary detection when string prop contains self-closing JSX and arrows', () => {
  const lines = [
    '<CodeBlock',
    '  language="jsx"',
    '  title="TodoList.jsx"',
    '  showLineNumbers',
    '  code={"// Broken: key={index}\\n{todos.map((todo) => (\\n  <TodoItem key={todo.id} />\\n))}"}',
    '/>',
    'Paragraph after component',
  ];

  const scanned = scanJsxElement(lines, 0);
  assert.ok(scanned);
  assert.equal(scanned.componentName, 'CodeBlock');
  assert.equal(scanned.isSelfClosing, true);
  assert.equal(scanned.endLineIndex, 5); // Must close on line 5, NOT line 4 where <TodoItem ... /> is
});

test('Regression 3: Multiline template literal props with backticks and slashes', () => {
  const lines = [
    '<BeforeAfter',
    '  beforeLabel="Sequential"',
    '  afterLabel="Parallel"',
    '  before={`const user = await fetchUser(); // 200ms\\n// total: 600ms`}',
    '  after={`const [user] = await Promise.all([fetchUser()]);`}',
    '/>',
  ];

  const scanned = scanJsxElement(lines, 0);
  assert.ok(scanned);
  assert.equal(scanned.componentName, 'BeforeAfter');
  assert.equal(scanned.isSelfClosing, true);
  assert.equal(scanned.endLineIndex, 5);
});

test('Regression 4: Component compatibility — Callout "remember", "insight", "success"', () => {
  const mdx = `export const meta = {
  slug: 'test-callouts',
  title: 'Test Callouts',
  category: 'javascript',
  tags: ['test'],
  readingTime: 1,
  createdAt: '2026-11-29',
  updatedAt: '2026-11-29',
};

<Callout type="remember" title="Key Memory">
Do not forget this concept.
</Callout>

<Callout type="insight" title="Deep Thought">
Behind the scenes insight.
</Callout>
`;

  const result = convertMdxToStructuredNote(mdx);
  assert.equal(result.document.blocks.length, 2);
  const callout1 = result.document.blocks[0] as { type: string; variant: string; title: string; content: string };
  assert.equal(callout1.type, 'callout');
  assert.equal(callout1.variant, 'remember');
  assert.equal(callout1.title, 'Key Memory');
  assert.match(callout1.content, /Do not forget/);

  const callout2 = result.document.blocks[1] as { type: string; variant: string; title: string; content: string };
  assert.equal(callout2.type, 'callout');
  assert.equal(callout2.variant, 'insight');
});

test('Regression 5: Component compatibility — Annotation variations', () => {
  const mdx = `export const meta = {
  slug: 'test-annotations',
  title: 'Test Annotations',
  category: 'javascript',
  tags: ['test'],
  readingTime: 1,
  createdAt: '2026-11-29',
  updatedAt: '2026-11-29',
};

<Annotation note="Tooltip explanation note here">
Annotated Term
</Annotation>
`;

  const result = convertMdxToStructuredNote(mdx);
  assert.equal(result.document.blocks.length, 1);
  const annotation = result.document.blocks[0] as { type: string; term: string; note: string };
  assert.equal(annotation.type, 'annotation_block');
  assert.equal(annotation.term, 'Annotated Term');
  assert.equal(annotation.note, 'Tooltip explanation note here');
});

test('Regression 6: Component compatibility — DataTable with headers/rows vs columns/data', () => {
  const mdx = `export const meta = {
  slug: 'test-tables',
  title: 'Test Tables',
  category: 'javascript',
  tags: ['test'],
  readingTime: 1,
  createdAt: '2026-11-29',
  updatedAt: '2026-11-29',
};

<DataTable
  headers={['Col 1', 'Col 2']}
  rows={[
    ['Val A', 'Val B'],
    ['Val C', 'Val D']
  ]}
/>

<DataTable
  columns={[{ key: 'id', label: 'ID' }, { key: 'name', label: 'Name' }]}
  data={[{ id: 1, name: 'Alice' }, { id: 2, name: 'Bob' }]}
/>
`;

  const result = convertMdxToStructuredNote(mdx);
  assert.equal(result.document.blocks.length, 2);

  const table1 = result.document.blocks[0] as { type: string; headers: string[]; rows: string[][] };
  assert.equal(table1.type, 'data_table');
  assert.deepEqual(table1.headers, ['Col 1', 'Col 2']);
  assert.equal(table1.rows.length, 2);

  const table2 = result.document.blocks[1] as { type: string; headers: string[]; rows: (string | number)[][] };
  assert.equal(table2.type, 'data_table');
  assert.deepEqual(table2.headers, ['ID', 'Name']);
  assert.equal(table2.rows.length, 2);
});

test('Regression 7: Unrecognized JSX components are preserved without data loss', () => {
  const mdx = `export const meta = {
  slug: 'test-custom',
  title: 'Test Custom',
  category: 'javascript',
  tags: ['test'],
  readingTime: 1,
  createdAt: '2026-11-29',
  updatedAt: '2026-11-29',
};

<UnknownWidget id="widget-99" active>
Widget Body Content
</UnknownWidget>
`;

  const result = convertMdxToStructuredNote(mdx);
  assert.equal(result.document.blocks.length, 1);
  const custom = result.document.blocks[0] as { type: string; componentName: string; props: Record<string, unknown>; rawContent?: string };
  assert.equal(custom.type, 'custom');
  assert.equal(custom.componentName, 'UnknownWidget');
  assert.equal(custom.props.id, 'widget-99');
  assert.equal(custom.props.active, true);
  assert.match(custom.rawContent || '', /Widget Body Content/);
});

test('Regression 8: Loop invariant guarantees progress on unrecognized or arbitrary lines', () => {
  const mdx = `export const meta = {
  slug: 'test-arbitrary',
  title: 'Test Arbitrary',
  category: 'javascript',
  tags: ['test'],
  readingTime: 1,
  createdAt: '2026-11-29',
  updatedAt: '2026-11-29',
};

<unclosed tag without closing
random text %^&*()
`;

  const start = Date.now();
  const result = convertMdxToStructuredNote(mdx);
  const elapsed = Date.now() - start;

  assert.ok(elapsed < 100, `Expected instant processing, took ${elapsed}ms`);
  assert.ok(result.document.blocks.length >= 1);
});

test('Regression 9: Multiline Callout with lists, <br />, and paragraphs round-trips cleanly', () => {
  const markdown = `<Callout type="important" title="The Problem-Solving Mindset">

Before implementing any sorting algorithm, ask yourself these five questions.

1. What is the **fundamental idea** behind this algorithm?
2. Which **element or position** am I processing?

Line A<br />Line B

Once you understand these answers, you can reconstruct the implementation without memorizing every line of code.

</Callout>`;

  const blocks1 = parseMarkdownToStructuredBlocks(markdown);
  assert.equal(blocks1.length, 1);
  assert.equal(blocks1[0].type, 'callout');

  const roundTripped = structuredBlocksToMarkdown(blocks1);
  const blocks2 = parseMarkdownToStructuredBlocks(roundTripped);
  assert.deepEqual(blocks2, blocks1);
});
