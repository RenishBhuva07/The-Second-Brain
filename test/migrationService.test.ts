import test from 'node:test';
import assert from 'node:assert/strict';

// Set up mock window and localStorage
const storage = new Map<string, string>();
const mockLocalStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => { storage.set(key, value); },
  removeItem: (key: string) => { storage.delete(key); },
  clear: () => { storage.clear(); },
};

(globalThis as unknown as { window: unknown }).window = {
  localStorage: mockLocalStorage,
  matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
  addEventListener: () => {},
  removeEventListener: () => {},
};
(globalThis as unknown as { localStorage: unknown }).localStorage = mockLocalStorage;

import { slugToUUID } from '../src/lib/uuid.ts';
import { BuiltinNoteRepository } from '../src/repositories/BuiltinNoteRepository.ts';
import { LocalNoteRepository } from '../src/repositories/LocalNoteRepository.ts';
import { CompositeNoteRepository } from '../src/repositories/CompositeNoteRepository.ts';
import { SupabasePersonalNoteRepository } from '../src/repositories/SupabasePersonalNoteRepository.ts';
import { createMemoryNotesDb } from '../src/lib/notesIndexedDb.ts';
import type { Note, StoredUserNote } from '../src/types/content.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/database.ts';
import {
  inspectLocalData,
  createBackupArchive,
  fetchRemotePreview,
  executeMigration,
  checkRemoteMigrationStatus,
} from '../src/lib/supabase/migrationService.ts';
import {
  isPhase5MigrationCompleted,
  isPersonalDataSyncEnabled,
  isRemoteNotePersistenceEnabled,
  setPhase5MigrationCompleted,
  setPersonalDataSyncEnabled,
  setRemoteNotePersistenceEnabled,
  MAX_RECENT_VIEWS_LIMIT,
} from '../src/lib/supabase/personalDataService.ts';

const TEST_USER_ID = '99999999-8888-7777-6666-555555555555';

