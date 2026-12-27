import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createIllustrationRegistry,
  normalizeGlobAssetKey,
  normalizeIllustrationPath,
  scopeSvgIds,
  validateAndSanitizeSvg,
} from '../src/lib/themedIllustrationRegistry.ts';
import {
  parseMarkdownToStructuredBlocks,
  structuredBlocksToMarkdown,
} from '../src/lib/mdxConverter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const EXPECTED_SVGS = [
  '/illustrations/dsa/stack/stack-lifo.svg',
  '/illustrations/dsa/stack/stack-push-pop.svg',
  '/illustrations/dsa/stack/call-stack.svg',
  '/illustrations/dsa/stack/recursion-stack.svg',
  '/illustrations/dsa/queue/queue-fifo.svg',
];

function loadRealIllustrationModules(): Record<string, string> {
  const baseDir = path.join(rootDir, 'src/assets/illustrations');
  const modules: Record<string, string> = {};

  function walk(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.name.endsWith('.svg')) {
        const rel = path.relative(path.join(rootDir, 'src'), fullPath).replace(/\\/g, '/');
        modules[`../../${rel}`] = fs.readFileSync(fullPath, 'utf8');
      }
    }
  }

  walk(baseDir);
  return modules;
}

test('1. Automatic registration: all 5 supplied SVGs register cleanly and preserve CSS theme variables', () => {
  const modules = loadRealIllustrationModules();
  const registry = createIllustrationRegistry(modules);

  assert.equal(registry.size, EXPECTED_SVGS.length);
  for (const logicalPath of EXPECTED_SVGS) {
    const svg = registry.get(logicalPath);
    assert.ok(svg, `Expected ${logicalPath} to be registered`);
    assert.ok(svg.includes('--color-surface'), `${logicalPath} must preserve --color-surface`);
    assert.ok(svg.includes('--color-ink'), `${logicalPath} must preserve --color-ink`);
    assert.ok(svg.includes('--color-line'), `${logicalPath} must preserve --color-line`);
    assert.ok(svg.includes('--color-accent'), `${logicalPath} must preserve --color-accent`);
    assert.ok(svg.includes('--color-success'), `${logicalPath} must preserve --color-success`);
    assert.ok(svg.includes('--color-danger'), `${logicalPath} must preserve --color-danger`);
  }
});

test('2. Path normalization: normalizes valid local paths, strips query/hash, rejects traversal and protocols', () => {
  assert.equal(
    normalizeIllustrationPath('/illustrations/dsa/stack/stack-lifo.svg'),
    '/illustrations/dsa/stack/stack-lifo.svg'
  );
  assert.equal(
    normalizeIllustrationPath('illustrations/dsa/stack/stack-lifo.svg'),
    '/illustrations/dsa/stack/stack-lifo.svg'
  );
  assert.equal(
    normalizeIllustrationPath('./illustrations/dsa/stack/stack-lifo.svg?v=2#top'),
    '/illustrations/dsa/stack/stack-lifo.svg'
  );
  assert.equal(
    normalizeGlobAssetKey('../../assets/illustrations/dsa/queue/queue-fifo.svg'),
    '/illustrations/dsa/queue/queue-fifo.svg'
  );

  // Reject traversal, backslashes, protocols, and unrelated paths
  assert.equal(normalizeIllustrationPath('/illustrations/../secrets.svg'), null);
  assert.equal(normalizeIllustrationPath('..\\illustrations\\a.svg'), null);
  assert.equal(normalizeIllustrationPath('https://evil.com/illustrations/a.svg'), null);
  assert.equal(normalizeIllustrationPath('javascript:alert(1)'), null);
  assert.equal(normalizeIllustrationPath('data:image/svg+xml,<svg></svg>'), null);
  assert.equal(normalizeIllustrationPath('//cdn.example.com/illustrations/a.svg'), null);
  assert.equal(normalizeIllustrationPath('/favicon.svg'), null);
  assert.equal(normalizeIllustrationPath('/illustrations/diagram.png'), null);
});

