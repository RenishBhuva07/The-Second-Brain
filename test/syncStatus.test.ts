import test from 'node:test';
import assert from 'node:assert/strict';

const storage = new Map<string, string>();
const mockLocalStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => {
    storage.set(key, value);
  },
  removeItem: (key: string) => {
    storage.delete(key);
  },
  clear: () => {
    storage.clear();
  },
};

(globalThis as unknown as { window: unknown }).window = {
  localStorage: mockLocalStorage,
  addEventListener: () => {},
  removeEventListener: () => {},
};
(globalThis as unknown as { localStorage: unknown }).localStorage = mockLocalStorage;

import {
  beginSyncOperation,
  endSyncOperation,
  getSyncStatusDetailsSnapshot,
  invalidateSyncSession,
  queueFailedOperation,
  setActiveSyncSession,
  updateExternalPendingCount,
} from '../src/lib/supabase/personalDataService.ts';

test('Sync status never reports synced before a real sync succeeds and tracks syncing, errors, and pending counts', () => {
  invalidateSyncSession();
  setActiveSyncSession('00000000-0000-0000-0000-000000000001');

  const initial = getSyncStatusDetailsSnapshot();
  assert.equal(initial.hasConfirmedSync, false);
  assert.equal(initial.lastSyncedAt, null);
  assert.notEqual(initial.status, 'synced');

  // Begin sync operation -> syncing
  beginSyncOperation();
  assert.equal(getSyncStatusDetailsSnapshot().status, 'syncing');

  // Complete sync successfully -> synced with lastSyncedAt
  endSyncOperation(false);
  const afterSuccess = getSyncStatusDetailsSnapshot();
  assert.equal(afterSuccess.status, 'synced');
  assert.equal(afterSuccess.hasConfirmedSync, true);
  assert.ok(typeof afterSuccess.lastSyncedAt === 'number' && afterSuccess.lastSyncedAt > 0);
  assert.equal(afterSuccess.errorMessage, null);

  // Sync error captures message
  beginSyncOperation();
  endSyncOperation(true, true, 'Network timeout');
  const afterError = getSyncStatusDetailsSnapshot();
  assert.equal(afterError.status, 'error');
  assert.equal(afterError.errorMessage, 'Network timeout');

  // Successful recovery clears error
  beginSyncOperation();
  endSyncOperation(false);
  const recovered = getSyncStatusDetailsSnapshot();
  assert.equal(recovered.status, 'synced');
  assert.equal(recovered.errorMessage, null);

  // Pending queue + external pending count
  queueFailedOperation('bookmark_upsert', '00000000-0000-0000-0000-000000000001', {
    slug: 'closures',
  });
  updateExternalPendingCount('learning-activity', 2);
  const pendingDetails = getSyncStatusDetailsSnapshot();
  assert.equal(pendingDetails.status, 'pending');
  assert.ok(pendingDetails.pendingCount >= 3);

  // Clean up
  updateExternalPendingCount('learning-activity', 0);
  storage.clear();
  invalidateSyncSession();
  const reset = getSyncStatusDetailsSnapshot();
  assert.equal(reset.hasConfirmedSync, false);
  assert.equal(reset.lastSyncedAt, null);
});
