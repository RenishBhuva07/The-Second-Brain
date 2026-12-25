import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');

function readSrc(relativePath: string): string {
  return fs.readFileSync(path.join(SRC_DIR, relativePath), 'utf8');
}

test('NeuralIdentityPanel preserves original logo dimensions, ReagaVintage typography, and tagline', () => {
  const identity = readSrc('components/layout/sidebar/NeuralIdentityPanel.tsx');

  assert.match(identity, /data-testid="neural-identity-panel"/);
  assert.match(
    identity,
    /<BrandLogo className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-soft transition-transform duration-200 group-hover:scale-105" \/>/
  );
  assert.match(
    identity,
    /<span className="font-brand text-xl font-semibold tracking-wide text-white whitespace-nowrap[^"]*">\s*The Second Brain\s*<\/span>/
  );
  assert.match(
    identity,
    /<span className="mt-1 text-\[11px\] text-white\/8[05] whitespace-nowrap[^"]*">\s*Your Knowledge\. Your Rules\.\s*<\/span>/
  );
  assert.match(identity, /var\(--ncd-panel-rim\)/);
  assert.match(identity, /var\(--ncd-panel-bg\)/);
  assert.match(identity, /var\(--ncd-energy-border\)/);
  assert.match(identity, /<NeuralInfinityArtwork \/>/);
  assert.match(identity, /aria-hidden="true"/);
  assert.match(identity, /pointer-events-none/);
});