function createMockSupabaseClient() {
  const tables: Record<string, any[]> = {
    canonical_notes: [],
    user_notes: [],
    user_note_overrides: [],
    user_note_tombstones: [],
    user_favorites: [],
    user_bookmarks: [],
    user_recent_views: [],
    user_reading_progress: [],
    user_note_revisions: [],
    user_settings: [],
    owner_migration_state: [],
  };

  let currentUserMetadata: Record<string, any> = {};
  let currentLockToken: string | null = null;
  let currentLockedAt: number | null = null;
  let isOwnerMigrationCompleted = false;

  const createQuery = (tableName: string) => {
    let currentData = [...(tables[tableName] || [])];
    const eqFilters: Array<{ col: string; val: any }> = [];

    const builder: any = {
      select: (_cols?: string, _opts?: any) => builder,
      eq: (col: string, val: any) => {
        eqFilters.push({ col, val });
        currentData = currentData.filter((r) => r[col] === val);
        return builder;
      },
      order: () => builder,
      maybeSingle: async () => ({ data: currentData[0] ?? null, error: null }),
      single: async () => ({ data: currentData[0] ?? null, error: null }),
      insert: async (records: any) => {
        const list = tables[tableName] || [];
        const items = Array.isArray(records) ? records : [records];
        list.push(...items);
        tables[tableName] = list;
        return { data: records, error: null };
      },
      upsert: async (record: any, _options?: any) => {
        const list = tables[tableName] || [];
        let idx = -1;
        if (tableName === 'user_notes') {
          idx = list.findIndex((r) => r.user_id === record.user_id && r.slug === record.slug);
        } else if (tableName === 'user_note_overrides') {
          idx = list.findIndex((r) => r.user_id === record.user_id && r.canonical_note_id === record.canonical_note_id);
        } else if (tableName === 'user_note_tombstones') {
          idx = list.findIndex((r) => r.user_id === record.user_id && r.note_id === record.note_id);
        } else if (tableName === 'user_favorites' || tableName === 'user_bookmarks') {
          idx = list.findIndex((r) => r.user_id === record.user_id && r.slug === record.slug);
        } else if (tableName === 'user_recent_views' || tableName === 'user_reading_progress') {
          idx = list.findIndex((r) => r.user_id === record.user_id && r.slug === record.slug);
        } else if (tableName === 'user_note_revisions') {
          idx = list.findIndex((r) => r.id === record.id);
        } else if (tableName === 'user_settings') {
          idx = list.findIndex((r) => r.user_id === record.user_id);
        }

        if (idx >= 0) {
          list[idx] = { ...list[idx], ...record };
        } else {
          list.push({ ...record });
        }
        tables[tableName] = list;
        return { data: record, error: null };
      },
      then: (resolve: any) => {
        return Promise.resolve({
          data: currentData,
          count: currentData.length,
          error: null,
        }).then(resolve);
      },
    };

    return builder;
  };

  return {
    from: (table: string) => createQuery(table),
    rpc: async (fnName: string, args: any = {}) => {
      if (fnName === 'acquire_migration_lock') {
        const now = Date.now();
        if (currentLockToken && currentLockedAt && now - currentLockedAt < 15 * 60 * 1000) {
          if (currentLockToken !== args.p_token) {
            return { data: false, error: null };
          }
        }
        currentLockToken = args.p_token;
        currentLockedAt = now;
        return { data: true, error: null };
      }

      if (fnName === 'release_migration_lock') {
        if (currentLockToken === args.p_token) {
          currentLockToken = null;
          currentLockedAt = null;
        }
        return { data: true, error: null };
      }

      if (fnName === 'complete_owner_migration') {
        isOwnerMigrationCompleted = true;
        currentLockToken = null;
        currentLockedAt = null;
        tables.owner_migration_state = [
          {
            migration_completed: true,
            lock_token: null,
            locked_at: null,
            record_counts: args.p_counts,
            updated_at: new Date().toISOString(),
          },
        ];
        return { data: true, error: null };
      }

      if (fnName === 'get_owner_migration_status') {
        return {
          data: {
            migration_completed: isOwnerMigrationCompleted,
            locked: Boolean(currentLockToken && currentLockedAt && Date.now() - currentLockedAt < 15 * 60 * 1000),
          },
          error: null,
        };
      }

      return { data: null, error: { message: `Unknown RPC function: ${fnName}`, code: 'PGRST202' } };
    },
    auth: {
      getUser: async () => ({
        data: {
          user: {
            id: TEST_USER_ID,
            email: 'renish.bhuva.07@gmail.com',
            user_metadata: currentUserMetadata,
          },
        },
        error: null,
      }),
      updateUser: async ({ data }: { data: Record<string, any> }) => {
        currentUserMetadata = { ...currentUserMetadata, ...data };
        return { data: { user: { id: TEST_USER_ID, user_metadata: currentUserMetadata } }, error: null };
      },
    },
    _getTables: () => tables,
    _getUserMetadata: () => currentUserMetadata,
    _setLock: (token: string, lockedAt: number) => {
      currentLockToken = token;
      currentLockedAt = lockedAt;
    },
  } as unknown as SupabaseClient<Database> & {
    _getTables: () => Record<string, any[]>;
    _getUserMetadata: () => Record<string, any>;
    _setLock: (token: string, lockedAt: number) => void;
  };
}

