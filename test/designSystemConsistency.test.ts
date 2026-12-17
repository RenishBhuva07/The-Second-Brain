import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');

function readSrc(relativePath: string): string {
  return fs.readFileSync(path.join(SRC_DIR, relativePath), 'utf8');
}

function listFilesRecursive(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...listFilesRecursive(full));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

test('Dashboard and Note Hero learning/revision actions use shared NeuralActionButton', () => {
  const resumeHero = readSrc('components/dashboard/ResumeHeroCard.tsx');
  assert.match(resumeHero, /from '@\/components\/ui\/NeuralActionButton'/);
  assert.match(resumeHero, /<NeuralActionButton[\s\S]*?variant="learn"/);
  assert.match(resumeHero, /<NeuralActionButton[\s\S]*?variant="revise"/);
  assert.doesNotMatch(
    resumeHero,
    /<button[^>]*>[\s\S]*?(?:Mark as Learned|Mark as Revised)/,
    'ResumeHeroCard must not use raw <button> for Mark as Learned or Mark as Revised'
  );

  const retentionQueue = readSrc('components/dashboard/RetentionQueue.tsx');
  assert.match(retentionQueue, /from '@\/components\/ui\/NeuralActionButton'/);
  assert.match(retentionQueue, /<NeuralActionButton[\s\S]*?variant="revise"/);
  assert.doesNotMatch(
    retentionQueue,
    /<button[^>]*>[\s\S]*?Mark as Revised/,
    'RetentionQueue must not use raw <button> for Mark as Revised'
  );

  const todaysFocus = readSrc('components/dashboard/TodaysFocus.tsx');
  assert.match(todaysFocus, /from '@\/components\/ui\/NeuralActionButton'/);
  assert.match(todaysFocus, /<NeuralActionButton[\s\S]*?variant="revise"/);

  const noteRevisionActions = readSrc('components/notes/hero/NoteRevisionActions.tsx');
  assert.match(noteRevisionActions, /<NeuralActionButton[\s\S]*?variant="learn"/);
  assert.match(noteRevisionActions, /<NeuralActionButton[\s\S]*?variant="revise"/);
  assert.match(noteRevisionActions, /<NeuralActionButton[\s\S]*?variant="revision-note"/);
  assert.match(noteRevisionActions, /<NeuralActionButton[\s\S]*?variant="sessions"/);
});

test('Favorite and Bookmark actions use shared FavoriteActionButton and BookmarkActionButton', () => {
  const requiredConsumers = [
    'components/dashboard/ResumeHeroCard.tsx',
    'components/notes/TopicCard.tsx',
    'components/notes/hero/NoteManagementActions.tsx',
  ];

  for (const relPath of requiredConsumers) {
    const content = readSrc(relPath);
    assert.match(content, /<FavoriteActionButton/, `${relPath} must use FavoriteActionButton`);
    assert.match(content, /<BookmarkActionButton/, `${relPath} must use BookmarkActionButton`);
  }
});

test('Learning and Revision badges use shared LearningStatusBadge / LearningStatusBadges / RevisionBadge', () => {
  const badgeConsumers = [
    'components/notes/TopicCard.tsx',
    'components/notes/hero/NoteMetadata.tsx',
    'components/revision/RevisionOverview.tsx',
    'components/revision/RevisionHistoryModal.tsx',
    'pages/DashboardPage.tsx',
  ];

  for (const relPath of badgeConsumers) {
    const content = readSrc(relPath);
    assert.match(
      content,
      /from '@\/components\/ui\/LearningStatusBadge'/,
      `${relPath} must import from LearningStatusBadge`
    );
  }

  const retentionQueue = readSrc('components/dashboard/RetentionQueue.tsx');
  assert.match(retentionQueue, /from '@\/components\/ui\/RevisionBadge'/);
});

test('Legacy RevisionAction component is removed and not referenced anywhere in src/', () => {
  const legacyPath = path.join(SRC_DIR, 'components/revision/RevisionAction.tsx');
  assert.equal(fs.existsSync(legacyPath), false, 'Legacy RevisionAction.tsx must not exist');

  for (const filePath of listFilesRecursive(SRC_DIR)) {
    const content = fs.readFileSync(filePath, 'utf8');
    assert.doesNotMatch(
      content,
      /\bRevisionAction\b/,
      `${path.relative(ROOT, filePath)} must not reference removed RevisionAction`
    );
  }
});

test('NeuralActionButton defines theme-aware primary 3D variant and Neural Goals uses primary instead of learn/revise', () => {
  const buttonSrc = readSrc('components/ui/NeuralActionButton.tsx');
  assert.match(buttonSrc, /\| 'primary'/);
  assert.match(buttonSrc, /primary:\s*\{[\s\S]*?from-accent-2\/95[\s\S]*?via-accent/);

  const nonLearningConsumers = [
    'pages/NeuralGoalsPage.tsx',
    'components/neuralGoals/NeuralGoalForm.tsx',
    'components/neuralGoals/NeuralGoalCard.tsx',
    'components/neuralGoals/NeuralReferencesEditor.tsx',
    'pages/CategoryDetailPage.tsx',
  ];

  for (const relPath of nonLearningConsumers) {
    const content = readSrc(relPath);
    assert.doesNotMatch(
      content,
      /variant="learn"/,
      `${relPath} must not misuse emerald learn variant for non-learning actions`
    );
    assert.doesNotMatch(
      content,
      /variant="revise"/,
      `${relPath} must not misuse purple revise variant for non-revision actions`
    );
  }

  assert.match(readSrc('pages/NeuralGoalsPage.tsx'), /variant="primary"/);
  assert.match(readSrc('components/neuralGoals/NeuralGoalForm.tsx'), /variant="primary"/);
  assert.match(readSrc('components/neuralGoals/NeuralGoalCard.tsx'), /variant="primary"/);
  assert.match(readSrc('pages/CategoryDetailPage.tsx'), /variant="primary"/);
});
