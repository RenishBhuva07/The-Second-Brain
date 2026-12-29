import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/database.ts';
import {
  describeChronicleEvent,
  fetchNeuralChronicleEvents,
  formatChronicleGroupLabel,
  groupChronicleEntriesByDate,
  isNeuralChronicleEventType,
  NEURAL_CHRONICLE_DISPLAY_LIMIT,
  notifyNeuralChronicleChanged,
  subscribeNeuralChronicleRefresh,
  type NeuralChronicleEntry,
  type NeuralChronicleEventType,
} from '../src/lib/supabase/neuralChronicleService.ts';

const ALL_EVENT_TYPES: NeuralChronicleEventType[] = [
  'NOTE_CREATED',
  'NOTE_UPDATED',
  'NOTE_DELETED',
  'NOTE_RESTORED',
  'NOTE_VERSION_RESTORED',
  'NOTE_READ',
  'NOTE_MARKED_LEARNED',
  'NOTE_MARKED_UNLEARNED',
  'REVISION_COMPLETED',
  'BOOKMARK_ADDED',
  'BOOKMARK_REMOVED',
  'FAVORITE_ADDED',
  'FAVORITE_REMOVED',
  'GOAL_CREATED',
  'GOAL_UPDATED',
  'GOAL_ACTIVATED',
  'GOAL_DEACTIVATED',
  'GOAL_ARCHIVED',
  'GOAL_RESTORED',
  'GOAL_DELETED',
  'SIGNED_IN',
  'SIGNED_OUT',
  'OTHER_SESSIONS_REVOKED',
  'ALL_SESSIONS_REVOKED',
  'DEVICE_REGISTERED',
  'DEVICE_RENAMED',
];

function createMockChronicleClient(options: {
  rows?: Array<Record<string, unknown>>;
  error?: { message: string } | null;
  onQuery?: (meta: { limit: number; orders: Array<{ col: string; ascending: boolean }> }) => void;
}) {
  const orders: Array<{ col: string; ascending: boolean }> = [];
  let capturedLimit = 0;

  const queryBuilder = {
    select() {
      return queryBuilder;
    },
    eq() {
      return queryBuilder;
    },
    order(col: string, opts?: { ascending?: boolean }) {
      orders.push({ col, ascending: Boolean(opts?.ascending) });
      return queryBuilder;
    },
    limit(n: number) {
      capturedLimit = n;
      options.onQuery?.({ limit: capturedLimit, orders });
      return Promise.resolve({
        data: options.error ? null : (options.rows ?? []),
        error: options.error ?? null,
      });
    },
  };

  return {
    from(table: string) {
      assert.equal(table, 'neural_chronicle_events');
      return queryBuilder;
    },
  } as unknown as SupabaseClient<Database>;
}

