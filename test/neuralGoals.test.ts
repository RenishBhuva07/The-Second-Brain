import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { categories as builtinCategories, getCategory, setDynamicCategories } from '../src/data/categories.ts';
import {
  CURATED_UNUSED_ACCENT_PRESETS,
  findNearIdenticalAccent,
  getAvailableAccentPresets,
  isAccentColorTaken,
  normalizeCategoryAccentStrict,
  resolveCategoryIconForName,
} from '../src/lib/categoryIcons.ts';
import {
  buildBuiltinCategoryRecords,
  normalizeCategorySlug,
  selectTopUpcomingGoals,
  toResolvedCategory,
  validateCategorySlug,
} from '../src/lib/categoryRegistry.ts';
import {
  extractReferenceDomain,
  inferReferenceResourceType,
  sanitizeNeuralReferences,
  validateAndNormalizeReferenceUrl,
  validateNeuralReference,
} from '../src/lib/neuralReferences.ts';
import {
  activateNeuralGoalRecord,
  archiveUserCategoryRecord,
  createNeuralGoalRecord,
  deactivateNeuralGoalRecord,
  deletePlannedGoalRecord,
  reorderNeuralGoalsRecords,
  restoreUserCategoryRecord,
  updateUserCategoryRecord,
} from '../src/lib/supabase/categoryService.ts';
import { getRelatedCategories } from '../src/lib/classification.ts';
import { createMemoryNotesDb } from '../src/lib/notesIndexedDb.ts';
import { evaluateAllCategories } from '../src/lib/categoryEvaluation.ts';
import type { NeuralReference, UserCategoryRecord } from '../src/types/category.ts';
import type { Note } from '../src/types/content.ts';

const TEST_USER_ID = 'local-owner';

test('1. Built-in 8 categories initialize intact with isBuiltin=true, activatedAt=null, and empty references', () => {
  const builtins = buildBuiltinCategoryRecords(TEST_USER_ID);
  assert.equal(builtins.length, 8);
  assert.deepEqual(
    builtins.map((b) => b.slug),
    builtinCategories.map((c) => c.slug)
  );
  for (const item of builtins) {
    assert.equal(item.status, 'active');
    assert.equal(item.isBuiltin, true);
    assert.equal(item.activatedAt, null);
    assert.deepEqual(item.references, []);
  }
});

test('2. Slug normalization and validation reject duplicates and reserved slugs', () => {
  const builtins = buildBuiltinCategoryRecords(TEST_USER_ID);
  assert.equal(normalizeCategorySlug('  Artificial Intelligence & ML! '), 'artificial-intelligence-ml');

  const dup = validateCategorySlug('javascript', builtins);
  assert.equal(dup.valid, false);

  const reserved = validateCategorySlug('neural-goals', builtins);
  assert.equal(reserved.valid, false);

  const ok = validateCategorySlug('artificial-intelligence', builtins);
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'artificial-intelligence');
});