test('Sidebar uses component-specific CSS container-query thresholds with display: none', () => {
  const sidebar = readSrc('components/layout/Sidebar.tsx');
  const css = readSrc('index.css');

  assert.match(sidebar, /ncd-sidebar-container/);
  assert.match(sidebar, /collapsed \? "w-\[76px\]" : "w-\[264px\]"/);
  assert.match(sidebar, /w-\[280px\] max-w-\[85vw\]/);
  assert.match(sidebar, /<NeuralIdentityPanel/);
  assert.match(sidebar, /<NeuralCommandBar/);
  assert.match(sidebar, /<NeuralSettingsPanel/);
  assert.match(sidebar, /<NeuralMasteryPanel/);
  assert.match(sidebar, /<NeuralKnowledgePanel/);
  assert.match(sidebar, /aria-expanded=\{isExpanded\}/);
  assert.match(sidebar, /title=\{topic\.meta\.title\}/);

  // Component-specific container thresholds (255px identity, 215px command bar, 195px nav)
  assert.match(css, /\.ncd-sidebar-container\s*\{[\s\S]*?container-type:\s*inline-size;[\s\S]*?container-name:\s*sidebar;/);
  assert.match(css, /@container sidebar \(max-width:\s*255px\)[\s\S]*?\.ncd-identity-text[\s\S]*?display:\s*none;/);
  assert.match(css, /@container sidebar \(max-width:\s*215px\)[\s\S]*?\.ncd-command-bar-inner[\s\S]*?flex-direction:\s*column;/);
  assert.match(css, /@container sidebar \(max-width:\s*195px\)[\s\S]*?\.ncd-nav-text[\s\S]*?display:\s*none;/);
  assert.match(css, /@media \(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.ncd-identity-text[\s\S]*?animation:\s*none;/);
});

test('NeuralCommandBar coordinates Search and SyncStatusIndicator as independent accessible controls', () => {
  const bar = readSrc('components/layout/sidebar/NeuralCommandBar.tsx');
  const sync = readSrc('components/layout/SyncStatusIndicator.tsx');

  assert.match(bar, /data-testid="neural-command-bar"/);
  assert.match(bar, /aria-label="Search notes"/);
  assert.match(bar, /ncd-command-bar-inner/);
  assert.match(bar, /ncd-search-btn/);
  assert.match(bar, /ncd-search-text/);
  assert.match(bar, /<SyncStatusIndicator \/>/);

  assert.match(sync, /triggerClass:/);
  assert.match(sync, /createPortal\(/);
});

test('Neural Energy replaces Deep Neural and uses category-derived active note styling', () => {
  const sidebar = readSrc('components/layout/Sidebar.tsx');
  const css = readSrc('index.css');
  const kbd = readSrc('components/ui/KeyboardShortcut.tsx');

  assert.doesNotMatch(css, /--ncd-active-bg:/);
  assert.doesNotMatch(css, /--ncd-active-icon-bg:/);

  assert.match(sidebar, /data-testid="neural-energy-active"/);
  assert.match(sidebar, /data-testid="category-neural-energy-active"/);
  assert.match(sidebar, /getCategoryEnergyStyle\(category\.accent\)/);
  assert.match(sidebar, /<NeuralEnergyArtwork \/>/);

  assert.match(kbd, /'onPanel'/);
  assert.match(sidebar, /variant=\{isActive \? "onAccent" : isPanel \? "onPanel" : "default"\}/);
});

test('NeuralLibraryPanel, NeuralNexusArtwork, and NeuralEnergyArtwork are static, clipped, and non-interactive', () => {
  const panel = readSrc('components/layout/sidebar/NeuralLibraryPanel.tsx');
  const nexus = readSrc('components/layout/sidebar/NeuralNexusArtwork.tsx');
  const energy = readSrc('components/layout/sidebar/NeuralEnergyArtwork.tsx');

  assert.match(panel, /data-testid="neural-library-panel"/);
  assert.match(panel, /aria-hidden="true"/);
  assert.match(panel, /pointer-events-none absolute inset-0 overflow-hidden rounded-\[18px\]/);

  for (const artwork of [nexus, energy]) {
    assert.match(artwork, /aria-hidden="true"/);
    assert.match(artwork, /focusable="false"/);
    assert.match(artwork, /pointer-events-none/);
    assert.doesNotMatch(artwork, /animate-/);
    assert.doesNotMatch(artwork, /<filter\b/);
  }
});

test('All four themes define Neural Command Dock and Neural Identity tokens in index.css', () => {
  const css = readSrc('index.css');

  for (const token of [
    '--ncd-panel-bg:',
    '--ncd-panel-rim:',
    '--ncd-panel-shadow:',
    '--ncd-energy-bg:',
    '--ncd-energy-border:',
    '--ncd-energy-ink:',
    '--ncd-nexus-primary:',
    '--ncd-identity-bg:',
    '--ncd-identity-rim:',
    '--ncd-identity-shadow:',
    '--ncd-identity-arc:',
  ]) {
    const count = css.match(new RegExp(token, 'g'))?.length ?? 0;
    assert.equal(count, 4, `Expected ${token} in all 4 themes`);
  }
});

test('Sidebar places Mastery section between Library and Knowledge with Neural Goals and Neural Interview', () => {
  const sidebar = readSrc('components/layout/Sidebar.tsx');
  const css = readSrc('index.css');

  const libraryEnd = sidebar.indexOf('</NeuralLibraryPanel>');
  const masteryStart = sidebar.indexOf('<NeuralMasteryPanel');
  const knowledgeStart = sidebar.indexOf('<NeuralKnowledgePanel');

  assert.ok(libraryEnd !== -1, 'Expected NeuralLibraryPanel');
  assert.ok(masteryStart !== -1, 'Expected NeuralMasteryPanel');
  assert.ok(knowledgeStart !== -1, 'Expected KnowledgeSection');
  assert.ok(
    libraryEnd < masteryStart && masteryStart < knowledgeStart,
    'Mastery section must be positioned between Library and Knowledge'
  );

  const masteryBlock = sidebar.slice(masteryStart, knowledgeStart);
  assert.match(masteryBlock, /to="\/neural-goals"/);
  assert.match(masteryBlock, /label="Neural Goals"/);
  assert.match(masteryBlock, /surface="panel"/);
  assert.match(masteryBlock, /to="\/neural-interview"/);
  assert.match(masteryBlock, /label="Neural Interview"/);

  const knowledgeBlock = sidebar.slice(knowledgeStart, sidebar.indexOf('</nav>'));
  assert.match(knowledgeBlock, /to="\/categories"/);
  assert.match(knowledgeBlock, /activeCategories\.map/);
  assert.doesNotMatch(knowledgeBlock, /to="\/neural-goals"/);
  assert.doesNotMatch(knowledgeBlock, /to="\/neural-interview"/);

  assert.match(css, /\.ncd-mastery-box,/);

  const masteryPanel = readSrc('components/layout/sidebar/NeuralMasteryPanel.tsx');
  const masteryArtwork = readSrc('components/layout/sidebar/NeuralMasteryArtwork.tsx');
  assert.match(masteryPanel, /data-testid="neural-mastery-panel"/);
  assert.match(masteryPanel, /pointer-events-none absolute inset-0 overflow-hidden rounded-\[18px\]/);
  assert.match(masteryArtwork, /aria-hidden="true"/);
  assert.match(masteryArtwork, /focusable="false"/);
  assert.match(masteryArtwork, /pointer-events-none/);
  assert.doesNotMatch(masteryArtwork, /animate-/);
  assert.doesNotMatch(masteryArtwork, /<filter\b/);

  for (const token of [
    '--ncd-mastery-bg:',
    '--ncd-mastery-rim:',
    '--ncd-mastery-shadow:',
    '--ncd-mastery-primary:',
    '--ncd-mastery-secondary:',
    '--ncd-mastery-tertiary:',
    '--ncd-mastery-opacity:',
  ]) {
    const count = css.match(new RegExp(token, 'g'))?.length ?? 0;
    assert.equal(count, 4, `Expected ${token} in all 4 themes`);
  }
});

test('NeuralKnowledgePanel, NeuralAtlasArtwork, and CategoryIdentityWatermark meet crystalline, static, and fallback guarantees', () => {
  const sidebar = readSrc('components/layout/Sidebar.tsx');
  const css = readSrc('index.css');
  const knowledgePanel = readSrc('components/layout/sidebar/NeuralKnowledgePanel.tsx');
  const atlasArtwork = readSrc('components/layout/sidebar/NeuralAtlasArtwork.tsx');
  const categoryWatermark = readSrc('components/layout/sidebar/CategoryIdentityWatermark.tsx');

  assert.match(knowledgePanel, /data-testid="neural-knowledge-section"/);
  assert.match(knowledgePanel, /pointer-events-none absolute inset-0 overflow-hidden rounded-\[18px\]/);
  assert.match(knowledgePanel, /<NeuralAtlasArtwork \/>/);

  assert.match(atlasArtwork, /aria-hidden="true"/);
  assert.match(atlasArtwork, /focusable="false"/);
  assert.match(atlasArtwork, /pointer-events-none/);
  assert.match(atlasArtwork, /preserveAspectRatio="xMaxYMin slice"/);
  assert.doesNotMatch(atlasArtwork, /animate-/);
  assert.doesNotMatch(atlasArtwork, /<filter\b/);

  assert.match(categoryWatermark, /if \(!isExpanded\) return null;/);
  assert.match(categoryWatermark, /DEFAULT_CATEGORY_ICON_KEY/);
  assert.match(categoryWatermark, /resolveCategoryIcon/);
  assert.match(categoryWatermark, /DEFAULT_CATEGORY_ACCENT/);
  assert.match(categoryWatermark, /normalizeCategoryAccent/);
  assert.match(categoryWatermark, /aria-hidden="true"/);
  assert.match(categoryWatermark, /pointer-events-none/);
  assert.match(categoryWatermark, /motion-reduce:transition-none/);
  assert.match(sidebar, /<CategoryIdentityWatermark/);

  for (const token of [
    '--ncd-knowledge-bg:',
    '--ncd-knowledge-rim:',
    '--ncd-knowledge-shadow:',
    '--ncd-atlas-primary:',
    '--ncd-atlas-secondary:',
    '--ncd-atlas-tertiary:',
    '--ncd-atlas-opacity:',
  ]) {
    const count = css.match(new RegExp(token, 'g'))?.length ?? 0;
    assert.equal(count, 4, `Expected ${token} in all 4 themes`);
  }
});

test('NeuralInfinityArtwork and NeuralCoreArtwork are accessible, non-interactive, and defined across all 4 themes', () => {
  const css = readSrc('index.css');
  const infinity = readSrc('components/layout/sidebar/NeuralInfinityArtwork.tsx');
  const core = readSrc('components/layout/sidebar/NeuralCoreArtwork.tsx');
  const settingsPanel = readSrc('components/layout/sidebar/NeuralSettingsPanel.tsx');

  assert.match(settingsPanel, /data-testid="sidebar-utility-panel"/);
  assert.match(settingsPanel, /<NeuralCoreArtwork \/>/);
  assert.match(settingsPanel, /pointer-events-none absolute inset-0 overflow-hidden rounded-\[16px\]/);

  assert.match(infinity, /neural-infinity\.png/);
  assert.match(infinity, /alt=""/);
  assert.match(infinity, /aria-hidden="true"/);
  assert.match(infinity, /pointer-events-none/);
  assert.doesNotMatch(infinity, /animate-/);

  assert.match(core, /aria-hidden="true"/);
  assert.match(core, /focusable="false"/);
  assert.match(core, /pointer-events-none/);
  assert.doesNotMatch(core, /animate-/);
  assert.doesNotMatch(core, /<filter\b/);

  for (const token of [
    '--ncd-infinity-organic:',
    '--ncd-infinity-digital:',
    '--ncd-infinity-accent:',
    '--ncd-infinity-glow:',
    '--ncd-infinity-opacity:',
    '--ncd-settings-bg:',
    '--ncd-settings-rim:',
    '--ncd-settings-shadow:',
    '--ncd-core-primary:',
    '--ncd-core-secondary:',
    '--ncd-core-tertiary:',
    '--ncd-core-opacity:',
  ]) {
    const count = css.match(new RegExp(token, 'g'))?.length ?? 0;
    assert.equal(count, 4, `Expected ${token} in all 4 themes`);
  }

  assert.match(css, /\.ncd-infinity-img/);
});
