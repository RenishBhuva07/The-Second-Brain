import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DuplicateDeviceNameError,
  executeArchiveDevice,
  executeAssignSessionToDevice,
  executeListDevicesAndSessions,
  executeRegisterDevice,
  executeRenameDevice,
  executeRestoreDevice,
  recordThrottledSessionActivity,
  sanitizeDeviceMetadata,
  type AuthorizedSessionRow,
  type DeviceRepository,
  type OwnerDeviceRow,
} from '../supabase/functions/auth-gate/deviceService.ts';
import {
  classifySessionStatus,
  detectCoarseDeviceMetadata,
  formatBrowserOsLabel,
  formatFallbackDeviceName,
  formatLastActiveLabel,
  suggestDeviceName,
} from '../src/lib/device.ts';

const OWNER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_OWNER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SESSION_1 = '11111111-1111-4111-8111-111111111111';
const SESSION_2 = '22222222-2222-4222-8222-222222222222';
const LEGACY_SESSION = '33333333-3333-4333-8333-333333333333';

function createMockDeviceRepo(initial?: {
  devices?: OwnerDeviceRow[];
  sessions?: AuthorizedSessionRow[];
  failNextAssign?: boolean;
  failActivityTouch?: boolean;
  failNextUniqueName?: boolean;
}) {
  const devices = new Map<string, OwnerDeviceRow>(
    (initial?.devices ?? []).map((d) => [d.id, { ...d }])
  );
  const sessions = new Map<string, AuthorizedSessionRow>(
    (initial?.sessions ?? []).map((s) => [s.session_id, { ...s }])
  );
  let seq = 1;
  let failNextAssign = Boolean(initial?.failNextAssign);
  const failActivityTouch = Boolean(initial?.failActivityTouch);
  let failNextUniqueName = Boolean(initial?.failNextUniqueName);
  let activityWriteCount = 0;

  const repo: DeviceRepository = {
    async cleanupOrphanedSessions() {},
    async listDevices(userId) {
      return Array.from(devices.values()).filter((d) => d.user_id === userId);
    },
    async listAuthorizedSessions(userId) {
      return Array.from(sessions.values()).filter((s) => s.user_id === userId);
    },
    async findDeviceById(userId, deviceId) {
      const d = devices.get(deviceId);
      return d && d.user_id === userId ? { ...d } : null;
    },
    async findActiveDeviceByName(userId, deviceName) {
      const target = deviceName.toLowerCase();
      for (const d of devices.values()) {
        if (d.user_id === userId && !d.is_archived && d.device_name.toLowerCase() === target) {
          return { ...d };
        }
      }
      return null;
    },
    async findAuthorizedSession(userId, sessionId) {
      const s = sessions.get(sessionId);
      return s && s.user_id === userId ? { ...s } : null;
    },
    async insertDevice(input) {
      if (failNextUniqueName) {
        failNextUniqueName = false;
        throw new DuplicateDeviceNameError();
      }
      const id = `00000000-0000-4000-8000-${String(seq++).padStart(12, '0')}`;
      const row: OwnerDeviceRow = {
        id,
        user_id: input.userId,
        device_name: input.deviceName,
        is_archived: false,
        last_seen_at: input.lastSeenAt,
        created_at: input.lastSeenAt,
        updated_at: input.lastSeenAt,
      };
      devices.set(id, row);
      return { ...row };
    },
    async assignSessionToDevice(input) {
      if (failNextAssign) {
        failNextAssign = false;
        throw new Error('Simulated session assignment failure');
      }
      const existing = sessions.get(input.sessionId);
      if (!existing || existing.user_id !== input.userId) return null;
      const updated: AuthorizedSessionRow = {
        ...existing,
        device_id: input.deviceId,
        os_family: input.metadata.os_family ?? existing.os_family,
        browser_family: input.metadata.browser_family ?? existing.browser_family,
        device_class: input.metadata.device_class ?? existing.device_class,
        last_active_at: input.lastActiveAt,
      };
      sessions.set(input.sessionId, updated);
      return { ...updated };
    },
    async clearSessionDevice(userId, sessionId) {
      const existing = sessions.get(sessionId);
      if (existing && existing.user_id === userId) {
        sessions.set(sessionId, { ...existing, device_id: null });
      }
    },
    async updateDeviceName(input) {
      if (failNextUniqueName) {
        failNextUniqueName = false;
        throw new DuplicateDeviceNameError();
      }
      const existing = devices.get(input.deviceId);
      if (!existing || existing.user_id !== input.userId) return null;
      const updated: OwnerDeviceRow = {
        ...existing,
        device_name: input.deviceName,
        updated_at: input.updatedAt,
      };
      devices.set(input.deviceId, updated);
      return { ...updated };
    },
    async touchDeviceLastSeen(userId, deviceId, lastSeenAt) {
      const existing = devices.get(deviceId);
      if (existing && existing.user_id === userId) {
        devices.set(deviceId, { ...existing, last_seen_at: lastSeenAt });
      }
    },
    async countSessionsForDevice(userId, deviceId) {
      let count = 0;
      for (const s of sessions.values()) {
        if (s.user_id === userId && s.device_id === deviceId) count += 1;
      }
      return count;
    },
    async setDeviceArchived(input) {
      if (!input.isArchived && failNextUniqueName) {
        failNextUniqueName = false;
        throw new DuplicateDeviceNameError();
      }
      const existing = devices.get(input.deviceId);
      if (!existing || existing.user_id !== input.userId) return null;
      const updated: OwnerDeviceRow = {
        ...existing,
        is_archived: input.isArchived,
        updated_at: input.updatedAt,
      };
      devices.set(input.deviceId, updated);
      return { ...updated };
    },
    async touchSessionActivityIfStale(input) {
      if (failActivityTouch) {
        throw new Error('Simulated DB write error');
      }
      const existing = sessions.get(input.sessionId);
      if (!existing || existing.user_id !== input.userId) {
        return { updated: false, deviceId: null };
      }
      if (existing.last_active_at && existing.last_active_at >= input.staleBeforeIso) {
        return { updated: false, deviceId: existing.device_id };
      }
      activityWriteCount += 1;
      sessions.set(input.sessionId, {
        ...existing,
        last_active_at: input.nowIso,
        os_family: input.metadata.os_family ?? existing.os_family,
        browser_family: input.metadata.browser_family ?? existing.browser_family,
        device_class: input.metadata.device_class ?? existing.device_class,
      });
      return { updated: true, deviceId: existing.device_id };
    },
    async touchDeviceLastSeenIfStale(input) {
      const existing = devices.get(input.deviceId);
      if (!existing || existing.user_id !== input.userId) return;
      if (existing.last_seen_at && existing.last_seen_at >= input.staleBeforeIso) return;
      devices.set(input.deviceId, { ...existing, last_seen_at: input.nowIso });
    },
  };

  return {
    repo,
    devices,
    sessions,
    getActivityWriteCount: () => activityWriteCount,
  };
}

