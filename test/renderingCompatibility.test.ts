import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { convertMdxToStructuredNote } from '../src/lib/mdxConverter.ts';
import { StructuredContentRenderer } from '../src/components/content/StructuredContentRenderer.tsx';
import type { ContentBlock } from '../src/types/structuredContent.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const contentDir = path.join(rootDir, 'src/content');

function walk(dir: string): string[] {
  let results: string[] = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const full = path.join(dir, file);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      results = results.concat(walk(full));
    } else if (full.endsWith('.mdx')) {
      results.push(full);
    }
  }
  return results;
}

test('1. Rendering Compatibility: Formula blocks render valid KaTeX markup', () => {
  const formulaBlock: ContentBlock = {
    type: 'formula',
    formula: 'T(n) = O(n \\log n)',
    displayMode: 'block',
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [formulaBlock] })
  );

  assert.ok(html.length > 0, 'HTML output should not be empty');
  assert.ok(html.includes('katex') || html.includes('math'), 'Should render KaTeX markup');
  assert.ok(html.includes('figure'), 'Display mode formula should be wrapped in figure');
});

test('2. Rendering Compatibility: Callouts render appropriate tone and title', () => {
  const calloutBlock: ContentBlock = {
    type: 'callout',
    variant: 'warning',
    title: 'Watch out for loops',
    content: 'An unbounded loop can cause **catastrophic** thread blocking.',
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [calloutBlock] })
  );

  assert.ok(html.includes('Watch out for loops'), 'Title must be present');
  assert.ok(html.includes('catastrophic'), 'Content must be present');
  assert.ok(html.includes('role="note"'), 'Callout must have role="note"');
  assert.ok(html.includes('border-warning'), 'Must apply warning variant styling');
});

test('3. Rendering Compatibility: Comparison tables and Data tables render valid table markup', () => {
  const dataTableBlock: ContentBlock = {
    type: 'data_table',
    headers: ['Algorithm', 'Time', 'Space'],
    rows: [
      ['Quick Sort', 'O(n log n)', 'O(log n)'],
      ['Merge Sort', 'O(n log n)', 'O(n)'],
    ],
    caption: 'Sorting Complexities',
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [dataTableBlock] })
  );

  assert.ok(html.includes('<table'), 'Table tag must be present');
  assert.ok(html.includes('Quick Sort'), 'Table data row must be present');
  assert.ok(html.includes('O(n log n)'), 'Cell data must be present');
  assert.ok(html.includes('Sorting Complexities'), 'Caption must be present');
});

test('4. Rendering Compatibility: Code blocks highlight syntax and render titles', () => {
  const codeBlock: ContentBlock = {
    type: 'code_block',
    language: 'typescript',
    code: 'function hello(name: string): string {\n  return `Hello, ${name}`;\n}',
    filename: 'example.ts',
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [codeBlock] })
  );

  assert.ok(html.includes('example.ts'), 'Filename title must be present');
  assert.ok(html.includes('function'), 'Code content must be present');
  assert.ok(html.includes('language-typescript') || html.includes('code'), 'Code tag or class must be present');
});

test('5. Rendering Compatibility: Mermaid blocks render figure container', () => {
  const mermaidBlock: ContentBlock = {
    type: 'mermaid',
    diagram: 'graph TD;\n  A-->B;\n  B-->C;',
    caption: 'Architecture Flow',
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [mermaidBlock] })
  );

  assert.ok(html.includes('<figure'), 'Mermaid block should render a figure');
  assert.ok(html.includes('Drawing diagram') || html.includes('svg'), 'Should include diagram drawing state');
});

test('6. Rendering Compatibility: Key takeaways and Step guides render structured lists', () => {
  const takeawaysBlock: ContentBlock = {
    type: 'key_takeaways',
    items: ['Always measure before optimizing', 'Hermes bytecode speeds up cold start'],
  };

  const stepBlock: ContentBlock = {
    type: 'step_guide',
    steps: [
      { title: 'Step 1: Install', description: 'Run npm install' },
      { title: 'Step 2: Build', description: 'Run npm run build' },
    ],
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [takeawaysBlock, stepBlock] })
  );

  assert.ok(html.includes('Always measure before optimizing'), 'Takeaway item must be present');
  assert.ok(html.includes('Step 1: Install'), 'Step title must be present');
  assert.ok(html.includes('Run npm install'), 'Step description must be present');
});

