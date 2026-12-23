import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  analyzeLogScale,
  ENHANCED_PALETTE,
  formatChartNumber,
  formatTooltipNumber,
  LEGACY_PALETTE,
  prepareChartData,
  resolveSeriesColor,
  resolveSeriesDashArray,
} from '../src/components/content/chart/chartUtils.ts';
import { ChartScaleToggle } from '../src/components/content/chart/ChartScaleToggle.tsx';
import { ChartTooltip } from '../src/components/content/chart/ChartTooltip.tsx';
import { ChartBlock, type ChartBlockProps } from '../src/components/content/ChartBlock.tsx';
import {
  parseMarkdownToStructuredBlocks,
  structuredBlocksToMarkdown,
} from '../src/lib/mdxConverter.ts';

function factorial(n: number): number {
  let result = 1;
  for (let i = 2; i <= n; i++) {
    result *= i;
  }
  return result;
}

const TIME_COMPLEXITY_SERIES = [
  { key: 'constant', label: 'O(1)' },
  { key: 'log', label: 'O(log n)' },
  { key: 'logSquared', label: 'O(log² n)' },
  { key: 'sqrt', label: 'O(√n)' },
  { key: 'linear', label: 'O(n)' },
  { key: 'nlogn', label: 'O(n log n)' },
  { key: 'quadratic', label: 'O(n²)' },
  { key: 'cubic', label: 'O(n³)' },
  { key: 'exponential', label: 'O(2ⁿ)' },
  { key: 'factorial', label: 'O(n!)' },
];

const TIME_COMPLEXITY_DATA = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => ({
  n,
  constant: 1,
  log: Math.log2(n),
  logSquared: Math.log2(n) ** 2,
  sqrt: Math.sqrt(n),
  linear: n,
  nlogn: n * Math.log2(n),
  quadratic: n ** 2,
  cubic: n ** 3,
  exponential: 2 ** n,
  factorial: factorial(n),
}));

const TIME_COMPLEXITY_FIXTURE: ChartBlockProps = {
  type: 'line',
  title: 'Time Complexity Growth',
  description:
    'Explore how ten common time complexities grow as the input size increases. Toggle individual curves and switch between linear and logarithmic scales to compare their growth patterns.',
  data: TIME_COMPLEXITY_DATA,
  xKey: 'n',
  series: TIME_COMPLEXITY_SERIES,
  xLabel: 'Input size (n)',
  yLabel: 'Growth value',
  yScale: 'log',
  xScale: 'numeric',
  interactiveLegend: true,
  showScaleToggle: true,
  valueFormat: 'compact',
  showDots: false,
  seriesStyle: 'distinct',
};

// ============================================================
// SCALE AND DOMAIN TESTS
// ============================================================

test('Scale & Domain: valid positive logarithmic dataset produces finite positive domain and ticks', () => {
  const analysis = analyzeLogScale(TIME_COMPLEXITY_DATA, TIME_COMPLEXITY_SERIES, 'line');
  assert.equal(analysis.isCompatible, true);
  assert.ok(analysis.domain);
  assert.equal(analysis.domain[0], 1);
  assert.equal(analysis.domain[1], 1e9);
  assert.ok(analysis.ticks && analysis.ticks.length >= 2);
  assert.ok(analysis.ticks.every((t) => Number.isFinite(t) && t > 0));
});

test('Scale & Domain: zero and negative values are incompatible with log scale and never silently coerced', () => {
  const zeroData = [
    { x: 1, a: 0, b: 10 },
    { x: 2, a: 5, b: 20 },
  ];
  const zeroResult = analyzeLogScale(zeroData, [{ key: 'a' }, { key: 'b' }], 'line');
  assert.equal(zeroResult.isCompatible, false);
  assert.ok(zeroResult.reason?.includes('strictly positive'));

  // Hiding the zero-containing series restores log compatibility
  const filteredResult = analyzeLogScale(zeroData, [{ key: 'b' }], 'line');
  assert.equal(filteredResult.isCompatible, true);
  assert.deepEqual(filteredResult.domain, [10, 100]);

  const negData = [
    { x: 1, a: -3 },
    { x: 2, a: 4 },
  ];
  const negResult = analyzeLogScale(negData, [{ key: 'a' }], 'line');
  assert.equal(negResult.isCompatible, false);
});

