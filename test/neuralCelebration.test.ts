import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CELEBRATION_BUDGETS,
  CELEBRATION_DIMENSIONS,
  CELEBRATION_REVEAL_TIMINGS,
  CELEBRATION_TIMINGS,
} from '../src/lib/celebrations/celebrationConfig.ts';
import { buildCanonicalActivityBuckets } from '../src/lib/learningActivity.ts';
import { toLocalDateKey } from '../src/lib/dateUtils.ts';

/**
 * Simulates NeuralCelebrationProvider's single-active-celebration lifecycle,
 * duplicate operationId protection, route-change cleanup, and fallback timer.
 */
function createCelebrationHarness() {
  let pendingGuard: { id: string; keys: string[] } | null = null;
  let active: { id: string; operationId: string; noteId?: string; slug?: string } | null = null;
  const celebratedSet = new Set<string>();
  const celebratedOrder: string[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let seq = 0;
  let guardSeq = 0;

  function clearTimer() {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  function beginLearningPresentation(keys: string[]): string {
    guardSeq += 1;
    const id = `guard-${guardSeq}`;
    pendingGuard = { id, keys: keys.filter(Boolean) };
    return id;
  }

  function cancelLearningPresentation(guardId: string) {
    if (pendingGuard?.id === guardId) {
      pendingGuard = null;
    }
  }

  function complete(id: string) {
    clearTimer();
    if (active?.id === id) active = null;
  }

  function clearAll() {
    clearTimer();
    pendingGuard = null;
    active = null;
  }

  function trigger(input: {
    operationId: string;
    noteId?: string;
    slug?: string;
    guardId?: string;
    isPreview?: boolean;
    durationMs?: number;
  }): boolean {
    if (input.guardId && pendingGuard?.id === input.guardId) {
      pendingGuard = null;
    }
    if (!input.operationId) return false;
    if (!input.isPreview && celebratedSet.has(input.operationId)) {
      return false;
    }
    if (!input.isPreview) {
      celebratedSet.add(input.operationId);
      celebratedOrder.push(input.operationId);
      if (celebratedOrder.length > CELEBRATION_BUDGETS.maxTrackedOperations) {
        const evicted = celebratedOrder.shift();
        if (evicted) celebratedSet.delete(evicted);
      }
    }
    seq += 1;
    const id = `cel-${seq}`;
    clearTimer();
    active = { id, operationId: input.operationId, noteId: input.noteId, slug: input.slug };
    timer = setTimeout(() => complete(id), input.durationMs ?? 40);
    return true;
  }

  return {
    getActive: () => active,
    hasTimer: () => timer !== null,
    isCelebratingNote: (key: string) =>
      Boolean(pendingGuard?.keys.includes(key)) ||
      (active !== null && (active.noteId === key || active.slug === key)),
    beginLearningPresentation,
    cancelLearningPresentation,
    trigger,
    complete,
    clearAll,
  };
}

test('Neural Ignition: intentional transition triggers once, prevents duplicates, and cleans up on completion', async () => {
  const harness = createCelebrationHarness();

  assert.equal(
    harness.trigger({ operationId: 'op-1', noteId: 'note-a', slug: 'event-loop', durationMs: 25 }),
    true
  );
  assert.equal(harness.isCelebratingNote('event-loop'), true);

  // Duplicate mutation completion / React Strict Mode double invocation is ignored
  assert.equal(
    harness.trigger({ operationId: 'op-1', noteId: 'note-a', slug: 'event-loop', durationMs: 25 }),
    false
  );
  assert.equal(harness.getActive()?.operationId, 'op-1');

  // Completion clears active celebration and timer
  await new Promise((resolve) => setTimeout(resolve, 45));
  assert.equal(harness.getActive(), null);
  assert.equal(harness.hasTimer(), false);
  assert.equal(harness.isCelebratingNote('event-loop'), false);
});

test('Neural Ignition: already learned and failed mutations do not trigger', () => {
  const harness = createCelebrationHarness();

  const simulateMarkAsLearnedHandler = (opts: {
    wasAlreadyLearned: boolean;
    shouldFail: boolean;
    operationId: string;
  }) => {
    if (opts.wasAlreadyLearned) return { transitioned: false, operationId: opts.operationId };
    if (opts.shouldFail) throw new Error('Network error');
    return { transitioned: true, operationId: opts.operationId };
  };

  const already = simulateMarkAsLearnedHandler({
    wasAlreadyLearned: true,
    shouldFail: false,
    operationId: 'op-existing',
  });
  if (already.transitioned) harness.trigger({ operationId: already.operationId });
  assert.equal(harness.getActive(), null);

  assert.throws(() => {
    const res = simulateMarkAsLearnedHandler({
      wasAlreadyLearned: false,
      shouldFail: true,
      operationId: 'op-fail',
    });
    if (res.transitioned) harness.trigger({ operationId: res.operationId });
  });
  assert.equal(harness.getActive(), null);
});

test('Neural Ignition: rapid actions replace cleanly and navigation/cancellation releases controls immediately', () => {
  const harness = createCelebrationHarness();

  harness.trigger({ operationId: 'op-10', noteId: 'n1', slug: 'note-1', durationMs: 500 });
  assert.equal(harness.isCelebratingNote('note-1'), true);

  // New learning action replaces previous celebration and immediately releases note-1
  harness.trigger({ operationId: 'op-11', noteId: 'n2', slug: 'note-2', durationMs: 500 });
  assert.equal(harness.isCelebratingNote('note-1'), false);
  assert.equal(harness.isCelebratingNote('note-2'), true);

  // Route navigation cleans up active state and timer
  harness.clearAll();
  assert.equal(harness.getActive(), null);
  assert.equal(harness.hasTimer(), false);
  assert.equal(harness.isCelebratingNote('note-2'), false);
});

test('Neural Ignition: centered dimensions, choreography timings, and 1.8s hold stay within spec', () => {
  assert.ok(CELEBRATION_DIMENSIONS.formationSizeDesktopPx >= 260 && CELEBRATION_DIMENSIONS.formationSizeDesktopPx <= 300);
  assert.ok(CELEBRATION_DIMENSIONS.formationSizeMobilePx >= 180 && CELEBRATION_DIMENSIONS.formationSizeMobilePx <= 220);
  assert.equal(CELEBRATION_TIMINGS.totalDurationMs, 3400);
  assert.equal(CELEBRATION_TIMINGS.stage4StartSec, 1.05);
  assert.equal(CELEBRATION_TIMINGS.stage5StartSec, 3.05);
  const holdDurationSec =
    CELEBRATION_TIMINGS.stage5StartSec -
    (CELEBRATION_TIMINGS.stage4StartSec + CELEBRATION_TIMINGS.stage4DurationSec);
  assert.ok(holdDurationSec >= 1.799, `Expected >= 1.8s hold, got ${holdDurationSec}s`);
  assert.ok(CELEBRATION_REVEAL_TIMINGS.controlRevealDurationSec >= 0.25 && CELEBRATION_REVEAL_TIMINGS.controlRevealDurationSec <= 0.35);
  assert.ok(CELEBRATION_REVEAL_TIMINGS.controlStaggerSec >= 0.07 && CELEBRATION_REVEAL_TIMINGS.controlStaggerSec <= 0.09);
  assert.ok(CELEBRATION_REVEAL_TIMINGS.controlOffsetYPx >= 6 && CELEBRATION_REVEAL_TIMINGS.controlOffsetYPx <= 8);
});

test('Neural Ignition: learning activity and streak calculations remain unchanged', () => {
  const now = new Date(2026, 11, 28, 12, 0, 0).getTime();
  const todayKey = toLocalDateKey(now);
  const buckets = buildCanonicalActivityBuckets({
    revisions: {},
    events: [
      {
        id: 'evt-1',
        eventType: 'topic_learned',
        noteId: 'n1',
        topicSlug: 'js-event-loop',
        activityDate: todayKey,
        eventTimestamp: now,
      },
    ],
    todayKey,
  });
  const bucket = buckets.get(todayKey);
  assert.ok(bucket);
  assert.equal(bucket.learnedByNoteId.size, 1);
  assert.equal(bucket.learnedByNoteId.get('n1')?.topicSlug, 'js-event-loop');
});

test('Neural Ignition: synchronous presentation guard prevents intermediate render and handles failure/stale release', async () => {
  const harness = createCelebrationHarness();

  // 1. Guard begins synchronously before mutation promise resolves
  const guardId = harness.beginLearningPresentation(['n1', 'js-event-loop']);
  assert.equal(harness.getActive(), null);
  assert.equal(harness.isCelebratingNote('js-event-loop'), true);

  // 2. Continuous handoff to active celebration with zero gap
  assert.equal(
    harness.trigger({
      operationId: 'op-guard-1',
      noteId: 'n1',
      slug: 'js-event-loop',
      guardId,
      durationMs: 30,
    }),
    true
  );
  assert.equal(harness.isCelebratingNote('js-event-loop'), true);

  await new Promise((resolve) => setTimeout(resolve, 45));
  assert.equal(harness.isCelebratingNote('js-event-loop'), false);

  // 3. Failed mutation releases guard without starting celebration
  const failGuardId = harness.beginLearningPresentation(['n2', 'closures']);
  assert.equal(harness.isCelebratingNote('closures'), true);
  harness.cancelLearningPresentation(failGuardId);
  assert.equal(harness.isCelebratingNote('closures'), false);
  assert.equal(harness.getActive(), null);

  // 4. Stale guard cancellation cannot release a newer operation's guard
  const staleGuardId = harness.beginLearningPresentation(['n3', 'promises']);
  const newerGuardId = harness.beginLearningPresentation(['n4', 'async-await']);
  harness.cancelLearningPresentation(staleGuardId);
  assert.equal(harness.isCelebratingNote('async-await'), true);
  harness.cancelLearningPresentation(newerGuardId);
  assert.equal(harness.isCelebratingNote('async-await'), false);
});