test('7. Rendering Compatibility: Annotations, Concept cards and Before/After blocks render smoothly', () => {
  const annotationBlock: ContentBlock = {
    type: 'annotation_block',
    term: 'Reconciliation',
    note: 'The algorithm React uses to diff one tree with another.',
  };

  const beforeAfterBlock: ContentBlock = {
    type: 'before_after',
    before: { code: 'const a = 1;', label: 'Bad' },
    after: { code: 'const a: number = 1;', label: 'Good' },
  };

  const conceptBlock: ContentBlock = {
    type: 'concept_card',
    title: 'Pure Functions',
    content: 'Functions that return the same output given the same input.',
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, {
      blocks: [annotationBlock, beforeAfterBlock, conceptBlock],
    })
  );

  assert.ok(html.includes('Reconciliation'), 'Annotation term present');
  assert.ok(html.includes('diff one tree with another'), 'Annotation note present');
  assert.ok(html.includes('Pure Functions'), 'Concept title present');
  assert.ok(html.includes('Bad') && html.includes('Good'), 'BeforeAfter labels present');
});

test('8. End-to-End Rendering Compatibility across all 27 Canonical Notes without MDX compilation', () => {
  const mdxFiles = walk(contentDir).sort();
  assert.equal(mdxFiles.length, 27, 'Must have exactly 27 canonical MDX files');

  let renderedCount = 0;
  let totalBlocksRendered = 0;

  for (const file of mdxFiles) {
    const raw = fs.readFileSync(file, 'utf8');
    const note = convertMdxToStructuredNote(raw, file);

    const html = renderToStaticMarkup(
      React.createElement(StructuredContentRenderer, { blocks: note.document.blocks })
    );

    assert.ok(html.length > 100, `Rendered HTML for ${note.slug} should be substantial`);
    renderedCount++;
    totalBlocksRendered += note.document.blocks.length;
  }

  assert.equal(renderedCount, 27, 'All 27 notes rendered successfully');
  assert.equal(totalBlocksRendered, 377, 'All 377 structured blocks rendered successfully');
});

test('9. Regression: Inline HTML tags are formatted rather than displayed as literal text', () => {
  const paragraphBlock: ContentBlock = {
    type: 'paragraph',
    text: 'Check <code>var</code>, <code>===</code>, <code>null === undefined</code>, <em>variables</em>, and <em>join</em>.',
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [paragraphBlock] })
  );

  assert.ok(!html.includes('&lt;code&gt;var&lt;/code&gt;'), 'Must not display <code> as literal text');
  assert.ok(!html.includes('&lt;em&gt;variables&lt;/em&gt;'), 'Must not display <em> as literal text');
  assert.ok(html.includes('<code'), 'Must render real <code> HTML tag');
  assert.ok(html.includes('<em'), 'Must render real <em> HTML tag');
  assert.ok(html.includes('null === undefined'), 'Inline code content must match');
});

test('10. Regression: Multiline code blocks preserve newlines, blank lines, and indentation', () => {
  const code = 'function makeCounter() {\n  let count = 0;\n\n  return function increment() {\n    count += 1;\n    return count;\n  };\n}';
  const codeBlock: ContentBlock = {
    type: 'code_block',
    language: 'javascript',
    filename: 'counter.js',
    code,
    highlightLines: [2],
    annotations: { 2: 'count lives in the outer scope' },
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [codeBlock] })
  );

  // Line numbers should be rendered for each line (8 lines in total)
  assert.ok(html.includes('>1</span>'), 'Line 1 must be numbered');
  assert.ok(html.includes('>2</span>'), 'Line 2 must be numbered');
  assert.ok(html.includes('>8</span>'), 'Line 8 must be numbered');
  assert.ok(html.includes('counter.js'), 'Filename must be displayed in header');
  assert.ok(html.includes('Line 2'), 'Line annotation 2 must be rendered');
  assert.ok(html.includes('count lives in the outer scope'), 'Annotation note must be rendered');
  assert.ok(!html.includes('\\n'), 'Literal \\n characters must not appear in rendered code');
});