test('3. Goal lifecycle: create, edit, reorder, activate (idempotent), archive, restore, delete with references & unique colors', async () => {
  let records: UserCategoryRecord[] = buildBuiltinCategoryRecords(TEST_USER_ID);

  await assert.rejects(
    () => createNeuralGoalRecord(TEST_USER_ID, { name: '   ' }, records),
    /Goal name is required/
  );

  const refs: NeuralReference[] = [
    { id: 'ref-1', title: 'Stanford CS221', url: 'https://stanford-cs221.github.io/' },
  ];

  const aiGoal = await createNeuralGoalRecord(
    TEST_USER_ID,
    {
      name: 'Artificial Intelligence',
      icon: 'brain-circuit',
      accentColor: '#0D9488',
      priority: 'high',
      learningTimeline: 'next',
      references: refs,
    },
    records
  );
  records = [...records, aiGoal];
  assert.equal(aiGoal.status, 'planned');
  assert.equal(aiGoal.slug, 'artificial-intelligence');
  assert.equal(aiGoal.accentColor, '#0D9488');
  assert.equal(aiGoal.references.length, 1);

  // Duplicate accent color rejected
  await assert.rejects(
    () =>
      createNeuralGoalRecord(
        TEST_USER_ID,
        { name: 'Rust', accentColor: '#0d9488' },
        records
      ),
    /already assigned/
  );

  const pgGoal = await createNeuralGoalRecord(
    TEST_USER_ID,
    {
      name: 'PostgreSQL',
      priority: 'medium',
      learningTimeline: 'later',
      icon: 'database',
      accentColor: '#9333EA',
    },
    records
  );
  records = [...records, pgGoal];

  // Edit planned goal (including slug while planned)
  const editedAi = await updateUserCategoryRecord(
    TEST_USER_ID,
    aiGoal.id,
    { slug: 'ai-systems' },
    records
  );
  records = records.map((r) => (r.id === aiGoal.id ? editedAi : r));
  assert.equal(editedAi.slug, 'ai-systems');

  // Reorder planned goals without touching built-in active order
  records = await reorderNeuralGoalsRecords(TEST_USER_ID, [pgGoal.id, aiGoal.id], records);
  const reorderedPg = records.find((r) => r.id === pgGoal.id)!;
  const reorderedAi = records.find((r) => r.id === aiGoal.id)!;
  assert.ok(reorderedPg.orderIndex < reorderedAi.orderIndex);
  assert.equal(records.find((r) => r.slug === 'javascript')?.orderIndex, 0);

  // Activate AI goal (planned -> active) preserving references and color
  const activatedAi = await activateNeuralGoalRecord(TEST_USER_ID, aiGoal.id, records);
  records = records.map((r) => (r.id === aiGoal.id ? activatedAi : r));
  assert.equal(activatedAi.status, 'active');
  assert.equal(activatedAi.id, aiGoal.id);
  assert.equal(activatedAi.slug, 'ai-systems');
  assert.equal(activatedAi.accentColor, '#0D9488');
  assert.deepEqual(activatedAi.references, refs);
  assert.ok(activatedAi.activatedAt !== null);

  // Idempotent repeated activation
  const reactivatedAi = await activateNeuralGoalRecord(TEST_USER_ID, aiGoal.id, records);
  assert.equal(reactivatedAi.id, activatedAi.id);
  assert.equal(reactivatedAi.activatedAt, activatedAi.activatedAt);

  // Slug is locked after activation
  const afterEdit = await updateUserCategoryRecord(
    TEST_USER_ID,
    aiGoal.id,
    { slug: 'should-not-change', name: 'AI Engineering' },
    records
  );
  assert.equal(afterEdit.slug, 'ai-systems');
  assert.equal(afterEdit.name, 'AI Engineering');

  // Built-in categories can update references safely without mutating identity
  const updatedJs = await updateUserCategoryRecord(
    TEST_USER_ID,
    'builtin-javascript',
    {
      references: [{ id: 'js-mdn', title: 'MDN JavaScript', url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript' }],
    },
    records
  );
  assert.equal(updatedJs.references.length, 1);
  assert.equal(updatedJs.accentColor, '#E8A43A');

  // Archive & restore active custom category preserves color & references
  const archivedAi = await archiveUserCategoryRecord(TEST_USER_ID, aiGoal.id, records);
  records = records.map((r) => (r.id === aiGoal.id ? archivedAi : r));
  assert.equal(archivedAi.status, 'archived');
  assert.equal(isAccentColorTaken('#0D9488', records), true);

  const restoredAi = await restoreUserCategoryRecord(TEST_USER_ID, aiGoal.id, records);
  assert.equal(restoredAi.status, 'active');
  assert.equal(restoredAi.accentColor, '#0D9488');

  // Delete purely planned goal releases its color
  await deletePlannedGoalRecord(TEST_USER_ID, pgGoal.id, records);
  records = records.filter((r) => r.id !== pgGoal.id);
  assert.equal(isAccentColorTaken('#9333EA', records), false);
});

test('4. Intelligent keyword-based icon resolution & fallback', () => {
  assert.equal(resolveCategoryIconForName('Artificial Intelligence'), 'brain-circuit');
  assert.equal(resolveCategoryIconForName('  machine   learning '), 'brain-circuit');
  assert.equal(resolveCategoryIconForName('PostgreSQL & MySQL'), 'database');
  assert.equal(resolveCategoryIconForName('AWS Cloud Computing'), 'cloud');
  assert.equal(resolveCategoryIconForName('Docker & Kubernetes'), 'boxes');
  assert.equal(resolveCategoryIconForName('Cybersecurity'), 'shield-check');
  assert.equal(resolveCategoryIconForName('Git & GitHub'), 'git-branch');
  assert.equal(resolveCategoryIconForName('Python Programming'), 'code-2');
  assert.equal(resolveCategoryIconForName('DevOps'), 'workflow');
  assert.equal(resolveCategoryIconForName('Networking'), 'network');
  assert.equal(resolveCategoryIconForName('Mobile Development'), 'smartphone');
  assert.equal(resolveCategoryIconForName('Embedded Systems'), 'cpu');
  assert.equal(resolveCategoryIconForName('Robotics'), 'bot');
  assert.equal(resolveCategoryIconForName('Quantum Basket Weaving'), 'sparkles');

  // Language-learning subjects, native names, and phrases
  for (const lang of [
    'German', 'Learn German', 'Deutsch', 'English', 'Spoken English',
    'English Grammar', 'French', 'Français', 'Spanish', 'Español',
    'Japanese', '日本語', 'Hindi', 'हिन्दी', 'Gujarati', 'ગુજરાતી',
  ]) {
    assert.equal(resolveCategoryIconForName(lang), 'languages', `Expected languages for ${lang}`);
  }

  // Non-technical universal knowledge domains
  assert.equal(resolveCategoryIconForName('Mathematics'), 'calculator');
  assert.equal(resolveCategoryIconForName('Physics'), 'orbit');
  assert.equal(resolveCategoryIconForName('Chemistry'), 'flask-conical');
  assert.equal(resolveCategoryIconForName('Biology'), 'dna');
  assert.equal(resolveCategoryIconForName('History'), 'landmark');
  assert.equal(resolveCategoryIconForName('Geography'), 'map');
  assert.equal(resolveCategoryIconForName('Finance'), 'trending-up');
  assert.equal(resolveCategoryIconForName('Psychology'), 'brain');
  assert.equal(resolveCategoryIconForName('Art'), 'palette');
  assert.equal(resolveCategoryIconForName('UI/UX Design'), 'pen-tool');
  assert.equal(resolveCategoryIconForName('Music Theory'), 'music');
  assert.equal(resolveCategoryIconForName('Photography'), 'camera');
  assert.equal(resolveCategoryIconForName('Business Strategy'), 'briefcase');
  assert.equal(resolveCategoryIconForName('Communication'), 'message-square');
  assert.equal(resolveCategoryIconForName('Literature'), 'book-open');
});

test('5. Unique accent color architecture: 5 unused presets, validation, and near-identical warning', () => {
  const builtins = buildBuiltinCategoryRecords(TEST_USER_ID);
  assert.equal(CURATED_UNUSED_ACCENT_PRESETS.length, 5);

  const available = getAvailableAccentPresets(builtins);
  assert.equal(available.length, 5);
  for (const preset of available) {
    assert.equal(isAccentColorTaken(preset.hex, builtins), false);
  }

  assert.equal(normalizeCategoryAccentStrict('#0284c7'), '#0284C7');
  assert.equal(normalizeCategoryAccentStrict('transparent'), null);
  assert.equal(normalizeCategoryAccentStrict('not-a-color'), null);
  assert.equal(isAccentColorTaken('#e8a43a', builtins), true);

  // Near-identical color check against JavaScript (#E8A43A)
  const near = findNearIdenticalAccent('#E8A63C', builtins);
  assert.ok(near);
  assert.equal(near.name, 'JavaScript');
});

test('6. Neural References validation, duplicate detection, and resource type inference', () => {
  const existing: NeuralReference[] = [
    { id: '1', title: 'React Docs', url: 'https://react.dev/learn?topic=hooks' },
  ];

  // Unsafe protocol rejected
  const jsProto = validateAndNormalizeReferenceUrl('javascript:alert(1)');
  assert.equal(jsProto.valid, false);

  // Malformed URL rejected
  const badUrl = validateAndNormalizeReferenceUrl('not a url');
  assert.equal(badUrl.valid, false);

  // Duplicate URL rejected (case-insensitive host + trailing slash)
  const dupCheck = validateNeuralReference(
    { title: 'Duplicate React', url: 'HTTPS://REACT.DEV/learn?topic=hooks' },
    existing
  );
  assert.equal(dupCheck.valid, false);

  // Different query param allowed
  const diffQuery = validateNeuralReference(
    { title: 'React State', url: 'https://react.dev/learn?topic=state' },
    existing
  );
  assert.equal(diffQuery.valid, true);

  // Resource type inference
  assert.equal(inferReferenceResourceType('https://www.youtube.com/watch?v=123').type, 'video');
  assert.equal(inferReferenceResourceType('https://github.com/facebook/react').type, 'repo');
  assert.equal(inferReferenceResourceType('https://react.dev/reference/react').type, 'docs');
  assert.equal(inferReferenceResourceType('https://www.coursera.org/learn/ml').type, 'course');
  assert.equal(inferReferenceResourceType('https://roadmap.sh/postgresql').type, 'roadmap');
  assert.equal(inferReferenceResourceType('https://example.com/guide').type, 'link');

  // Sanitize filters out invalid entries
  const sanitized = sanitizeNeuralReferences([
    { id: 'a', title: 'Valid', url: 'https://python.org' },
    { id: 'b', title: 'Unsafe', url: 'javascript:void(0)' },
    { id: 'c', title: 'Dup', url: 'https://python.org/' },
  ]);
  assert.equal(sanitized.length, 1);
});

test('7. Dynamic category resolution & learning evaluation isolation', async () => {
  const builtins = buildBuiltinCategoryRecords(TEST_USER_ID);
  const customGoal = await createNeuralGoalRecord(
    TEST_USER_ID,
    { name: 'Rust Systems', icon: 'cpu', accentColor: '#06B6D4' },
    builtins
  );

  const activeBefore = builtins.map(toResolvedCategory);
  const evalBefore = evaluateAllCategories(activeBefore, [], {
    readingProgress: {},
    learningStates: {},
    revisions: {},
  });
  assert.equal(evalBefore.categories.length, 8);
  assert.equal(evalBefore.global.totalTopics, 0);

  const activated = await activateNeuralGoalRecord(TEST_USER_ID, customGoal.id, [
    ...builtins,
    customGoal,
  ]);
  const allResolved = [...builtins, activated].map(toResolvedCategory);
  setDynamicCategories(allResolved);

  const resolvedFromRegistry = getCategory('rust-systems');
  assert.ok(resolvedFromRegistry);
  assert.equal(resolvedFromRegistry.title, 'Rust Systems');
  assert.equal(resolvedFromRegistry.accent, '#06B6D4');

  const evalAfter = evaluateAllCategories(allResolved, [], {
    readingProgress: {},
    learningStates: {},
    revisions: {},
  });
  assert.equal(evalAfter.categories.length, 9);
  const rustEval = evalAfter.categories.find((c) => c.categorySlug === 'rust-systems')!;
  assert.equal(rustEval.totalTopics, 0);
  assert.equal(rustEval.readingPercent, 0);
  assert.equal(rustEval.learningPercent, 0);
  assert.equal(rustEval.retentionHealth.averageRetention ?? null, null);

  setDynamicCategories([]);
});

test('8. Account-scoped IndexedDB memory store & Dashboard deterministic ordering', async () => {
  const db = createMemoryNotesDb();
  const userABuiltins = buildBuiltinCategoryRecords('user-a');
  const userBBuiltins = buildBuiltinCategoryRecords('user-b');

  await db.replaceUserCategories('user-a', userABuiltins);
  await db.replaceUserCategories('user-b', userBBuiltins.slice(0, 2));

  assert.equal((await db.getAllUserCategories('user-a')).length, 8);
  assert.equal((await db.getAllUserCategories('user-b')).length, 2);

  const g1 = await createNeuralGoalRecord(
    TEST_USER_ID,
    { name: 'Exploring High', priority: 'high', learningTimeline: 'exploring', accentColor: '#0D9488' },
    []
  );
  const g2 = await createNeuralGoalRecord(
    TEST_USER_ID,
    { name: 'Next Low', priority: 'low', learningTimeline: 'next', accentColor: '#9333EA' },
    [g1]
  );
  const g3 = await createNeuralGoalRecord(
    TEST_USER_ID,
    { name: 'Next High', priority: 'high', learningTimeline: 'next', accentColor: '#E11D48' },
    [g1, g2]
  );
  const g4 = await createNeuralGoalRecord(
    TEST_USER_ID,
    { name: 'Later Medium', priority: 'medium', learningTimeline: 'later', accentColor: '#06B6D4' },
    [g1, g2, g3]
  );

  const top3 = selectTopUpcomingGoals([g1, g2, g3, g4], 3);
  assert.deepEqual(
    top3.map((g) => g.name),
    ['Next High', 'Next Low', 'Later Medium']
  );

  // Activated Goals semantics: includes all status='active' categories (8 built-ins initially + newly activated)
  const builtins = buildBuiltinCategoryRecords(TEST_USER_ID);
  const initialActivated = builtins.filter((r) => r.status === 'active');
  assert.equal(initialActivated.length, 8);
  const activatedCustom = await activateNeuralGoalRecord(TEST_USER_ID, g1.id, [...builtins, g1]);
  const updatedActivated = [...builtins, activatedCustom].filter((r) => r.status === 'active');
  assert.equal(updatedActivated.length, 9);
});

test('9. NeuralGoalCard portals action menu and references popover above card 3D CTA stacking context', () => {
  const cardSource = fs.readFileSync(
    path.resolve(import.meta.dirname, '../src/components/neuralGoals/NeuralGoalCard.tsx'),
    'utf8'
  );

  // Both menus must be portaled to document.body to escape the card's overflow-hidden and z-10 stacking contexts
  assert.match(cardSource, /import \{ createPortal \} from 'react-dom';/);
  assert.match(cardSource, /createPortal\(menuContent, document\.body\)/);
  assert.match(cardSource, /createPortal\(refsContent, document\.body\)/);

  // Portaled overlays must use fixed viewport-aware positioning and sit above card content (z-[95])
  assert.match(cardSource, /useFloatingPopoverPosition/);
  assert.match(cardSource, /position: 'fixed'/);
  assert.match(cardSource, /z-\[95\]/);

  // Must preserve keyboard navigation, Escape focus restoration, outside pointer dismissal, and drag dismissal
  assert.match(cardSource, /handleMenuKeyDown/);
  assert.match(cardSource, /menuTriggerRef\.current\?\.focus\(\)/);
  assert.match(cardSource, /refsTriggerRef\.current\?\.focus\(\)/);
  assert.match(cardSource, /pointerdown/);
  assert.match(cardSource, /if \(isDragging\)/);
});

test('10. Upcoming NeuralGoalCard redesign: Explore Goal CTA, card navigation, View Goal menu, and no direct Start Learning', () => {
  const cardSource = fs.readFileSync(
    path.resolve(import.meta.dirname, '../src/components/neuralGoals/NeuralGoalCard.tsx'),
    'utf8'
  );

  // Upcoming cards navigate to /neural-goals/:id on body click while ignoring interactive controls
  assert.match(cardSource, /const detailPath = `\/neural-goals\/\$\{goal\.id\}`/);
  assert.match(cardSource, /target\.closest\('button, a, \[role="menu"\], \[role="menuitem"\]'\)/);

  // Primary CTA on Upcoming cards is Explore Goal (not Start Learning)
  assert.match(cardSource, /Explore Goal/);
  assert.doesNotMatch(cardSource, /Start Learning/);

  // Three-dot menu includes View Goal and retains Edit, Archive, Delete
  assert.match(cardSource, /View Goal/);
  assert.match(cardSource, /Archive/);
  assert.match(cardSource, /Delete Goal/);

  // Saved references count is displayed even when zero on planned cards
  assert.match(cardSource, /0 References/);

  // Preserves activated and archived footer actions
  assert.match(cardSource, /Open Category/);
  assert.match(cardSource, /Restore/);
});

test('11. Dedicated detail route, sidebar active state, invalid/archived goal handling, and activation lifecycle', () => {
  const appSource = fs.readFileSync(
    path.resolve(import.meta.dirname, '../src/App.tsx'),
    'utf8'
  );
  const sidebarSource = fs.readFileSync(
    path.resolve(import.meta.dirname, '../src/components/layout/Sidebar.tsx'),
    'utf8'
  );
  const detailSource = fs.readFileSync(
    path.resolve(import.meta.dirname, '../src/pages/NeuralGoalDetailPage.tsx'),
    'utf8'
  );

  // Lazy-loaded detail route registered alongside existing routes
  assert.match(appSource, /NeuralGoalDetailPage/);
  assert.match(appSource, /path="\/neural-goals"/);
  assert.match(appSource, /path="\/neural-goals\/new"/);
  assert.match(appSource, /path="\/neural-goals\/:id"/);
  assert.match(appSource, /path="\/neural-goals\/:id\/edit"/);

  // Sidebar Neural Goals NavItem stays active on nested routes (no `end` prop)
  assert.match(sidebarSource, /to="\/neural-goals"\s+icon=\{Telescope\}/);
  assert.doesNotMatch(sidebarSource, /to="\/neural-goals"\s+end/);

  // Detail page handles invalid IDs, built-in categories, archived restrictions, and duplicate activation guard
  assert.match(detailSource, /Neural Goal not found/);
  assert.match(detailSource, /Built-in Learning Category/);
  assert.match(detailSource, /This goal is currently archived and cannot be activated directly/);
  assert.match(detailSource, /if \(!isPlanned \|\| activationLoading\) return/);
  assert.match(detailSource, /updateCategoryReferences\(goal\.id, nextRefs\)/);
  assert.match(detailSource, /activateGoal\(goal\.id\)/);
  assert.match(detailSource, /navigate\(`\/categories\/\$\{activated\.slug\}`\)/);
  assert.match(detailSource, /<NeuralReferencesEditor/);
  assert.match(detailSource, /<NeuralConfirmDialog/);
  assert.match(detailSource, /pb-\[calc\(7rem\+env\(safe-area-inset-bottom\)\)\]/);
});

test('12. Reference domain extraction, language learning resource inference, and offline multi-tab sync', async () => {
  assert.equal(extractReferenceDomain('https://www.duolingo.com/learn'), 'duolingo.com');
  assert.equal(extractReferenceDomain('https://react.dev/learn'), 'react.dev');
  assert.equal(extractReferenceDomain('not-a-url'), '');

  assert.equal(inferReferenceResourceType('https://www.duolingo.com/course/ja/en').type, 'course');
  assert.equal(inferReferenceResourceType('https://jisho.org/word/猫').type, 'docs');
  assert.equal(inferReferenceResourceType('https://arxiv.org/abs/1706.03762').type, 'article');
  assert.equal(inferReferenceResourceType('https://roadmap.sh/postgresql').type, 'roadmap');

  // Offline / memory IndexedDB persistence preserves references across updates and activation
  const db = createMemoryNotesDb();
  const builtins = buildBuiltinCategoryRecords(TEST_USER_ID);
  const goal = await createNeuralGoalRecord(
    TEST_USER_ID,
    { name: 'Japanese N3', accentColor: '#0D9488', priority: 'high', learningTimeline: 'next' },
    builtins
  );
  const refs: NeuralReference[] = [
    { id: 'ref-jp-1', title: 'Jisho Dictionary', url: 'https://jisho.org/' },
    { id: 'ref-jp-2', title: 'WaniKani', url: 'https://www.wanikani.com/' },
  ];
  const updated = await updateUserCategoryRecord(
    TEST_USER_ID,
    goal.id,
    { references: refs },
    [...builtins, goal]
  );
  await db.replaceUserCategories(TEST_USER_ID, [...builtins, updated]);
  const stored = (await db.getAllUserCategories(TEST_USER_ID)).find((r) => r.id === goal.id);
  assert.equal(stored?.references.length, 2);

  const activated = await activateNeuralGoalRecord(TEST_USER_ID, goal.id, [...builtins, updated]);
  assert.equal(activated.status, 'active');
  assert.deepEqual(activated.references, refs);

  // Verify CategoryContext retains BroadcastChannel multi-tab sync
  const contextSource = fs.readFileSync(
    path.resolve(import.meta.dirname, '../src/context/CategoryContext.tsx'),
    'utf8'
  );
  assert.match(contextSource, /BroadcastChannel/);
  assert.match(contextSource, /second-brain\.categories/);
});

test('13. Reversible Neural Goal lifecycle: Move to Upcoming, reactivation, and dependency blocks', async () => {
  const builtins = buildBuiltinCategoryRecords(TEST_USER_ID);
  const refs: NeuralReference[] = [
    { id: 'ielts-1', title: 'IELTS Official', url: 'https://www.ielts.org/' },
    { id: 'ielts-2', title: 'British Council', url: 'https://takeielts.britishcouncil.org/' },
    { id: 'ielts-3', title: 'Cambridge English', url: 'https://www.cambridgeenglish.org/' },
    { id: 'ielts-4', title: 'IELTS Liz', url: 'https://ieltsliz.com/' },
  ];

  const created = await createNeuralGoalRecord(
    TEST_USER_ID,
    {
      name: 'English IELTS Test',
      icon: 'languages',
      accentColor: '#0D9488',
      priority: 'high',
      learningTimeline: 'next',
      references: refs,
    },
    builtins
  );

  const activated = await activateNeuralGoalRecord(TEST_USER_ID, created.id, [...builtins, created]);
  assert.equal(activated.status, 'active');
  assert.equal(activated.id, created.id);
  assert.equal(activated.slug, 'english-ielts-test');
  assert.equal(activated.references.length, 4);

  // Built-in categories cannot be moved to Upcoming
  await assert.rejects(
    () => deactivateNeuralGoalRecord(TEST_USER_ID, builtins[0].id, [...builtins, activated]),
    /Built-in core categories cannot be moved to Upcoming/
  );

  // Blocked when notes (including archived notes) exist
  const mockNote = {
    meta: {
      slug: 'ielts-speaking-part-1',
      title: 'IELTS Speaking Part 1',
      category: 'english-ielts-test',
      description: '',
      tags: [],
      readingTime: 3,
      isArchived: true,
    },
    content: '',
    rawMarkdown: '',
    codeExamples: 0,
    toc: [],
  } as unknown as Note;

  await assert.rejects(
    () =>
      deactivateNeuralGoalRecord(
        TEST_USER_ID,
        activated.id,
        [...builtins, activated],
        { notes: [mockNote], roadmapSectionsCount: 0 }
      ),
    /still has 1 note/
  );

  // Blocked when a non-empty Neural Roadmap exists
  await assert.rejects(
    () =>
      deactivateNeuralGoalRecord(
        TEST_USER_ID,
        activated.id,
        [...builtins, activated],
        { notes: [], roadmapSectionsCount: 2 }
      ),
    /Neural Roadmap/
  );

  // Allowed when empty: preserves UUID, slug, icon, accentColor, and all 4 references
  const deactivated = await deactivateNeuralGoalRecord(
    TEST_USER_ID,
    activated.id,
    [...builtins, activated],
    { notes: [], roadmapSectionsCount: 0 }
  );
  assert.equal(deactivated.status, 'planned');
  assert.equal(deactivated.id, created.id);
  assert.equal(deactivated.slug, 'english-ielts-test');
  assert.equal(deactivated.icon, 'languages');
  assert.equal(deactivated.accentColor, '#0D9488');
  assert.equal(deactivated.activatedAt, null);
  assert.deepEqual(deactivated.references, refs);

  // Reactivation reuses the exact same record without duplication
  const reactivated = await activateNeuralGoalRecord(
    TEST_USER_ID,
    deactivated.id,
    [...builtins, deactivated]
  );
  assert.equal(reactivated.status, 'active');
  assert.equal(reactivated.id, created.id);
  assert.equal(reactivated.slug, 'english-ielts-test');
  assert.deepEqual(reactivated.references, refs);
});

test('14. Related Categories returns empty for unrelated custom categories while preserving built-in relationships', () => {
  const builtins = buildBuiltinCategoryRecords(TEST_USER_ID).map(toResolvedCategory);
  const englishIelts = toResolvedCategory({
    id: 'goal-ielts',
    userId: TEST_USER_ID,
    name: 'English IELTS',
    slug: 'english-ielts',
    description: '',
    icon: 'languages',
    accentColor: '#0D9488',
    status: 'active',
    priority: 'high',
    learningTimeline: 'next',
    targetStartAt: null,
    references: [],
    activatedAt: null,
    archivedAt: null,
    orderIndex: 8,
    isBuiltin: false,
    subcategories: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  const all = [...builtins, englishIelts];
  assert.deepEqual(getRelatedCategories(englishIelts, all, []), []);

  const jsCategory = builtins.find((c) => c.slug === 'javascript')!;
  const jsRelated = getRelatedCategories(jsCategory, all, []);
  assert.ok(jsRelated.length > 0, 'Built-in categories with shared subcategories remain related');
  assert.ok(!jsRelated.some((c) => c.slug === 'english-ielts'));
});

test('15. Sidebar zero-note Overview, CategoryDetailPage hydration, and SQL migration guards', () => {
  const sidebarSource = fs.readFileSync(
    path.resolve(import.meta.dirname, '../src/components/layout/Sidebar.tsx'),
    'utf8'
  );
  assert.doesNotMatch(sidebarSource, /isExpanded\s*&&\s*hasTopics/);
  assert.match(sidebarSource, /to=\{`\/categories\/\$\{category\.slug\}`\}/);

  const categoryDetailSource = fs.readFileSync(
    path.resolve(import.meta.dirname, '../src/pages/CategoryDetailPage.tsx'),
    'utf8'
  );
  assert.match(categoryDetailSource, /categoryRecord\.status !== 'active'/);
  assert.match(categoryDetailSource, /relatedCategories\.length > 0/);

  const migrationSql = fs.readFileSync(
    path.resolve(
      import.meta.dirname,
      '../supabase/migrations/20261218000000_neural_goal_deactivate_and_guards.sql'
    ),
    'utf8'
  );
  assert.match(migrationSql, /CREATE OR REPLACE FUNCTION public\.lock_active_category_for_write/);
  assert.match(migrationSql, /CREATE OR REPLACE FUNCTION public\.deactivate_neural_goal/);
  assert.match(migrationSql, /CREATE OR REPLACE FUNCTION public\.guard_active_category_for_note/);
  assert.match(migrationSql, /CREATE OR REPLACE FUNCTION public\.guard_active_category_for_roadmap/);
  assert.match(migrationSql, /CREATE OR REPLACE FUNCTION public\.save_category_roadmap/);
  assert.match(migrationSql, /CREATE OR REPLACE FUNCTION public\.toggle_roadmap_topic_completion/);
  assert.match(migrationSql, /CREATE OR REPLACE FUNCTION public\.link_roadmap_topic_note/);
  assert.match(migrationSql, /Cannot write to unknown or deleted category/);
  assert.match(migrationSql, /FOR UPDATE/);
  assert.match(migrationSql, /FOR SHARE/);
});
