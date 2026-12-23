import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { NEURAL_PURSUIT_QUOTES } from '../src/data/neuralPursuitQuotes.ts';
import {
  FALLBACK_NEURAL_PURSUIT_QUOTE,
  normalizeNeuralPursuitDateKey,
  selectDailyNeuralPursuitQuote,
} from '../src/lib/neuralPursuit.ts';
import { addDaysToLocalDateKey } from '../src/lib/dateUtils.ts';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');

function readSrc(relativePath: string): string {
  return fs.readFileSync(path.join(SRC_DIR, relativePath), 'utf8');
}

test('NEURAL_PURSUIT_QUOTES contains 60 unique, non-empty, interleaved quotes across 6 categories', () => {
  assert.equal(NEURAL_PURSUIT_QUOTES.length, 60);
  assert.equal(Object.isFrozen(NEURAL_PURSUIT_QUOTES), true);

  const ids = new Set<string>();
  const texts = new Set<string>();
  const categoryCounts = new Map<string, number>();

  for (const quote of NEURAL_PURSUIT_QUOTES) {
    assert.ok(quote.id.trim().length > 0, 'Quote id must be non-empty');
    assert.ok(quote.text.trim().length > 0, 'Quote text must be non-empty');
    assert.equal(ids.has(quote.id), false, `Duplicate quote id: ${quote.id}`);
    const normalizedText = quote.text.trim().toLowerCase();
    assert.equal(
      texts.has(normalizedText),
      false,
      `Duplicate quote text: ${quote.text}`
    );
    ids.add(quote.id);
    texts.add(normalizedText);
    categoryCounts.set(quote.category, (categoryCounts.get(quote.category) ?? 0) + 1);
  }

  assert.equal(categoryCounts.size, 6);
  for (const [category, count] of categoryCounts.entries()) {
    assert.equal(count, 10, `Expected 10 quotes for ${category}, got ${count}`);
  }

  // Consecutive days should not repeat the same motivational category
  for (let i = 1; i < NEURAL_PURSUIT_QUOTES.length; i += 1) {
    assert.notEqual(
      NEURAL_PURSUIT_QUOTES[i].category,
      NEURAL_PURSUIT_QUOTES[i - 1].category,
      `Consecutive quotes at ${i - 1} and ${i} share category ${NEURAL_PURSUIT_QUOTES[i].category}`
    );
  }
});

test('selectDailyNeuralPursuitQuote is deterministic for the same local calendar day', () => {
  const morning = new Date(2026, 11, 21, 7, 15, 0);
  const evening = new Date(2026, 11, 21, 23, 55, 0);
  const key = '2026-12-21';

  const q1 = selectDailyNeuralPursuitQuote({ date: morning });
  const q2 = selectDailyNeuralPursuitQuote({ date: evening });
  const q3 = selectDailyNeuralPursuitQuote({ date: key });

  assert.equal(q1.id, q2.id);
  assert.equal(q1.id, q3.id);
  assert.equal(q1.text, q3.text);
});

test('selectDailyNeuralPursuitQuote advances across consecutive days, month/year boundaries, leap years, and wraps around', () => {
  const startKey = '2026-01-31';
  const feb1Key = '2026-02-01';
  assert.notEqual(
    selectDailyNeuralPursuitQuote({ date: startKey }).id,
    selectDailyNeuralPursuitQuote({ date: feb1Key }).id
  );

  // Year boundary
  const dec31 = selectDailyNeuralPursuitQuote({ date: '2026-12-31' });
  const jan1 = selectDailyNeuralPursuitQuote({ date: '2027-01-01' });
  assert.notEqual(dec31.id, jan1.id);

  // Leap-year handling (2024 has Feb 29; 2025 does not)
  const leapFeb28 = selectDailyNeuralPursuitQuote({ date: '2024-02-28' });
  const leapFeb29 = selectDailyNeuralPursuitQuote({ date: '2024-02-29' });
  const leapMar1 = selectDailyNeuralPursuitQuote({ date: '2024-03-01' });
  assert.notEqual(leapFeb28.id, leapFeb29.id);
  assert.notEqual(leapFeb29.id, leapMar1.id);
  assert.notEqual(leapFeb28.id, leapMar1.id);

  // Full 60-day cycle visits all 60 quotes and wraps cleanly back to day 0
  const seenIds = new Set<string>();
  const day0 = selectDailyNeuralPursuitQuote({ date: startKey });
  for (let offset = 0; offset < NEURAL_PURSUIT_QUOTES.length; offset += 1) {
    const key = addDaysToLocalDateKey(startKey, offset);
    seenIds.add(selectDailyNeuralPursuitQuote({ date: key }).id);
  }
  assert.equal(seenIds.size, NEURAL_PURSUIT_QUOTES.length);

  const wrappedKey = addDaysToLocalDateKey(startKey, NEURAL_PURSUIT_QUOTES.length);
  assert.equal(selectDailyNeuralPursuitQuote({ date: wrappedKey }).id, day0.id);
});