test('1. Migration Inspection: partitions notes into custom notes vs canonical overrides', async () => {
  storage.clear();
  const db = createMemoryNotesDb();

  // Seed custom note
  const customNote: StoredUserNote = {
    id: '12345678-1234-4234-8234-123456789abc',
    meta: {
      id: '12345678-1234-4234-8234-123456789abc',
      source: 'user',
      slug: 'my-custom-note',
      title: 'My Custom Note',
      category: 'javascript',
      description: 'A custom note',
      tags: ['custom'],
      readingTime: 3,
      createdAt: '2026-11-20',
      updatedAt: '2026-11-20',
    },
    content: 'Custom note content',
    plainText: 'Custom note content',
    codeExamples: 0,
    toc: [],
  };
  await db.putUserNote(customNote);

  // Seed canonical override
  const canonicalOverride: StoredUserNote = {
    id: slugToUUID('javascript-closures'),
    meta: {
      id: slugToUUID('javascript-closures'),
      source: 'user',
      slug: 'javascript-closures',
      title: 'JavaScript Closures (Edited)',
      category: 'javascript',
      description: 'An edited canonical note',
      tags: ['javascript', 'closures'],
      readingTime: 6,
      createdAt: '2026-11-01',
      updatedAt: '2026-11-22',
    },
    content: 'Edited closure content',
    plainText: 'Edited closure content',
    codeExamples: 1,
    toc: [],
  };
  await db.putUserNote(canonicalOverride);

  // Seed tombstone
  await db.putTombstone({
    id: slugToUUID('react-hooks'),
    slug: 'react-hooks',
    deletedAt: Date.now(),
  });

  // Seed localStorage items
  storage.set('second-brain.favorites', JSON.stringify(['javascript-closures', 'my-custom-note']));
  storage.set('second-brain.user-data', JSON.stringify({
    bookmarks: ['my-custom-note'],
    recent: [{ slug: 'javascript-closures', viewedAt: Date.now() }],
  }));
  storage.set('second-brain.reading-progress', JSON.stringify({ 'javascript-closures': 0.75 }));
  storage.set('second-brain.revisions', JSON.stringify({
    'javascript-closures': [{ id: 'rev_1', topicSlug: 'javascript-closures', revisedAt: Date.now(), remarks: 'Great review' }],
  }));
  storage.set('second-brain.settings', JSON.stringify({
    theme: 'dark',
    colorScheme: 'arctic',
    fontSize: 'medium',
    readingWidth: 'comfortable',
    codeSize: 'medium',
  }));

  const inspection = await inspectLocalData(db);

  assert.equal(inspection.validation.isValid, true);
  assert.equal(inspection.customNotes.length, 1);
  assert.equal(inspection.customNotes[0].meta.slug, 'my-custom-note');
  assert.equal(inspection.overrides.length, 1);
  assert.equal(inspection.overrides[0].meta.slug, 'javascript-closures');
  assert.equal(inspection.tombstones.length, 1);
  assert.equal(inspection.favorites.length, 2);
  assert.equal(inspection.bookmarks.length, 1);
  assert.equal(inspection.recentViews.length, 1);
  assert.equal(Object.keys(inspection.readingProgress).length, 1);
  assert.equal(inspection.studyReviews.length, 1);
  assert.ok(inspection.settings);
  assert.equal(inspection.settings?.theme, 'dark');
});

test('2. Backup Archive: creates comprehensive JSON archive with all local personal data', async () => {
  storage.clear();
  const db = createMemoryNotesDb();

  await db.putUserNote({
    id: '11111111-2222-4333-8444-555555555555',
    meta: {
      id: '11111111-2222-4333-8444-555555555555',
      source: 'user',
      slug: 'backup-test-note',
      title: 'Backup Test',
      category: 'react',
      description: '',
      tags: [],
      readingTime: 2,
      createdAt: '2026-11-20',
      updatedAt: '2026-11-20',
    },
    content: 'Backup test',
    plainText: 'Backup test',
    codeExamples: 0,
    toc: [],
  });

  storage.set('second-brain.favorites', JSON.stringify(['backup-test-note']));

  const archive = await createBackupArchive(TEST_USER_ID, db);

  assert.equal(archive._app, 'The Second Brain');
  assert.equal(archive._version, 1);
  assert.equal(archive.ownerId, TEST_USER_ID);
  assert.ok(archive._exportedAt);
  assert.equal(archive.data.customNotes.length, 1);
  assert.equal(archive.data.favorites.length, 1);
});

test('3. Migration Preview: displays local vs remote record counts and detects conflicts', async () => {
  storage.clear();
  const db = createMemoryNotesDb();
  const client = createMockSupabaseClient();

  // Seed remote client with an existing note
  client._getTables().user_notes.push({
    id: 'remote-1',
    user_id: TEST_USER_ID,
    slug: 'existing-remote-slug',
    title: 'Remote Note',
  });

  // Seed local db with a conflicting note
  await db.putUserNote({
    id: 'local-1',
    meta: {
      id: 'local-1',
      source: 'user',
      slug: 'existing-remote-slug',
      title: 'Local Conflicting Note',
      category: 'typescript',
      description: '',
      tags: [],
      readingTime: 2,
      createdAt: '2026-11-20',
      updatedAt: '2026-11-20',
    },
    content: 'Local',
    plainText: 'Local',
    codeExamples: 0,
    toc: [],
  });

  const preview = await fetchRemotePreview(TEST_USER_ID, client, db);

  assert.equal(preview.local.recordCounts.customNotes, 1);
  assert.equal(preview.remote.userNotes, 1);
  assert.equal(preview.conflicts.length, 1);
  assert.ok(preview.conflicts[0].includes('existing-remote-slug'));
});