test('registers a new device and associates the current verified session', async () => {
  const { repo } = createMockDeviceRepo({
    sessions: [
      {
        session_id: SESSION_1,
        user_id: OWNER_ID,
        device_id: null,
        auth_method: 'pin',
        os_family: null,
        browser_family: null,
        device_class: null,
        created_at: '2026-12-27T07:00:00.000Z',
        last_active_at: null,
      },
    ],
  });

  const reg = await executeRegisterDevice({
    repo,
    userId: OWNER_ID,
    sessionId: SESSION_1,
    deviceName: '  MacBook Pro  ',
    metadata: { os_family: 'macOS', browser_family: 'Chrome', device_class: 'desktop' },
    nowIso: '2026-12-27T07:05:00.000Z',
  });

  assert.equal(reg.status, 200);
  assert.equal(reg.body.success, true);
  assert.equal(reg.body.device_registered, true);
  assert.equal(reg.body.session_assigned, true);
  assert.equal((reg.body.device as OwnerDeviceRow).device_name, 'MacBook Pro');

  const listed = await executeListDevicesAndSessions({
    repo,
    userId: OWNER_ID,
    currentSessionId: SESSION_1,
  });
  assert.equal(listed.status, 200);
  const sessions = listed.body.sessions as Array<{ session_id: string; is_current: boolean; device_id: string }>;
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].is_current, true);
  assert.equal(sessions[0].device_id, (reg.body.device as OwnerDeviceRow).id);
});