test('3. SVG rendering safety: rejects script, event handlers, foreignObject, external URLs, and unsafe styles', () => {
  const unsafeSamples: Array<[string, string]> = [
    ['script tag', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'],
    ['onload handler', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="10" height="10"/></svg>'],
    ['onclick handler', '<svg xmlns="http://www.w3.org/2000/svg"><rect onclick="alert(1)" width="10" height="10"/></svg>'],
    ['foreignObject', '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div>hi</div></foreignObject></svg>'],
    ['external image', '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.com/x.png"/></svg>'],
    ['external url in fill', '<svg xmlns="http://www.w3.org/2000/svg"><rect fill="url(https://evil.com/x.svg#g)" width="10" height="10"/></svg>'],
    ['unsafe style url', '<svg xmlns="http://www.w3.org/2000/svg"><rect style="background:url(javascript:alert(1))" width="10" height="10"/></svg>'],
    ['non-svg root', '<div><svg></svg></div>'],
  ];

  for (const [label, sample] of unsafeSamples) {
    const res = validateAndSanitizeSvg(sample);
    assert.equal(res.ok, false, `Expected "${label}" to be rejected`);
  }

  const registry = createIllustrationRegistry({
    '../../assets/illustrations/unsafe/xss.svg': unsafeSamples[0][1],
    '../../assets/illustrations/dsa/stack/stack-lifo.svg': fs.readFileSync(
      path.join(rootDir, 'src/assets/illustrations/dsa/stack/stack-lifo.svg'),
      'utf8'
    ),
  });
  assert.equal(registry.has('/illustrations/unsafe/xss.svg'), false);
  assert.equal(registry.has('/illustrations/dsa/stack/stack-lifo.svg'), true);
});

test('4. SVG ID collision prevention: scopes internal id, url(#id), and href="#id" per instance', () => {
  const svgWithIds =
    '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="bg"><stop offset="0%"/></linearGradient></defs><rect fill="url(#bg)" width="10" height="10"/><use href="#bg"/></svg>';
  const first = scopeSvgIds(svgWithIds, 'ill-1');
  const second = scopeSvgIds(svgWithIds, 'ill-2');

  assert.ok(first.includes('id="ill-1-bg"') && first.includes('url(#ill-1-bg)') && first.includes('href="#ill-1-bg"'));
  assert.ok(second.includes('id="ill-2-bg"') && second.includes('url(#ill-2-bg)') && second.includes('href="#ill-2-bg"'));
  assert.notEqual(first, second);
});

test('5. mdxConverter: standalone Markdown images parse as type:"image" and round-trip cleanly', () => {
  const markdown = [
    '## Stack',
    '',
    '![Stack LIFO](/illustrations/dsa/stack/stack-lifo.svg)',
    '',
    '![Queue FIFO](/illustrations/dsa/queue/queue-fifo.svg "FIFO Queue")',
    '',
    'Text with inline ![Diagram](/images/diagram.png) inside paragraph.',
  ].join('\n');

  const blocks = parseMarkdownToStructuredBlocks(markdown);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[1].type, 'image');
  assert.deepEqual(blocks[1], {
    type: 'image',
    src: '/illustrations/dsa/stack/stack-lifo.svg',
    alt: 'Stack LIFO',
  });
  assert.equal(blocks[2].type, 'image');
  assert.deepEqual(blocks[2], {
    type: 'image',
    src: '/illustrations/dsa/queue/queue-fifo.svg',
    alt: 'Queue FIFO',
    caption: 'FIFO Queue',
  });
  assert.equal(blocks[3].type, 'paragraph');

  const exported = structuredBlocksToMarkdown(blocks);
  assert.ok(exported.includes('![Stack LIFO](/illustrations/dsa/stack/stack-lifo.svg)'));
  assert.ok(exported.includes('![Queue FIFO](/illustrations/dsa/queue/queue-fifo.svg "FIFO Queue")'));
  assert.ok(exported.includes('Text with inline ![Diagram](/images/diagram.png) inside paragraph.'));
});