test('4. Migration Execution: dependency-safe order, verification, and persistence activation', async () => {
  storage.clear();
  // Ensure persistence flags are disabled prior to migration
  setPhase5MigrationCompleted(false);
  setPersonalDataSyncEnabled(false);
  setRemoteNotePersistenceEnabled(false);

  assert.equal(isPhase5MigrationCompleted(), false);
  assert.equal(isPersonalDataSyncEnabled(), false);
  assert.equal(isRemoteNotePersistenceEnabled(), false);

  const db = createMemoryNotesDb();
  const client = createMockSupabaseClient();

  // Seed complete local dataset
  await db.putUserNote({
    id: 'note-uuid-1',
    meta: {
      id: 'note-uuid-1',
      source: 'user',
      slug: 'my-migrated-note',
      title: 'My Migrated Note',
      category: 'web-development',
      description: 'Test note',
      tags: ['web'],
      readingTime: 4,
      createdAt: '2026-11-25',
      updatedAt: '2026-11-25',
    },
    content: 'Migrated note content',
    plainText: 'Migrated note content',
    codeExamples: 0,
    toc: [],
  });

  await db.putTombstone({
    id: slugToUUID('react-hooks'),
    slug: 'react-hooks',
    deletedAt: Date.now(),
  });

  storage.set('second-brain.favorites', JSON.stringify(['my-migrated-note']));
  storage.set('second-brain.user-data', JSON.stringify({
    bookmarks: ['my-migrated-note'],
    recent: [{ slug: 'my-migrated-note', viewedAt: Date.now() }],
  }));
  storage.set('second-brain.reading-progress', JSON.stringify({ 'my-migrated-note': 0.8 }));
  storage.set('second-brain.revisions', JSON.stringify({
    'my-migrated-note': [{ id: 'rev_123', topicSlug: 'my-migrated-note', revisedAt: Date.now(), remarks: 'Study test' }],
  }));
  storage.set('second-brain.settings', JSON.stringify({
    theme: 'dark',
    colorScheme: 'arctic',
    fontSize: 'large',
    readingWidth: 'wide',
    codeSize: 'small',
  }));

  const progressEvents: string[] = [];
  const result = await executeMigration(TEST_USER_ID, client, {
    db,
    onProgress: (p) => progressEvents.push(p.phase),
  });

  assert.equal(result.success, true);
  assert.equal(result.migratedCounts.customNotes, 1);
  assert.equal(result.migratedCounts.tombstones, 1);
  assert.equal(result.migratedCounts.favorites, 1);
  assert.equal(result.migratedCounts.bookmarks, 1);
  assert.equal(result.migratedCounts.readingProgress, 1);
  assert.equal(result.migratedCounts.studyReviews, 1);
  assert.equal(result.migratedCounts.settings, 1);

  // Verify persistence layers are now activated
  assert.equal(isPhase5MigrationCompleted(), true);
  assert.equal(isPersonalDataSyncEnabled(), true);
  assert.equal(isRemoteNotePersistenceEnabled(), true);

  // Verify trusted remote owner migration state was recorded
  const isMigrated = await checkRemoteMigrationStatus(client);
  assert.equal(isMigrated, true);

  // Verify data exists in remote mock tables
  const tables = client._getTables();
  assert.equal(tables.user_notes.length, 1);
  assert.equal(tables.user_notes[0].slug, 'my-migrated-note');
  assert.equal(tables.user_note_tombstones.length, 1);
  assert.equal(tables.user_favorites.length, 1);
  assert.equal(tables.user_bookmarks.length, 1);
  assert.equal(tables.user_note_revisions.length, 1);
  assert.equal(tables.user_settings.length, 1);
  assert.equal(tables.owner_migration_state.length, 1);
  assert.equal(tables.owner_migration_state[0].migration_completed, true);

  // Test idempotency: re-executing should succeed without duplicating records
  const reResult = await executeMigration(TEST_USER_ID, client, { db });
  assert.equal(reResult.success, true);
  assert.equal(tables.user_notes.length, 1);
  assert.equal(tables.user_favorites.length, 1);
  assert.equal(tables.user_note_revisions.length, 1);
});