test('prevents duplicate device names and supports idempotent retry', async () => {
  const { repo } = createMockDeviceRepo({
    sessions: [
      {
        session_id: SESSION_1,
        user_id: OWNER_ID,
        device_id: null,
        auth_method: 'passkey',
        os_family: 'macOS',
        browser_family: 'Safari',
        device_class: 'desktop',
        created_at: '2026-12-27T07:00:00.000Z',
        last_active_at: null,
      },
      {
        session_id: SESSION_2,
        user_id: OWNER_ID,
        device_id: null,
        auth_method: 'pin',
        os_family: 'macOS',
        browser_family: 'Chrome',
        device_class: 'desktop',
        created_at: '2026-12-27T07:01:00.000Z',
        last_active_at: null,
      },
    ],
  });

  const first = await executeRegisterDevice({
    repo,
    userId: OWNER_ID,
    sessionId: SESSION_1,
    deviceName: 'Work MacBook',
  });
  assert.equal(first.status, 200);

  // Same session retrying exact same registration is idempotent
  const retrySame = await executeRegisterDevice({
    repo,
    userId: OWNER_ID,
    sessionId: SESSION_1,
    deviceName: 'work macbook',
  });
  assert.equal(retrySame.status, 200);
  assert.equal(retrySame.body.idempotent, true);

  // Different session trying to register duplicate active name gets 409
  const dupOther = await executeRegisterDevice({
    repo,
    userId: OWNER_ID,
    sessionId: SESSION_2,
    deviceName: 'Work MacBook',
  });
  assert.equal(dupOther.status, 409);
  assert.equal(dupOther.body.code, 'DUPLICATE_DEVICE_NAME');

  // Second browser session can explicitly assign to the existing logical device
  const assign = await executeAssignSessionToDevice({
    repo,
    userId: OWNER_ID,
    sessionId: SESSION_2,
    deviceId: (first.body.device as OwnerDeviceRow).id,
  });
  assert.equal(assign.status, 200);
  assert.equal(assign.body.session_assigned, true);
});

test('reports partial registration/assignment failure explicitly and supports safe retry', async () => {
  const { repo } = createMockDeviceRepo({
    failNextAssign: true,
    sessions: [
      {
        session_id: SESSION_1,
        user_id: OWNER_ID,
        device_id: null,
        auth_method: 'pin',
        os_family: 'iOS',
        browser_family: 'Safari',
        device_class: 'mobile',
        created_at: '2026-12-27T07:00:00.000Z',
        last_active_at: null,
      },
    ],
  });

  const partial = await executeRegisterDevice({
    repo,
    userId: OWNER_ID,
    sessionId: SESSION_1,
    deviceName: 'iPhone 16',
  });
  assert.equal(partial.status, 500);
  assert.equal(partial.body.success, false);
  assert.equal(partial.body.device_registered, true);
  assert.equal(partial.body.session_assigned, false);
  const created = partial.body.device as OwnerDeviceRow;
  assert.ok(created.id);

  // Safe retry assigns the session to the already-created device
  const retry = await executeAssignSessionToDevice({
    repo,
    userId: OWNER_ID,
    sessionId: SESSION_1,
    deviceId: created.id,
  });
  assert.equal(retry.status, 200);
  assert.equal(retry.body.session_assigned, true);
});