test('selectDailyNeuralPursuitQuote handles local timezone DST transitions cleanly', () => {
  // America/New_York springs forward on 2026-03-08 (23-hour day) and falls back on 2026-11-01 (25-hour day)
  const tz = 'America/New_York';
  const beforeSpring = Date.parse('2026-03-08T06:00:00Z'); // 01:00 EST on Mar 8
  const afterSpring = Date.parse('2026-03-08T20:00:00Z'); // 16:00 EDT on Mar 8
  const nextDaySpring = Date.parse('2026-03-09T05:00:00Z'); // 01:00 EDT on Mar 9

  assert.equal(normalizeNeuralPursuitDateKey(beforeSpring, tz), '2026-03-08');
  assert.equal(normalizeNeuralPursuitDateKey(afterSpring, tz), '2026-03-08');
  assert.equal(normalizeNeuralPursuitDateKey(nextDaySpring, tz), '2026-03-09');

  assert.equal(
    selectDailyNeuralPursuitQuote({ date: beforeSpring, timeZone: tz }).id,
    selectDailyNeuralPursuitQuote({ date: afterSpring, timeZone: tz }).id
  );
  assert.notEqual(
    selectDailyNeuralPursuitQuote({ date: afterSpring, timeZone: tz }).id,
    selectDailyNeuralPursuitQuote({ date: nextDaySpring, timeZone: tz }).id
  );

  const fallMorning = Date.parse('2026-11-01T05:30:00Z'); // 01:30 EDT on Nov 1
  const fallNight = Date.parse('2026-11-02T03:30:00Z'); // 22:30 EST on Nov 1
  const nov2 = Date.parse('2026-11-02T06:00:00Z'); // 01:00 EST on Nov 2

  assert.equal(
    selectDailyNeuralPursuitQuote({ date: fallMorning, timeZone: tz }).id,
    selectDailyNeuralPursuitQuote({ date: fallNight, timeZone: tz }).id
  );
  assert.notEqual(
    selectDailyNeuralPursuitQuote({ date: fallNight, timeZone: tz }).id,
    selectDailyNeuralPursuitQuote({ date: nov2, timeZone: tz }).id
  );
});

test('selectDailyNeuralPursuitQuote returns safe fallback for empty or invalid collections', () => {
  assert.equal(
    selectDailyNeuralPursuitQuote({ quotes: [] }).id,
    FALLBACK_NEURAL_PURSUIT_QUOTE.id
  );
  assert.equal(
    selectDailyNeuralPursuitQuote({
      quotes: [{ id: 'bad', text: '   ', category: 'ambition' }],
    }).text,
    FALLBACK_NEURAL_PURSUIT_QUOTE.text
  );
});

test('NeuralPursuitFooter and NeuralAscensionArtwork enforce editorial minimalism, semantics, and accessibility', () => {
  const footer = readSrc('components/dashboard/NeuralPursuitFooter.tsx');
  const artwork = readSrc('components/dashboard/NeuralAscensionArtwork.tsx');

  assert.match(footer, /<footer\b/);
  assert.match(footer, /aria-label="Daily inspiration"/);
  assert.match(footer, /data-testid="neural-pursuit-footer"/);
  assert.match(footer, /neural-pursuit-footer/);
  assert.match(footer, /<blockquote\b/);
  assert.match(footer, /neural-pursuit-quote/);
  assert.match(footer, /data-testid="neural-pursuit-artwork"/);
  assert.match(footer, /neural-pursuit-artwork/);
  assert.match(footer, /Your Knowledge\. Your Rules\./);
  assert.match(footer, /text-balance/);
  assert.doesNotMatch(footer, /max-w-4xl/);

  // No card containers, interactive buttons, or unwanted chrome
  assert.doesNotMatch(footer, /<button\b/);
  assert.doesNotMatch(footer, /Neural Pursuit/);
  assert.doesNotMatch(footer, /aria-live/);

  // Decorative artwork is strictly hidden from assistive technologies & non-interactive
  assert.match(artwork, /aria-hidden="true"/);
  assert.match(artwork, /focusable="false"/);
  assert.match(artwork, /pointer-events-none/);
  assert.match(artwork, /<radialGradient\b/);
  assert.doesNotMatch(artwork, /<filter\b/);
  assert.doesNotMatch(artwork, /animate-/);
});