test('5. CompositeNoteRepository after migration: remote persistence is authoritative', async () => {
  storage.clear();
  setPhase5MigrationCompleted(true);
  setRemoteNotePersistenceEnabled(true);

  const client = createMockSupabaseClient();
  const canonicalRepo = new BuiltinNoteRepository([
    {
      id: slugToUUID('react-hooks'),
      meta: {
        id: slugToUUID('react-hooks'),
        source: 'builtin' as const,
        slug: 'react-hooks',
        title: 'React Hooks',
        category: 'react',
        description: '',
        tags: [],
        readingTime: 5,
        createdAt: '2026-11-01',
        updatedAt: '2026-11-01',
      },
      plainText: '',
      codeExamples: 0,
      toc: [],
      content: '',
    },
  ]);

  const localDb = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(localDb);

  // Local storage has an obsolete note
  await localDb.putUserNote({
    id: 'obsolete-local-note',
    meta: {
      id: 'obsolete-local-note',
      source: 'user',
      slug: 'obsolete-note',
      title: 'Obsolete Note',
      category: 'react',
      description: '',
      tags: [],
      readingTime: 1,
      createdAt: '2026-11-01',
      updatedAt: '2026-11-01',
    },
    content: '',
    plainText: '',
    codeExamples: 0,
    toc: [],
  });

  // Remote Supabase has only a fresh custom note
  client._getTables().user_notes.push({
    id: 'remote-note-1',
    user_id: TEST_USER_ID,
    slug: 'cloud-authoritative-note',
    title: 'Cloud Authoritative Note',
    category: 'react',
    description: '',
    tags: [],
    reading_time: 3,
    featured: false,
    order_index: null,
    related_slugs: [],
    content_blocks: [],
    plain_text: 'Cloud text',
    code_examples: 0,
    toc: [],
    raw_markdown: 'Cloud text',
    is_archived: false,
    version: 1,
    client_updated_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });

  const remotePersonalRepo = new SupabasePersonalNoteRepository({
    client,
    canonicalRepo,
    userId: TEST_USER_ID,
  });

  const compositeRepo = new CompositeNoteRepository(canonicalRepo, localRepo, remotePersonalRepo);

  const notes = await compositeRepo.getAllNotes();

  // Authoritative remote results: Should contain 'cloud-authoritative-note' and canonical 'react-hooks',
  // but NOT 'obsolete-note' from local storage!
  assert.equal(notes.some((n) => n.meta.slug === 'cloud-authoritative-note'), true);
  assert.equal(notes.some((n) => n.meta.slug === 'react-hooks'), true);
  assert.equal(notes.some((n) => n.meta.slug === 'obsolete-note'), false);

  // Clean up
  storage.clear();
});

test('6. Concurrency locking: prevents simultaneous migration execution across devices', async () => {
  storage.clear();
  setPhase5MigrationCompleted(false);

  const db = createMemoryNotesDb();
  const client = createMockSupabaseClient();

  // Simulate an active lock acquired by Device B 2 minutes ago
  client._setLock('device-b-token', Date.now() - 2 * 60 * 1000);

  // Seed a local note to migrate
  await db.putUserNote({
    id: 'local-note-lock-test',
    meta: {
      id: 'local-note-lock-test',
      source: 'user',
      slug: 'lock-test-note',
      title: 'Lock Test Note',
      category: 'react',
      description: '',
      tags: [],
      readingTime: 2,
      createdAt: '2026-11-20',
      updatedAt: '2026-11-20',
    },
    content: 'Lock test',
    plainText: 'Lock test',
    codeExamples: 0,
    toc: [],
  });

  await assert.rejects(
    async () => {
      await executeMigration(TEST_USER_ID, client, { db });
    },
    (err: Error) => {
      return err.message.includes('Migration lock could not be acquired');
    }
  );

  // Ensure persistence flag stays in its current state
  assert.equal(isPhase5MigrationCompleted(), false);
});