test('enforces owner isolation, rename, archive guard, and restore', async () => {
  const deviceId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const { repo, sessions } = createMockDeviceRepo({
    devices: [
      {
        id: deviceId,
        user_id: OWNER_ID,
        device_name: 'Old Laptop',
        is_archived: false,
        last_seen_at: '2026-12-27T06:00:00.000Z',
        created_at: '2026-12-27T05:00:00.000Z',
        updated_at: '2026-12-27T06:00:00.000Z',
      },
    ],
    sessions: [
      {
        session_id: SESSION_1,
        user_id: OWNER_ID,
        device_id: deviceId,
        auth_method: 'pin',
        os_family: 'Windows',
        browser_family: 'Edge',
        device_class: 'desktop',
        created_at: '2026-12-27T05:00:00.000Z',
        last_active_at: '2026-12-27T06:00:00.000Z',
      },
      {
        session_id: LEGACY_SESSION,
        user_id: OWNER_ID,
        device_id: null,
        auth_method: 'pin',
        os_family: null,
        browser_family: null,
        device_class: null,
        created_at: '2026-12-26T05:00:00.000Z',
        last_active_at: null,
      },
    ],
  });

  // Cross-owner rejection
  const crossRename = await executeRenameDevice({
    repo,
    userId: OTHER_OWNER_ID,
    deviceId,
    deviceName: 'Hacked',
  });
  assert.equal(crossRename.status, 404);

  const crossAssign = await executeAssignSessionToDevice({
    repo,
    userId: OTHER_OWNER_ID,
    sessionId: SESSION_2,
    deviceId,
  });
  assert.equal(crossAssign.status, 404);

  // Rename succeeds for owner
  const renamed = await executeRenameDevice({
    repo,
    userId: OWNER_ID,
    deviceId,
    deviceName: 'Studio Desktop',
  });
  assert.equal(renamed.status, 200);
  assert.equal((renamed.body.device as OwnerDeviceRow).device_name, 'Studio Desktop');

  // Cannot archive while an authorized session exists
  const blockedArchive = await executeArchiveDevice({
    repo,
    userId: OWNER_ID,
    deviceId,
  });
  assert.equal(blockedArchive.status, 409);
  assert.equal(blockedArchive.body.code, 'DEVICE_HAS_ACTIVE_SESSIONS');

  // Remove session, then archive succeeds
  sessions.delete(SESSION_1);
  const archived = await executeArchiveDevice({
    repo,
    userId: OWNER_ID,
    deviceId,
  });
  assert.equal(archived.status, 200);
  assert.equal((archived.body.device as OwnerDeviceRow).is_archived, true);

  // Cannot assign session to archived device
  const assignArchived = await executeAssignSessionToDevice({
    repo,
    userId: OWNER_ID,
    sessionId: LEGACY_SESSION,
    deviceId,
  });
  assert.equal(assignArchived.status, 409);
  assert.equal(assignArchived.body.code, 'DEVICE_ARCHIVED');

  // Restore succeeds
  const restored = await executeRestoreDevice({
    repo,
    userId: OWNER_ID,
    deviceId,
  });
  assert.equal(restored.status, 200);
  assert.equal((restored.body.device as OwnerDeviceRow).is_archived, false);
});