describe('Neural Chronicle Service', () => {
  it('provides human-readable labels for all 26 supported event types without exposing enum keys', () => {
    assert.equal(ALL_EVENT_TYPES.length, 26);
    for (const evt of ALL_EVENT_TYPES) {
      assert.equal(isNeuralChronicleEventType(evt), true);
      const label = describeChronicleEvent(evt);
      assert.ok(label.length > 0);
      assert.ok(!label.includes('_'), `Label "${label}" must not expose raw enum key`);
    }
    assert.equal(isNeuralChronicleEventType('UNKNOWN_EVENT'), false);
    assert.equal(describeChronicleEvent('UNKNOWN_EVENT'), 'Workspace activity');
  });

  it('fetches latest 20 events ordered by occurred_at DESC, id DESC directly from Supabase', async () => {
    let queryMeta: { limit: number; orders: Array<{ col: string; ascending: boolean }> } | null = null;
    const client = createMockChronicleClient({
      onQuery: (meta) => {
        queryMeta = meta;
      },
      rows: [
        {
          id: 'evt-2',
          event_type: 'NOTE_UPDATED',
          resource_type: 'note',
          resource_id: 'note-1',
          resource_title: 'Event Loop',
          resource_slug: 'javascript-event-loop',
          device_id: 'dev-1',
          device_name_snapshot: 'MacBook Pro',
          occurred_at: '2026-12-27T10:00:00.000Z',
        },
        {
          id: 'evt-1',
          event_type: 'SIGNED_IN',
          resource_type: 'session',
          resource_id: 'sess-1',
          resource_title: 'PIN unlock',
          resource_slug: null,
          device_id: null,
          device_name_snapshot: '',
          occurred_at: '2026-12-27T09:00:00.000Z',
        },
      ],
    });

    const entries = await fetchNeuralChronicleEvents({
      userId: 'user-123',
      client,
    });

    assert.ok(queryMeta);
    assert.equal(queryMeta.limit, NEURAL_CHRONICLE_DISPLAY_LIMIT);
    assert.deepEqual(queryMeta.orders, [
      { col: 'occurred_at', ascending: false },
      { col: 'id', ascending: false },
    ]);

    assert.equal(entries.length, 2);
    assert.equal(entries[0].eventType, 'NOTE_UPDATED');
    assert.equal(entries[0].deviceName, 'MacBook Pro');
    assert.equal(entries[1].deviceName, 'Unknown device');
  });

  it('throws on Supabase error and never returns fabricated fallback data', async () => {
    const client = createMockChronicleClient({
      error: { message: 'connection refused' },
    });

    await assert.rejects(
      () => fetchNeuralChronicleEvents({ userId: 'user-123', client }),
      /Unable to load Neural Chronicle/
    );
  });

  it('supports in-memory refresh subscription without browser storage', () => {
    let calls = 0;
    const unsubscribe = subscribeNeuralChronicleRefresh(() => {
      calls += 1;
    });
    notifyNeuralChronicleChanged();
    assert.equal(calls, 1);
    unsubscribe();
    notifyNeuralChronicleChanged();
    assert.equal(calls, 1);
  });
});