test('Scale & Domain: NaN and Infinity are treated as unavailable without fabricating values', () => {
  const raw = [
    { n: 1, a: 10 },
    { n: 2, a: Number.NaN },
    { n: 3, a: Number.POSITIVE_INFINITY },
    { n: 4, a: 100 },
  ];
  const snapshot = JSON.stringify(raw);
  const prepared = prepareChartData(raw, 'n', [{ key: 'a' }], 'numeric', 'line');
  assert.equal(prepared.hasInvalidYValues, true);
  assert.equal(prepared.rows[1].a, null);
  assert.equal(prepared.rows[2].a, null);
  assert.equal(prepared.rows[0].a, 10);
  assert.equal(prepared.rows[3].a, 100);
  // Input array must remain untouched
  assert.equal(JSON.stringify(raw), snapshot);

  const logResult = analyzeLogScale(prepared.rows, [{ key: 'a' }], 'line');
  assert.equal(logResult.isCompatible, true);
  assert.deepEqual(logResult.domain, [10, 100]);

  const rawLogResult = analyzeLogScale(raw, [{ key: 'a' }], 'line');
  assert.equal(rawLogResult.isCompatible, true);
  assert.equal(rawLogResult.hasInvalidValues, true);
});

test('Scale & Domain: empty dataset, identical positive values, single-point, and sub-1 decimals', () => {
  const empty = analyzeLogScale([], [{ key: 'a' }], 'line');
  assert.equal(empty.isCompatible, false);

  const identical = analyzeLogScale(
    [
      { x: 1, a: 5 },
      { x: 2, a: 5 },
    ],
    [{ key: 'a' }],
    'line'
  );
  assert.equal(identical.isCompatible, true);
  assert.ok(identical.domain && identical.domain[0] < 5 && identical.domain[1] > 5);

  const singlePoint = prepareChartData([{ n: 10, a: 5 }], 'n', [{ key: 'a' }], 'numeric', 'line');
  assert.deepEqual(singlePoint.xDomain, [9, 11]);

  const decimals = analyzeLogScale(
    [
      { x: 1, a: 0.02 },
      { x: 2, a: 0.5 },
    ],
    [{ key: 'a' }],
    'line'
  );
  assert.equal(decimals.isCompatible, true);
  assert.ok(decimals.domain && decimals.domain[0] > 0 && decimals.domain[0] <= 0.02);
  assert.ok(decimals.domain && decimals.domain[1] >= 0.5);
});

test('Scale & Domain: numeric X-axis sorts copied data stably without mutating or merging duplicates', () => {
  const input = [
    { n: 100, v: 1, tag: 'c' },
    { n: 10, v: 2, tag: 'a' },
    { n: 50, v: 3, tag: 'b1' },
    { n: 50, v: 4, tag: 'b2' },
    { n: 200, v: 5, tag: 'd' },
  ];
  const originalOrder = input.map((r) => r.tag);
  const prepared = prepareChartData(input, 'n', [{ key: 'v' }], 'numeric', 'line');

  assert.deepEqual(
    prepared.rows.map((r) => r.tag),
    ['a', 'b1', 'b2', 'c', 'd']
  );
  assert.deepEqual(prepared.xDomain, [10, 200]);
  // Original array not mutated
  assert.deepEqual(
    input.map((r) => r.tag),
    originalOrder
  );
});

test('Scale & Domain: bar/area/pie charts do not enable log scale', () => {
  const data = [{ x: 'A', y: 10 }, { x: 'B', y: 100 }];
  assert.equal(analyzeLogScale(data, [{ key: 'y' }], 'bar').isCompatible, false);
  assert.equal(analyzeLogScale(data, [{ key: 'y' }], 'area').isCompatible, false);
  assert.equal(analyzeLogScale(data, [{ key: 'y' }], 'pie').isCompatible, false);
});

// ============================================================
// FORMATTING TESTS
// ============================================================

test('Formatting: standard, compact, scientific, small decimals, negatives, zero, and non-finite', () => {
  assert.equal(formatChartNumber(0, 'standard'), '0');
  assert.equal(formatChartNumber(1000, 'standard'), '1,000');
  assert.equal(formatChartNumber(3628800, 'standard'), '3,628,800');
  assert.equal(formatChartNumber(-42.5, 'standard'), '-42.5');

  assert.equal(formatChartNumber(1000, 'compact'), '1K');
  assert.equal(formatChartNumber(1000000, 'compact'), '1M');
  assert.equal(formatChartNumber(3628800, 'compact'), '3.63M');
  assert.equal(formatChartNumber(0.0042, 'compact'), '0.0042');

  assert.equal(formatChartNumber(1000, 'scientific'), '1 × 10³');
  assert.equal(formatChartNumber(1000000, 'scientific'), '1 × 10⁶');
  assert.equal(formatChartNumber(3628800, 'scientific'), '3.63 × 10⁶');
  assert.equal(formatChartNumber(-1500, 'scientific'), '-1.5 × 10³');

  assert.equal(formatChartNumber(Number.NaN, 'standard'), '');
  assert.equal(formatChartNumber(Number.POSITIVE_INFINITY, 'compact'), '');
  assert.equal(formatTooltipNumber(Number.NaN), '—');
  assert.equal(formatTooltipNumber(3.321928), '3.32');
  assert.equal(formatTooltipNumber(3628800), '3,628,800');
});