test('throttles last-active tracking to 5 minutes and never fails on DB errors', async () => {
  const deviceId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const baseMs = Date.parse('2026-12-27T08:00:00.000Z');
  const { repo, getActivityWriteCount } = createMockDeviceRepo({
    devices: [
      {
        id: deviceId,
        user_id: OWNER_ID,
        device_name: 'MacBook',
        is_archived: false,
        last_seen_at: null,
        created_at: '2026-12-27T07:00:00.000Z',
        updated_at: '2026-12-27T07:00:00.000Z',
      },
    ],
    sessions: [
      {
        session_id: SESSION_1,
        user_id: OWNER_ID,
        device_id: deviceId,
        auth_method: 'pin',
        os_family: 'macOS',
        browser_family: 'Chrome',
        device_class: 'desktop',
        created_at: '2026-12-27T07:00:00.000Z',
        last_active_at: null,
      },
    ],
  });

  // First heartbeat writes
  const first = await recordThrottledSessionActivity({
    repo,
    userId: OWNER_ID,
    sessionId: SESSION_1,
    nowMs: baseMs,
  });
  assert.equal(first.updated, true);
  assert.equal(getActivityWriteCount(), 1);

  // Second heartbeat 2 minutes later is throttled (no write)
  const second = await recordThrottledSessionActivity({
    repo,
    userId: OWNER_ID,
    sessionId: SESSION_1,
    nowMs: baseMs + 2 * 60_000,
  });
  assert.equal(second.updated, false);
  assert.equal(getActivityWriteCount(), 1);

  // Third heartbeat 6 minutes later writes again
  const third = await recordThrottledSessionActivity({
    repo,
    userId: OWNER_ID,
    sessionId: SESSION_1,
    nowMs: baseMs + 6 * 60_000,
  });
  assert.equal(third.updated, true);
  assert.equal(getActivityWriteCount(), 2);

  // DB failure is swallowed safely
  const failing = createMockDeviceRepo({ failActivityTouch: true });
  const errRes = await recordThrottledSessionActivity({
    repo: failing.repo,
    userId: OWNER_ID,
    sessionId: SESSION_1,
    nowMs: baseMs,
  });
  assert.equal(errRes.updated, false);
});

test('detects coarse browser metadata without raw UA storage and classifies session status', () => {
  const macChrome = detectCoarseDeviceMetadata({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    platform: 'MacIntel',
    maxTouchPoints: 0,
    userAgentData: null,
  });
  assert.deepEqual(macChrome, {
    os_family: 'macOS',
    browser_family: 'Chrome',
    device_class: 'desktop',
  });
  assert.equal(suggestDeviceName(macChrome), 'Mac · Chrome');

  const ipadDesktopUa = detectCoarseDeviceMetadata({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
    platform: 'MacIntel',
    maxTouchPoints: 5,
    userAgentData: null,
  });
  assert.deepEqual(ipadDesktopUa, {
    os_family: 'iPadOS',
    browser_family: 'Safari',
    device_class: 'tablet',
  });

  const iphone = detectCoarseDeviceMetadata({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    platform: 'iPhone',
    maxTouchPoints: 5,
    userAgentData: null,
  });
  assert.deepEqual(iphone, {
    os_family: 'iOS',
    browser_family: 'Safari',
    device_class: 'mobile',
  });

  const unknown = detectCoarseDeviceMetadata({
    userAgent: '',
    platform: '',
    maxTouchPoints: 0,
    userAgentData: null,
  });
  assert.deepEqual(unknown, {
    os_family: 'Unknown',
    browser_family: 'Unknown',
    device_class: 'unknown',
  });

  // Allowlist strips arbitrary/raw values
  assert.deepEqual(
    sanitizeDeviceMetadata({
      os_family: 'Mozilla/5.0 raw UA',
      browser_family: 'Safari',
      device_class: 'smartfridge',
    }),
    { browser_family: 'Safari' }
  );

  // Accurate session status classification
  const now = Date.parse('2026-12-27T08:00:00.000Z');
  assert.equal(
    classifySessionStatus({ isCurrent: true, lastActiveAt: null, nowMs: now }),
    'Current Session'
  );
  assert.equal(
    classifySessionStatus({
      isCurrent: false,
      lastActiveAt: '2026-12-27T07:57:00.000Z',
      nowMs: now,
    }),
    'Recently Active'
  );
  assert.equal(
    classifySessionStatus({
      isCurrent: false,
      lastActiveAt: '2026-12-27T07:45:00.000Z',
      nowMs: now,
    }),
    'Authorized'
  );
});