describe('Neural Chronicle Online-Only & Security Invariants', () => {
  it('contains zero localStorage, sessionStorage, or indexedDB usage in Chronicle modules', () => {
    const serviceSrc = fs.readFileSync(
      path.resolve('src/lib/supabase/neuralChronicleService.ts'),
      'utf8'
    );
    const componentSrc = fs.readFileSync(
      path.resolve('src/components/dashboard/NeuralChronicle.tsx'),
      'utf8'
    );

    for (const src of [serviceSrc, componentSrc]) {
      assert.equal(/\b(localStorage|sessionStorage|indexedDB)\s*[.(]/i.test(src), false);
    }
  });

  it('groups entries by local calendar date with Today, Yesterday, and formatted older dates', () => {
    const now = new Date(2026, 11, 27, 15, 0, 0).getTime();
    const todayTs = new Date(2026, 11, 27, 14, 40, 0).getTime();
    const yesterdayTs = new Date(2026, 11, 26, 11, 15, 0).getTime();
    const olderTs = new Date(2026, 11, 20, 9, 5, 0).getTime();

    const sample: NeuralChronicleEntry[] = [
      {
        id: '1',
        eventType: 'NOTE_UPDATED',
        resourceType: 'note',
        resourceId: 'n1',
        resourceTitle: 'Recursion',
        resourceSlug: 'dsa-recursion',
        deviceId: 'd1',
        deviceName: "Renish's MacBook",
        occurredAt: todayTs,
      },
      {
        id: '2',
        eventType: 'BOOKMARK_ADDED',
        resourceType: 'note',
        resourceId: 'n2',
        resourceTitle: 'Closures',
        resourceSlug: 'javascript-closures',
        deviceId: 'd1',
        deviceName: "Renish's MacBook",
        occurredAt: yesterdayTs,
      },
      {
        id: '3',
        eventType: 'SIGNED_IN',
        resourceType: 'session',
        resourceId: 's1',
        resourceTitle: 'PIN unlock',
        resourceSlug: null,
        deviceId: null,
        deviceName: 'Safari on iOS',
        occurredAt: olderTs,
      },
    ];

    const groups = groupChronicleEntriesByDate(sample, now);
    assert.equal(groups.length, 3);
    assert.equal(groups[0].label, formatChronicleGroupLabel('2026-12-27', now));
    assert.match(groups[0].label, /^Today, December 27$/);
    assert.match(groups[1].label, /^Yesterday, December 26$/);
    assert.match(groups[2].label, /^December 20, 2026$/);
  });

  it('routes /chronicle to NeuralChroniclePage and keeps Dashboard free of embedded Chronicle card', () => {
    const dashboardSrc = fs.readFileSync(path.resolve('src/pages/DashboardPage.tsx'), 'utf8');
    const appSrc = fs.readFileSync(path.resolve('src/App.tsx'), 'utf8');
    const pageSrc = fs.readFileSync(path.resolve('src/pages/NeuralChroniclePage.tsx'), 'utf8');
    const componentSrc = fs.readFileSync(path.resolve('src/components/dashboard/NeuralChronicle.tsx'), 'utf8');

    assert.match(dashboardSrc, /navigate\('\/chronicle'\)/);
    assert.match(dashboardSrc, /aria-label="Open Neural Chronicle"/);
    assert.equal(dashboardSrc.includes('<NeuralChronicle'), false);
    assert.match(appSrc, /path="\/chronicle"/);
    assert.match(pageSrc, /<NeuralChronicle/);
    assert.equal(componentSrc.includes('View all'), false);
  });

  it('enforces read-only RLS, restricted SECURITY DEFINER functions, and 100-row retention in migration', () => {
    const sql = fs.readFileSync(
      path.resolve('supabase/migrations/20261227000002_neural_chronicle.sql'),
      'utf8'
    );

    assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
    assert.match(sql, /REVOKE ALL ON public\.neural_chronicle_events FROM PUBLIC, anon, authenticated/);
    assert.match(sql, /GRANT SELECT ON public\.neural_chronicle_events TO authenticated/);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.record_neural_chronicle_event[\s\S]*FROM PUBLIC, anon, authenticated/);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.resolve_chronicle_device_attribution[\s\S]*FROM PUBLIC, anon, authenticated/);
    assert.match(sql, /SET search_path = public, auth, pg_temp/);
    assert.match(sql, /LIMIT 100/);
  });

  it('preserves NOTE_UPDATED Neural Chronicle recording in save_note_with_version defaults fix migration and skips unchanged or rejected saves', () => {
    const chronicleSql = fs.readFileSync(
      path.resolve('supabase/migrations/20261227000002_neural_chronicle.sql'),
      'utf8'
    );
    const hotfixSql = fs.readFileSync(
      path.resolve('supabase/migrations/20261228000000_fix_save_note_with_version_defaults.sql'),
      'utf8'
    );

    const extractSaveFn = (source: string) => {
      const start = source.indexOf('CREATE OR REPLACE FUNCTION public.save_note_with_version(');
      assert.notEqual(start, -1, 'save_note_with_version definition must exist');
      const end = source.indexOf('$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, pg_temp;', start);
      assert.notEqual(end, -1, 'save_note_with_version terminator must exist');
      return source.slice(start, end);
    };

    const chronicleFn = extractSaveFn(chronicleSql);
    const hotfixFn = extractSaveFn(hotfixSql);

    // 1. Hotfix preserves NOTE_UPDATED chronicle recording after UPDATE ... RETURNING and before RETURN v_result
    const updateIdx = hotfixFn.indexOf('RETURNING to_jsonb(public.user_notes.*) INTO v_result;');
    const chronicleCallIdx = hotfixFn.indexOf("PERFORM public.record_neural_chronicle_event(\n    v_user_id,\n    'NOTE_UPDATED',");
    const returnIdx = hotfixFn.lastIndexOf('RETURN v_result;');
    assert.ok(updateIdx > 0 && chronicleCallIdx > updateIdx && returnIdx > chronicleCallIdx);

    // 2. Unchanged early-return and version conflict check appear BEFORE chronicle recording
    const conflictIdx = hotfixFn.indexOf('IF p_expected_version IS NOT NULL AND v_existing_note.version <> p_expected_version THEN');
    const unchangedIdx = hotfixFn.indexOf('IF v_is_unchanged THEN\n    RETURN to_jsonb(v_existing_note);');
    assert.ok(conflictIdx > 0 && unchangedIdx > conflictIdx && chronicleCallIdx > unchangedIdx);

    // 3. Body after DECLARE/BEGIN is functionally identical to 20261227000002_neural_chronicle.sql
    const normalize = (s: string) => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();
    const chronicleBody = chronicleFn.slice(chronicleFn.indexOf('RETURNS JSONB AS $$'));
    const hotfixBody = hotfixFn.slice(hotfixFn.indexOf('RETURNS JSONB AS $$'));
    assert.equal(normalize(hotfixBody), normalize(chronicleBody));
  });
});