test('Tooltip: excludes hidden series and preserves configured series order', () => {
  const html = renderToStaticMarkup(
    React.createElement(ChartTooltip, {
      active: true,
      label: 10,
      xLabel: 'Input size (n)',
      orderedVisibleSeries: [
        { series: { key: 'constant', label: 'O(1)' }, color: ENHANCED_PALETTE[0] },
        { series: { key: 'factorial', label: 'O(n!)' }, color: ENHANCED_PALETTE[9] },
      ],
      payload: [
        { dataKey: 'factorial', value: 3628800 },
        { dataKey: 'linear', value: 10 }, // hidden, not in orderedVisibleSeries
        { dataKey: 'constant', value: 1 },
      ],
    })
  );

  assert.ok(html.includes('Input size:'));
  assert.ok(html.includes('10'));
  assert.ok(html.includes('O(1)'));
  assert.ok(html.includes('O(n!)'));
  assert.ok(html.includes('3,628,800'));
  assert.ok(!html.includes('linear'));
  assert.ok(html.indexOf('O(1)') < html.indexOf('O(n!)'));
});

// ============================================================
// COLOR STABILITY TESTS
// ============================================================

test('Colors: legacy 5-color palette preserved, enhanced 10-color palette supports 10 distinct colors with override priority', () => {
  assert.equal(LEGACY_PALETTE.length, 5);
  assert.equal(ENHANCED_PALETTE.length, 10);
  assert.equal(new Set(ENHANCED_PALETTE).size, 10);
  assert.equal(
    resolveSeriesColor({ key: 'a', color: '#000000' }, 0, true),
    '#000000'
  );
  assert.equal(resolveSeriesColor({ key: 'a' }, 7, false), LEGACY_PALETTE[2]);
  assert.equal(resolveSeriesColor({ key: 'a' }, 7, true), ENHANCED_PALETTE[7]);
});

// ============================================================
// CONTENT PIPELINE TESTS
// ============================================================

test('Content pipeline: enhanced ChartBlock MDX round-trips all 6 optional props and boolean values', () => {
  const mdx = `<ChartBlock
  type="line"
  title="Time Complexity Growth"
  data={[
    { n: 2, constant: 1, linear: 2 },
    { n: 10, constant: 1, linear: 10 },
  ]}
  xKey="n"
  series={[{ key: 'constant', label: 'O(1)' }, { key: 'linear', label: 'O(n)' }]}
  yScale="log"
  xScale="numeric"
  interactiveLegend={true}
  showScaleToggle={true}
  valueFormat="compact"
  showDots={false}
  seriesStyle="distinct"
/>`;

  const blocks = parseMarkdownToStructuredBlocks(mdx);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, 'custom');
  if (blocks[0].type === 'custom') {
    assert.equal(blocks[0].props.yScale, 'log');
    assert.equal(blocks[0].props.xScale, 'numeric');
    assert.equal(blocks[0].props.interactiveLegend, true);
    assert.equal(blocks[0].props.showScaleToggle, true);
    assert.equal(blocks[0].props.valueFormat, 'compact');
    assert.equal(blocks[0].props.showDots, false);
    assert.equal(blocks[0].props.seriesStyle, 'distinct');
  }

  const serialized = structuredBlocksToMarkdown(blocks);
  const reparsed = parseMarkdownToStructuredBlocks(serialized);
  assert.deepEqual(reparsed, blocks);
});

// ============================================================
// TIME COMPLEXITY 10-SERIES FIXTURE TESTS
// ============================================================