test('NeuralPursuitFooter is integrated exclusively at the end of DashboardPage after NeuralKnowledgeGraph', () => {
  const dashboard = readSrc('pages/DashboardPage.tsx');
  const appLayout = readSrc('components/layout/AppLayout.tsx');

  const graphIndex = dashboard.indexOf('<NeuralKnowledgeGraph />');
  const footerIndex = dashboard.indexOf('<NeuralPursuitFooter');

  assert.ok(graphIndex !== -1, 'DashboardPage must render NeuralKnowledgeGraph');
  assert.ok(footerIndex !== -1, 'DashboardPage must render NeuralPursuitFooter');
  assert.ok(
    footerIndex > graphIndex,
    'NeuralPursuitFooter must appear after NeuralKnowledgeGraph'
  );

  assert.doesNotMatch(appLayout, /NeuralPursuitFooter/);

  const pagesDir = path.join(SRC_DIR, 'pages');
  for (const file of fs.readdirSync(pagesDir)) {
    if (file === 'DashboardPage.tsx') continue;
    const content = fs.readFileSync(path.join(pagesDir, file), 'utf8');
    assert.doesNotMatch(
      content,
      /NeuralPursuitFooter/,
      `${file} must not render NeuralPursuitFooter`
    );
  }
});

test('All four themes define scoped Neural Pursuit tokens in index.css', () => {
  const css = readSrc('index.css');

  for (const token of [
    '--np-quote-ink:',
    '--np-quote-gradient:',
    '--np-quote-recess:',
    '--np-quote-highlight:',
    '--np-signature-ink:',
    '--np-orbit:',
    '--np-pathway:',
    '--np-node:',
    '--np-apex:',
  ]) {
    const matches = css.match(new RegExp(token, 'g')) ?? [];
    assert.equal(
      matches.length,
      4,
      `Expected ${token} to be defined in all 4 themes, found ${matches.length}`
    );
  }

  assert.match(
    css,
    /\.neural-pursuit-quote\s*\{[\s\S]*?color:\s*var\(--np-quote-ink\);[\s\S]*?text-shadow:/
  );
  assert.match(
    css,
    /@supports\s*\(\(-webkit-background-clip:\s*text\)\s*or\s*\(background-clip:\s*text\)\)\s*\{[\s\S]*?\.neural-pursuit-quote\s*\{[\s\S]*?background-image:\s*var\(--np-quote-gradient\);[\s\S]*?background-clip:\s*text;[\s\S]*?text-shadow:\s*none;/
  );
  assert.match(
    css,
    /@media\s*\(forced-colors:\s*active\)\s*\{[\s\S]*?\.neural-pursuit-quote\s*\{[\s\S]*?color:\s*CanvasText;[\s\S]*?text-shadow:\s*none;[\s\S]*?filter:\s*none;/
  );
  assert.match(
    css,
    /@media\s+print\s*\{[\s\S]*?\.neural-pursuit-quote\s*\{[\s\S]*?background-image:\s*none;[\s\S]*?text-shadow:\s*none;[\s\S]*?filter:\s*none;/
  );
});

test('NeuralPursuitFooter uses container-aware fluid typography and hides artwork on narrow containers', () => {
  const css = readSrc('index.css');

  assert.match(
    css,
    /\.neural-pursuit-footer\s*\{[\s\S]*?container-type:\s*inline-size;[\s\S]*?container-name:\s*neural-pursuit-footer;/
  );
  assert.match(
    css,
    /\.neural-pursuit-quote\s*\{[\s\S]*?font-size:\s*clamp\([\s\S]*?cqi[\s\S]*?overflow-wrap:\s*break-word;/
  );
  assert.match(
    css,
    /@container\s+neural-pursuit-footer\s+\(min-width:\s*560px\)\s*\{[\s\S]*?\.neural-pursuit-quote\s*\{[\s\S]*?font-size:\s*clamp\(/
  );
  assert.match(
    css,
    /\.neural-pursuit-artwork\s*\{[\s\S]*?display:\s*none;/
  );
  assert.match(
    css,
    /@container\s+neural-pursuit-footer\s+\(min-width:\s*820px\)\s*\{[\s\S]*?\.neural-pursuit-artwork\s*\{[\s\S]*?display:\s*flex;/
  );
});
