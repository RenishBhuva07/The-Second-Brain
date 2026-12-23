import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChartBlock, type ChartBlockProps } from '../src/components/content/ChartBlock.tsx';
import {
  parseMarkdownToStructuredBlocks,
  structuredBlocksToMarkdown,
} from '../src/lib/mdxConverter.ts';

// Legacy canonical fixtures (copied as isolated test fixtures; canonical MDX files are untouched)
const LEGACY_TIME_COMPLEXITY_FIXTURE: ChartBlockProps = {
  type: 'line',
  title: 'Operations as input grows',
  description:
    'Comparing how many basic operations each complexity class needs as the input size increases.',
  data: [
    { n: 10, constant: 1, log: 3.3, linear: 10, nlogn: 33, quadratic: 100 },
    { n: 50, constant: 1, log: 5.6, linear: 50, nlogn: 282, quadratic: 2500 },
    { n: 100, constant: 1, log: 6.6, linear: 100, nlogn: 664, quadratic: 10000 },
    { n: 200, constant: 1, log: 7.6, linear: 200, nlogn: 1529, quadratic: 40000 },
  ],
  xKey: 'n',
  series: [
    { key: 'constant', label: 'O(1)' },
    { key: 'log', label: 'O(log n)' },
    { key: 'linear', label: 'O(n)' },
    { key: 'nlogn', label: 'O(n log n)' },
    { key: 'quadratic', label: 'O(n²)' },
  ],
  xLabel: 'Input size (n)',
  yLabel: 'Operations',
  note: 'The lines separate dramatically: O(n²) is 400x its starting cost at n=200, while O(log n) has barely moved.',
};

const LEGACY_JS_EVENT_LOOP_FIXTURE: ChartBlockProps = {
  type: 'bar',
  title: 'Illustrative: which queue runs first after a task',
  description:
    'After each macrotask, the runtime drains every microtask before touching the next macrotask. Values show the order the callbacks execute in.',
  data: [
    { name: 'Promise .then', order: 2 },
    { name: 'queueMicrotask', order: 3 },
    { name: 'setTimeout 0ms', order: 4 },
    { name: 'setInterval tick', order: 5 },
  ],
  xKey: 'name',
  series: [{ key: 'order', label: 'Execution order' }],
  yLabel: 'Execution order',
  note: 'Illustrative ordering for one loop turn. The rule that matters: microtasks fully drain after every task.',
};

const LEGACY_NODE_EVENT_LOOP_FIXTURE: ChartBlockProps = {
  type: 'line',
  title: 'Requests served while one call blocks (illustrative)',
  description:
    'A synchronous 2-second call freezes all request handling. Asynchronous I/O keeps serving new requests throughout.',
  data: [
    { second: 0, blocked: 0, async: 40 },
    { second: 1, blocked: 0, async: 42 },
    { second: 2, blocked: 0, async: 41 },
    { second: 3, blocked: 0, async: 43 },
  ],
  xKey: 'second',
  series: [
    { key: 'blocked', label: 'With a blocking call' },
    { key: 'async', label: 'With async I/O' },
  ],
  xLabel: 'Seconds',
  yLabel: 'Requests handled',
  note: 'Illustrative. The point is the shape: a blocking call flattens throughput to zero for its duration.',
};

const LEGACY_FLATLIST_FIXTURE: ChartBlockProps = {
  type: 'bar',
  title: 'Memory by rendering strategy (illustrative)',
  description:
    'Memory footprint of rendering 1,000 simple rows, normalized to the naive approach. FlashList recycles row views, so memory stays roughly flat as the list grows.',
  data: [
    { name: 'map (naive)', memory: 100 },
    { name: 'FlatList', memory: 45 },
    { name: 'FlashList', memory: 20 },
  ],
  xKey: 'name',
  series: [{ key: 'memory', label: 'Relative memory' }],
  yLabel: 'Relative memory',
  note: 'Illustrative comparison to show the shape of the difference, not measured numbers.',
};