test('Time Complexity fixture: 10 series, 11 input sizes, exact math, finite factorials, and UI controls', () => {
  assert.equal(TIME_COMPLEXITY_SERIES.length, 10);
  assert.equal(TIME_COMPLEXITY_DATA.length, 11);
  assert.deepEqual(
    TIME_COMPLEXITY_DATA.map((d) => d.n),
    [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
  );

  // Verify n = 10
  const n10 = TIME_COMPLEXITY_DATA.find((d) => d.n === 10)!;
  assert.equal(n10.constant, 1);
  assert.ok(Math.abs(n10.log - 3.321928) < 1e-5);
  assert.ok(Math.abs(n10.logSquared - 11.035206) < 1e-5);
  assert.ok(Math.abs(n10.sqrt - 3.162278) < 1e-5);
  assert.equal(n10.linear, 10);
  assert.ok(Math.abs(n10.nlogn - 33.219281) < 1e-5);
  assert.equal(n10.quadratic, 100);
  assert.equal(n10.cubic, 1000);
  assert.equal(n10.exponential, 1024);
  assert.equal(n10.factorial, 3628800);

  // Verify n = 12
  const n12 = TIME_COMPLEXITY_DATA.find((d) => d.n === 12)!;
  assert.equal(n12.constant, 1);
  assert.ok(Math.abs(n12.log - 3.584963) < 1e-5);
  assert.ok(Math.abs(n12.sqrt - 3.464102) < 1e-5);
  assert.equal(n12.linear, 12);
  assert.equal(n12.quadratic, 144);
  assert.equal(n12.cubic, 1728);
  assert.equal(n12.exponential, 4096);
  assert.equal(n12.factorial, 479001600);
  assert.ok(Number.isFinite(n12.factorial));

  // Render enhanced ChartBlock and verify all 10 legend items & scale toggle
  const html = renderToStaticMarkup(React.createElement(ChartBlock, TIME_COMPLEXITY_FIXTURE));
  assert.ok(html.includes('Time Complexity Growth'));
  assert.ok(html.includes('role="radiogroup"'));
  assert.ok(html.includes('aria-checked="true"')); // Logarithmic selected
  assert.ok(html.includes('type="button"'));
  assert.ok(!html.includes('type="submit"'));

  let prevIndex = -1;
  for (const s of TIME_COMPLEXITY_SERIES) {
    const idx = html.indexOf(s.label);
    assert.ok(idx > prevIndex, `Expected legend item ${s.label} in order`);
    prevIndex = idx;
  }
});

// ============================================================
// PROPERTY INDEPENDENCE & ACCESSIBILITY TESTS
// ============================================================

test('Property independence: seriesStyle controls palette & dash cues without interference from other props', () => {
  // Legacy / omitted seriesStyle uses 5-color cycling and no dashes even for 6+ series
  assert.equal(resolveSeriesColor({ key: 's6' }, 5, false), LEGACY_PALETTE[0]);
  assert.equal(resolveSeriesDashArray(5, 6, false), undefined);

  // Distinct seriesStyle uses 10-color palette and dash cues for 6+ series
  assert.equal(resolveSeriesColor({ key: 's6' }, 5, true), ENHANCED_PALETTE[5]);
  assert.equal(resolveSeriesDashArray(5, 6, true), '6 3');

  // Explicit series.color overrides distinct palette
  assert.equal(resolveSeriesColor({ key: 's6', color: '#112233' }, 5, true), '#112233');

  // MDX round-trip preserves seriesStyle="legacy" and explicit false booleans
  const mdx = `<ChartBlock type="line" title="Legacy Explicit" xKey="n" data={[{ n: 1, a: 1 }]} series={[{ key: 'a' }]} seriesStyle="legacy" interactiveLegend={false} showScaleToggle={false} showDots={false} />`;
  const blocks = parseMarkdownToStructuredBlocks(mdx);
  assert.equal(blocks[0].type, 'custom');
  if (blocks[0].type === 'custom') {
    assert.equal(blocks[0].props.seriesStyle, 'legacy');
    assert.equal(blocks[0].props.interactiveLegend, false);
    assert.equal(blocks[0].props.showScaleToggle, false);
    assert.equal(blocks[0].props.showDots, false);
  }
  const reparsed = parseMarkdownToStructuredBlocks(structuredBlocksToMarkdown(blocks));
  assert.deepEqual(reparsed, blocks);
});

test('Accessibility: ChartScaleToggle uses roving tabIndex and skips disabled logarithmic radio', () => {
  const logSelectedHtml = renderToStaticMarkup(
    React.createElement(ChartScaleToggle, {
      value: 'log',
      isLogDisabled: false,
      onChange: () => {},
    })
  );
  assert.ok(logSelectedHtml.includes('tabindex="-1"') && logSelectedHtml.includes('tabindex="0"'));

  const logDisabledHtml = renderToStaticMarkup(
    React.createElement(ChartScaleToggle, {
      value: 'log',
      isLogDisabled: true,
      disabledReason: 'Requires positive values',
      onChange: () => {},
    })
  );
  // Effective value falls back to linear with tabIndex=0, while disabled log has tabIndex=-1
  assert.ok(logDisabledHtml.includes('aria-checked="true"'));
  assert.ok(logDisabledHtml.includes('disabled=""'));
  assert.ok(logDisabledHtml.includes('Requires positive values'));
});