test('maps concurrent duplicate device-name DB constraint violations to 409', async () => {
  const deviceId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const { repo: regRepo } = createMockDeviceRepo({
    failNextUniqueName: true,
    sessions: [
      {
        session_id: SESSION_1,
        user_id: OWNER_ID,
        device_id: null,
        auth_method: 'pin',
        os_family: 'macOS',
        browser_family: 'Chrome',
        device_class: 'desktop',
        created_at: '2026-12-27T07:00:00.000Z',
        last_active_at: null,
      },
    ],
  });

  const regConflict = await executeRegisterDevice({
    repo: regRepo,
    userId: OWNER_ID,
    sessionId: SESSION_1,
    deviceName: 'Studio Mac',
  });
  assert.equal(regConflict.status, 409);
  assert.equal(regConflict.body.code, 'DUPLICATE_DEVICE_NAME');

  const { repo: renameRepo } = createMockDeviceRepo({
    failNextUniqueName: true,
    devices: [
      {
        id: deviceId,
        user_id: OWNER_ID,
        device_name: 'Old Name',
        is_archived: true,
        last_seen_at: null,
        created_at: '2026-12-27T07:00:00.000Z',
        updated_at: '2026-12-27T07:00:00.000Z',
      },
    ],
  });

  const renameConflict = await executeRenameDevice({
    repo: renameRepo,
    userId: OWNER_ID,
    deviceId,
    deviceName: 'Studio Mac',
  });
  assert.equal(renameConflict.status, 409);
  assert.equal(renameConflict.body.code, 'DUPLICATE_DEVICE_NAME');

  const { repo: restoreRepo } = createMockDeviceRepo({
    failNextUniqueName: true,
    devices: [
      {
        id: deviceId,
        user_id: OWNER_ID,
        device_name: 'Studio Mac',
        is_archived: true,
        last_seen_at: null,
        created_at: '2026-12-27T07:00:00.000Z',
        updated_at: '2026-12-27T07:00:00.000Z',
      },
    ],
  });

  const restoreConflict = await executeRestoreDevice({
    repo: restoreRepo,
    userId: OWNER_ID,
    deviceId,
  });
  assert.equal(restoreConflict.status, 409);
  assert.equal(restoreConflict.body.code, 'DUPLICATE_DEVICE_NAME');
});

test('rolls back archive or assignment if archive and session assignment race concurrently', async () => {
  const deviceId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const { repo, devices, sessions } = createMockDeviceRepo({
    devices: [
      {
        id: deviceId,
        user_id: OWNER_ID,
        device_name: 'MacBook Pro',
        is_archived: false,
        last_seen_at: '2026-12-27T07:00:00.000Z',
        created_at: '2026-12-27T07:00:00.000Z',
        updated_at: '2026-12-27T07:00:00.000Z',
      },
    ],
    sessions: [
      {
        session_id: SESSION_1,
        user_id: OWNER_ID,
        device_id: null,
        auth_method: 'pin',
        os_family: 'macOS',
        browser_family: 'Chrome',
        device_class: 'desktop',
        created_at: '2026-12-27T07:00:00.000Z',
        last_active_at: null,
      },
    ],
  });

  // Simulate session assigned right after pre-archive count check
  const origSetArchived = repo.setDeviceArchived.bind(repo);
  let injectRace = true;
  repo.setDeviceArchived = async (input) => {
    const res = await origSetArchived(input);
    if (injectRace && input.isArchived) {
      injectRace = false;
      const s = sessions.get(SESSION_1)!;
      sessions.set(SESSION_1, { ...s, device_id: deviceId });
    }
    return res;
  };

  const archiveRes = await executeArchiveDevice({
    repo,
    userId: OWNER_ID,
    deviceId,
  });
  assert.equal(archiveRes.status, 409);
  assert.equal(archiveRes.body.code, 'DEVICE_HAS_ACTIVE_SESSIONS');
  assert.equal(devices.get(deviceId)?.is_archived, false);

  // Reset session and simulate device archived right before assignment completes
  sessions.set(SESSION_1, { ...sessions.get(SESSION_1)!, device_id: null });
  const origAssign = repo.assignSessionToDevice.bind(repo);
  repo.assignSessionToDevice = async (input) => {
    const res = await origAssign(input);
    const d = devices.get(deviceId)!;
    devices.set(deviceId, { ...d, is_archived: true });
    return res;
  };

  const assignRes = await executeAssignSessionToDevice({
    repo,
    userId: OWNER_ID,
    sessionId: SESSION_1,
    deviceId,
  });
  assert.equal(assignRes.status, 409);
  assert.equal(assignRes.body.code, 'DEVICE_ARCHIVED');
  assert.equal(sessions.get(SESSION_1)?.device_id, null);
});