test('Legacy compatibility: all 5 chart types render without crashing and without enhanced controls', () => {
  const types: Array<ChartBlockProps['type']> = ['line', 'bar', 'area', 'pie', 'scatter'];
  for (const type of types) {
    const html = renderToStaticMarkup(
      React.createElement(ChartBlock, {
        type,
        title: `Legacy ${type} chart`,
        description: 'Legacy description',
        data: [
          { x: type === 'scatter' ? 1 : 'A', y: 10, z: 20 },
          { x: type === 'scatter' ? 2 : 'B', y: 20, z: 30 },
        ],
        xKey: 'x',
        series: [
          { key: 'y', label: 'Series Y' },
          { key: 'z', label: 'Series Z', color: '#123456' },
        ],
        note: 'Legacy footer note',
      })
    );
    assert.ok(html.includes(`Legacy ${type} chart`), `Missing title for ${type}`);
    assert.ok(html.includes('Legacy description'), `Missing description for ${type}`);
    assert.ok(html.includes('Legacy footer note'), `Missing note for ${type}`);
    // Must not render enhanced scale toggle or interactive legend buttons
    assert.ok(!html.includes('role="radiogroup"'), `Unexpected scale toggle in legacy ${type}`);
    assert.ok(!html.includes('aria-pressed='), `Unexpected interactive legend in legacy ${type}`);
    assert.ok(!html.includes('Reset view'), `Unexpected reset button in legacy ${type}`);
  }
});

test('Legacy compatibility: all four canonical chart fixtures render cleanly without enhanced UI', () => {
  const fixtures = [
    LEGACY_TIME_COMPLEXITY_FIXTURE,
    LEGACY_JS_EVENT_LOOP_FIXTURE,
    LEGACY_NODE_EVENT_LOOP_FIXTURE,
    LEGACY_FLATLIST_FIXTURE,
  ];
  for (const fixture of fixtures) {
    const html = renderToStaticMarkup(React.createElement(ChartBlock, fixture));
    assert.ok(html.includes(fixture.title));
    if (fixture.description) assert.ok(html.includes(fixture.description));
    if (fixture.note) assert.ok(html.includes(fixture.note));
    assert.ok(!html.includes('role="radiogroup"'));
    assert.ok(!html.includes('aria-pressed='));
  }
});

test('Legacy compatibility: negative and zero values render without log fallback warnings', () => {
  const html = renderToStaticMarkup(
    React.createElement(ChartBlock, {
      type: 'line',
      title: 'Temperature delta',
      data: [
        { day: 'Mon', delta: -5 },
        { day: 'Tue', delta: 0 },
        { day: 'Wed', delta: 12 },
      ],
      xKey: 'day',
      series: [{ key: 'delta', label: 'Delta' }],
    })
  );
  assert.ok(html.includes('Temperature delta'));
  assert.ok(!html.includes('Logarithmic scale'));
});

test('Content pipeline: legacy ChartBlock MDX round-trips without injecting defaults', () => {
  const mdx = `<ChartBlock
  type="line"
  title="Operations as input grows"
  data={[
    { n: 10, constant: 1, linear: 10 },
    { n: 50, constant: 1, linear: 50 },
  ]}
  xKey="n"
  series={[{ key: 'constant', label: 'O(1)' }, { key: 'linear', label: 'O(n)' }]}
  xLabel="Input size (n)"
  yLabel="Operations"
/>`;

  const blocks = parseMarkdownToStructuredBlocks(mdx);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'custom');
  if (blocks[0].type === 'custom') {
    assert.equal(blocks[0].componentName, 'ChartBlock');
    assert.equal(blocks[0].props.yScale, undefined);
    assert.equal(blocks[0].props.xScale, undefined);
    assert.equal(blocks[0].props.interactiveLegend, undefined);
    assert.equal(blocks[0].props.showScaleToggle, undefined);
    assert.equal(blocks[0].props.valueFormat, undefined);
    assert.equal(blocks[0].props.showDots, undefined);
  }

  const serialized = structuredBlocksToMarkdown(blocks);
  assert.ok(!serialized.includes('yScale'));
  assert.ok(!serialized.includes('xScale'));
  assert.ok(!serialized.includes('interactiveLegend'));
  assert.ok(!serialized.includes('showScaleToggle'));
  assert.ok(!serialized.includes('valueFormat'));
  assert.ok(!serialized.includes('showDots'));

  const reparsed = parseMarkdownToStructuredBlocks(serialized);
  assert.deepEqual(reparsed, blocks);
});