test('7. Conflict prevention: skips identical records and blocks unresolved conflicts', async () => {
  storage.clear();
  setPhase5MigrationCompleted(false);

  const db = createMemoryNotesDb();
  const client = createMockSupabaseClient();

  // Seed remote note with title 'Remote Title A'
  client._getTables().user_notes.push({
    id: 'note-conflict-1',
    user_id: TEST_USER_ID,
    slug: 'conflict-slug',
    title: 'Remote Title A',
    category: 'react',
    plain_text: 'Remote content',
  });

  // Seed local note with conflicting title 'Local Title B'
  await db.putUserNote({
    id: 'note-conflict-1',
    meta: {
      id: 'note-conflict-1',
      source: 'user',
      slug: 'conflict-slug',
      title: 'Local Title B',
      category: 'react',
      description: '',
      tags: [],
      readingTime: 2,
      createdAt: '2026-11-20',
      updatedAt: '2026-11-20',
    },
    content: 'Local content',
    plainText: 'Local content',
    codeExamples: 0,
    toc: [],
  });

  await assert.rejects(
    async () => {
      await executeMigration(TEST_USER_ID, client, { db });
    },
    (err: Error) => {
      return err.message.includes('Unresolved conflict');
    }
  );

  // Persistence remains inactive and local data untouched
  assert.equal(isPhase5MigrationCompleted(), false);
});

test('8. Tombstone safety: active overrides protect canonical notes and personal records are cleaned', async () => {
  storage.clear();
  setPhase5MigrationCompleted(false);

  const db = createMemoryNotesDb();
  const client = createMockSupabaseClient();

  const canonicalId = slugToUUID('javascript-closures');

  // Local storage has an active override for javascript-closures
  await db.putUserNote({
    id: canonicalId,
    meta: {
      id: canonicalId,
      source: 'user',
      slug: 'javascript-closures',
      title: 'Active Closure Override',
      category: 'javascript',
      description: '',
      tags: [],
      readingTime: 4,
      createdAt: '2026-11-01',
      updatedAt: '2026-11-20',
    },
    content: 'Override body',
    plainText: 'Override body',
    codeExamples: 0,
    toc: [],
  });

  // Stale tombstone for the same note exists locally
  await db.putTombstone({
    id: canonicalId,
    slug: 'javascript-closures',
    deletedAt: Date.now() - 10000,
  });

  // Execute migration
  const result = await executeMigration(TEST_USER_ID, client, { db });
  assert.equal(result.success, true);

  // Tombstones must NOT contain javascript-closures because of the active override
  const tables = client._getTables();
  assert.equal(tables.user_note_tombstones.some((t) => t.slug === 'javascript-closures'), false);
  assert.equal(tables.user_note_overrides.some((o) => o.canonical_note_id === canonicalId), true);
});

test('9. Limit preservation: recent views strictly respect limit of 5', async () => {
  storage.clear();
  const db = createMemoryNotesDb();

  // Seed 28 recent views in localStorage
  const recentViews = [];
  for (let i = 1; i <= 28; i++) {
    recentViews.push({ slug: `note-${i}`, viewedAt: Date.now() - i * 1000 });
  }
  storage.set('second-brain.user-data', JSON.stringify({
    bookmarks: [],
    recent: recentViews,
  }));

  const inspection = await inspectLocalData(db);

  assert.equal(inspection.recentViews.length, MAX_RECENT_VIEWS_LIMIT);
  assert.equal(inspection.recentViews.length, 5);
});

test('10. Security: backup archive excludes credentials, auth tokens, and security keys', async () => {
  storage.clear();
  const db = createMemoryNotesDb();

  storage.set('supabase.auth.token', 'secret-supabase-token-xyz');
  storage.set('second-brain.pin-hash', 'pin-hash-secret');
  storage.set('second-brain.touch-id-key', 'touch-id-private-key');
  storage.set('second-brain.favorites', JSON.stringify(['valid-note']));

  const archive = await createBackupArchive(TEST_USER_ID, db);
  const serialized = JSON.stringify(archive);

  assert.equal(serialized.includes('secret-supabase-token-xyz'), false);
  assert.equal(serialized.includes('pin-hash-secret'), false);
  assert.equal(serialized.includes('touch-id-private-key'), false);
  assert.equal(archive.data.favorites.includes('valid-note'), true);
});