test('handles legacy unassigned sessions safely across listing, heartbeat, and linking', async () => {
  const { repo } = createMockDeviceRepo({
    sessions: [
      {
        session_id: LEGACY_SESSION,
        user_id: OWNER_ID,
        device_id: null,
        auth_method: 'pin',
        os_family: null,
        browser_family: null,
        device_class: null,
        created_at: '2026-12-26T05:00:00.000Z',
        last_active_at: null,
      },
    ],
  });

  const listed = await executeListDevicesAndSessions({
    repo,
    userId: OWNER_ID,
    currentSessionId: LEGACY_SESSION,
  });
  assert.equal(listed.status, 200);
  const sessions = listed.body.sessions as Array<{
    session_id: string;
    device_id: string | null;
    is_current: boolean;
  }>;
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].device_id, null);
  assert.equal(sessions[0].is_current, true);

  const heartbeat = await recordThrottledSessionActivity({
    repo,
    userId: OWNER_ID,
    sessionId: LEGACY_SESSION,
    metadata: { os_family: 'macOS', browser_family: 'Safari', device_class: 'desktop' },
    nowMs: Date.parse('2026-12-27T08:00:00.000Z'),
  });
  assert.equal(heartbeat.updated, true);

  const linked = await executeRegisterDevice({
    repo,
    userId: OWNER_ID,
    sessionId: LEGACY_SESSION,
    deviceName: 'Legacy Mac',
  });
  assert.equal(linked.status, 200);
  assert.equal(linked.body.session_assigned, true);
});

test('formats fallback unnamed session names, browser/OS labels, and activity timestamps', () => {
  assert.equal(
    formatFallbackDeviceName({ browser_family: 'Chrome', os_family: 'macOS' }),
    'Chrome on macOS'
  );
  assert.equal(
    formatFallbackDeviceName({ browser_family: 'Safari', os_family: 'iOS' }),
    'Safari on iOS'
  );
  assert.equal(
    formatFallbackDeviceName({ browser_family: 'Chrome', os_family: 'Windows' }),
    'Chrome on Windows'
  );
  assert.equal(
    formatFallbackDeviceName({ browser_family: 'Unknown', os_family: 'Unknown' }),
    'Unknown device'
  );
  assert.equal(
    formatBrowserOsLabel({ browser_family: 'Chrome', os_family: 'macOS' }),
    'Chrome · macOS'
  );

  const now = Date.parse('2026-12-27T12:00:00.000Z');
  assert.equal(formatLastActiveLabel(null, now), 'Activity unavailable');
  assert.equal(formatLastActiveLabel('2026-12-27T11:59:40.000Z', now), 'Last active just now');
  assert.equal(
    formatLastActiveLabel('2026-12-27T11:50:00.000Z', now),
    'Last active 10 minutes ago'
  );
  assert.equal(
    formatLastActiveLabel('2026-12-26T10:00:00.000Z', now),
    'Last active yesterday'
  );
});