test('11. Regression: Intentional escape sequences and regular expressions are preserved', () => {
  const rawJsxCode = 'const regex = /\\n/;\nconst message = "hello\\nworld";';
  const codeBlock: ContentBlock = {
    type: 'code_block',
    language: 'javascript',
    filename: 'escapes.js',
    code: rawJsxCode,
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [codeBlock] })
  );

  assert.ok(html.includes('regex'), 'Must contain regex');
  assert.ok(html.includes('escapes.js'), 'Must contain filename');
});

test('12. Regression: Nested code blocks inside annotations are parsed and rendered', () => {
  const annotationBlock: ContentBlock = {
    type: 'annotation_block',
    term: 'Sometimes you want a remount.\n\n<CodeBlock language="jsx" title="ResetOnUser.tsx" showLineNumbers code={"<UserProfile key={userId} userId={userId} />"} />',
    note: 'A key change is the cleanest way to force a full reset of a subtree.',
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [annotationBlock] })
  );

  assert.ok(html.includes('Sometimes you want a remount.'), 'Annotated text must be rendered');
  assert.ok(html.includes('A key change is the cleanest way to force a full reset of a subtree.'), 'Tooltip note must be present');
  assert.ok(!html.includes('&lt;CodeBlock'), 'Must NOT display raw <CodeBlock> tag text');
  assert.ok(html.includes('ResetOnUser.tsx'), 'Nested code block title must be rendered');
  assert.ok(html.includes('UserProfile'), 'Nested code block code must be rendered');
  assert.ok(html.includes('/>'), 'JSX closing tag in code block must not be truncated');
});

test('13. Regression: Side-by-side BeforeAfter comparison blocks have proper horizontal padding and responsive layout', () => {
  const beforeAfterBlock: ContentBlock = {
    type: 'before_after',
    before: 'const a = 1;',
    after: 'const a = 2;',
    beforeLabel: 'Sequential',
    afterLabel: 'Parallel',
    language: 'javascript',
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [beforeAfterBlock] })
  );

  assert.ok(html.includes('Sequential') && html.includes('Parallel'), 'Labels must be rendered');
  assert.ok(html.includes('px-4 sm:px-5'), 'Code span without line numbers must have horizontal padding');
  assert.ok(html.includes('lg:grid-cols-2'), 'Grid must be responsive');
});

test('14. Regression: Safe HTML entities, JSX curly escaping, and unknown tag handling', () => {
  const paragraphBlock: ContentBlock = {
    type: 'paragraph',
    text: 'Compare <code>{a: 1} === {a: 1}</code>, generic Box<T>, &lt;div&gt; to &lt;section&gt;, and &gt;= comparator.',
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [paragraphBlock] })
  );

  assert.ok(html.includes('{a: 1} === {a: 1}'), 'Curlys inside code must be rendered');
  assert.ok(html.includes('Box&lt;T&gt;') || html.includes('Box<T>'), 'Generics Box<T> must not be stripped or dropped');
  assert.ok(html.includes('&gt;='), 'Entity &gt;= must be decoded to >=');
});

test('15. Regression: Syntax highlighting graceful fallback for unknown language', () => {
  const codeBlock: ContentBlock = {
    type: 'code_block',
    language: 'unknown_obscure_lang',
    code: 'foo bar baz <custom_tag>',
    filename: 'test.unknown',
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [codeBlock] })
  );

  assert.ok(html.includes('test.unknown'), 'Filename title must be displayed');
  assert.ok(html.includes('foo bar baz &lt;custom_tag&gt;'), 'Code must be escaped and safely rendered');
});
