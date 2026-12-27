// ==============================================================================
// Auth-Gate Neural Devices & Session Activity Domain Service
// ==============================================================================
// Pure TypeScript service backing `auth-gate` Edge Function and Node integration
// tests. Enforces coarse metadata allowlists, owner isolation, duplicate
// protection, explicit partial-failure reporting, and throttled activity tracking.
// ==============================================================================

import { logEdgeDiagnostic } from './diagnosticLogger.ts';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const DEVICE_NAME_MAX_LENGTH = 60;
export const ACTIVITY_THROTTLE_MS = 5 * 60 * 1000; // 5 minutes

export class DuplicateDeviceNameError extends Error {
  readonly code = 'DUPLICATE_DEVICE_NAME';

  constructor(message = 'An active device with this name already exists') {
    super(message);
    this.name = 'DuplicateDeviceNameError';
  }
}

function isDuplicateDeviceNameError(err: unknown): boolean {
  if (err instanceof DuplicateDeviceNameError) return true;
  if (err && typeof err === 'object') {
    const code = (err as { code?: unknown }).code;
    if (code === '23505' || code === 'DUPLICATE_DEVICE_NAME') return true;
  }
  return false;
}

export const ALLOWED_OS_FAMILIES = new Set([
  'macOS',
  'iOS',
  'iPadOS',
  'Windows',
  'Android',
  'Linux',
  'ChromeOS',
  'Unknown',
]);

export const ALLOWED_BROWSER_FAMILIES = new Set([
  'Chrome',
  'Safari',
  'Firefox',
  'Edge',
  'Arc',
  'Brave',
  'Opera',
  'Unknown',
]);

export const ALLOWED_DEVICE_CLASSES = new Set([
  'desktop',
  'mobile',
  'tablet',
  'unknown',
] as const);

export type DeviceClass = 'desktop' | 'mobile' | 'tablet' | 'unknown';

export interface CoarseDeviceMetadata {
  os_family?: string | null;
  browser_family?: string | null;
  device_class?: DeviceClass | null;
}

export interface OwnerDeviceRow {
  id: string;
  user_id: string;
  device_name: string;
  is_archived: boolean;
  last_seen_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuthorizedSessionRow {
  session_id: string;
  user_id: string;
  device_id: string | null;
  auth_method: 'pin' | 'passkey' | string;
  os_family: string | null;
  browser_family: string | null;
  device_class: DeviceClass | string | null;
  created_at: string;
  last_active_at: string | null;
}

export interface DeviceRepository {
  cleanupOrphanedSessions(): Promise<void>;
  listDevices(userId: string): Promise<OwnerDeviceRow[]>;
  listAuthorizedSessions(userId: string): Promise<AuthorizedSessionRow[]>;
  findDeviceById(userId: string, deviceId: string): Promise<OwnerDeviceRow | null>;
  findActiveDeviceByName(userId: string, deviceName: string): Promise<OwnerDeviceRow | null>;
  findAuthorizedSession(userId: string, sessionId: string): Promise<AuthorizedSessionRow | null>;
  insertDevice(input: {
    userId: string;
    deviceName: string;
    lastSeenAt: string;
  }): Promise<OwnerDeviceRow>;
  assignSessionToDevice(input: {
    userId: string;
    sessionId: string;
    deviceId: string;
    metadata: CoarseDeviceMetadata;
    lastActiveAt: string;
  }): Promise<AuthorizedSessionRow | null>;
  clearSessionDevice(userId: string, sessionId: string): Promise<void>;
  updateDeviceName(input: {
    userId: string;
    deviceId: string;
    deviceName: string;
    updatedAt: string;
  }): Promise<OwnerDeviceRow | null>;
  touchDeviceLastSeen(userId: string, deviceId: string, lastSeenAt: string): Promise<void>;
  countSessionsForDevice(userId: string, deviceId: string): Promise<number>;
  setDeviceArchived(input: {
    userId: string;
    deviceId: string;
    isArchived: boolean;
    updatedAt: string;
  }): Promise<OwnerDeviceRow | null>;
  touchSessionActivityIfStale(input: {
    userId: string;
    sessionId: string;
    staleBeforeIso: string;
    nowIso: string;
    metadata: CoarseDeviceMetadata;
  }): Promise<{ updated: boolean; deviceId: string | null }>;
  touchDeviceLastSeenIfStale(input: {
    userId: string;
    deviceId: string;
    staleBeforeIso: string;
    nowIso: string;
  }): Promise<void>;
}

export interface DeviceServiceResponse {
  status: number;
  body: Record<string, unknown>;
}

export function sanitizeDeviceMetadata(raw: unknown): CoarseDeviceMetadata {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const obj = raw as Record<string, unknown>;
  const out: CoarseDeviceMetadata = {};

  if (typeof obj.os_family === 'string' && ALLOWED_OS_FAMILIES.has(obj.os_family)) {
    out.os_family = obj.os_family;
  }
  if (typeof obj.browser_family === 'string' && ALLOWED_BROWSER_FAMILIES.has(obj.browser_family)) {
    out.browser_family = obj.browser_family;
  }
  if (
    typeof obj.device_class === 'string' &&
    ALLOWED_DEVICE_CLASSES.has(obj.device_class as DeviceClass)
  ) {
    out.device_class = obj.device_class as DeviceClass;
  }

  return out;
}

export function validateDeviceName(
  raw: unknown
): { ok: true; name: string } | { ok: false; error: string } {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Device name is required' };
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: 'Device name cannot be empty' };
  }
  if (trimmed.length > DEVICE_NAME_MAX_LENGTH) {
    return {
      ok: false,
      error: `Device name must be ${DEVICE_NAME_MAX_LENGTH} characters or fewer`,
    };
  }
  return { ok: true, name: trimmed };
}

function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

function toPublicDevice(row: OwnerDeviceRow) {
  return {
    id: row.id,
    device_name: row.device_name,
    is_archived: Boolean(row.is_archived),
    last_seen_at: row.last_seen_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function toPublicSession(row: AuthorizedSessionRow, currentSessionId: string | null) {
  return {
    session_id: row.session_id,
    device_id: row.device_id ?? null,
    auth_method: row.auth_method === 'passkey' ? 'passkey' : 'pin',
    os_family: row.os_family ?? null,
    browser_family: row.browser_family ?? null,
    device_class: row.device_class ?? null,
    created_at: row.created_at,
    last_active_at: row.last_active_at ?? null,
    is_current: Boolean(currentSessionId && row.session_id === currentSessionId),
  };
}

export async function executeListDevicesAndSessions(params: {
  repo: DeviceRepository;
  userId: string;
  currentSessionId: string | null;
}): Promise<DeviceServiceResponse> {
  try {
    await params.repo.cleanupOrphanedSessions();
  } catch (cleanupErr) {
    logEdgeDiagnostic('warn', 'auth-gate.devices', 'auth.devices.orphan_cleanup_failed', undefined, cleanupErr);
  }

  const [devices, sessions] = await Promise.all([
    params.repo.listDevices(params.userId),
    params.repo.listAuthorizedSessions(params.userId),
  ]);

  return {
    status: 200,
    body: {
      success: true,
      current_session_id: params.currentSessionId,
      devices: devices.map(toPublicDevice),
      sessions: sessions.map((s) => toPublicSession(s, params.currentSessionId)),
    },
  };
}

export async function executeRegisterDevice(params: {
  repo: DeviceRepository;
  userId: string;
  sessionId: string | null;
  deviceName: unknown;
  metadata?: unknown;
  nowIso?: string;
}): Promise<DeviceServiceResponse> {
  if (!isValidUuid(params.sessionId)) {
    return {
      status: 401,
      body: {
        success: false,
        code: 'MISSING_SESSION_ID',
        error: 'Current session identifier is required to register a device',
      },
    };
  }

  const nameValidation = validateDeviceName(params.deviceName);
  if (!nameValidation.ok) {
    return {
      status: 400,
      body: {
        success: false,
        code: 'INVALID_DEVICE_NAME',
        error: nameValidation.error,
      },
    };
  }

  const nowIso = params.nowIso ?? new Date().toISOString();
  const cleanName = nameValidation.name;
  const cleanMeta = sanitizeDeviceMetadata(params.metadata);

  // Duplicate submission / idempotency guard:
  // If an active device with this name already exists, check if the current session
  // is already assigned to it (idempotent retry) vs. conflicting with another device.
  const existing = await params.repo.findActiveDeviceByName(params.userId, cleanName);
  if (existing) {
    const currentSession = await params.repo.findAuthorizedSession(params.userId, params.sessionId);
    if (currentSession?.device_id === existing.id) {
      return {
        status: 200,
        body: {
          success: true,
          device_registered: true,
          session_assigned: true,
          idempotent: true,
          device: toPublicDevice(existing),
          session: toPublicSession(currentSession, params.sessionId),
        },
      };
    }

    return {
      status: 409,
      body: {
        success: false,
        device_registered: false,
        session_assigned: false,
        code: 'DUPLICATE_DEVICE_NAME',
        error: 'An active device with this name already exists. Select it or choose a different name.',
      },
    };
  }

  let createdDevice: OwnerDeviceRow;
  try {
    createdDevice = await params.repo.insertDevice({
      userId: params.userId,
      deviceName: cleanName,
      lastSeenAt: nowIso,
    });
  } catch (insertErr) {
    if (isDuplicateDeviceNameError(insertErr)) {
      const concurrentExisting = await params.repo.findActiveDeviceByName(params.userId, cleanName);
      if (concurrentExisting) {
        const currentSession = await params.repo.findAuthorizedSession(
          params.userId,
          params.sessionId
        );
        if (currentSession?.device_id === concurrentExisting.id) {
          return {
            status: 200,
            body: {
              success: true,
              device_registered: true,
              session_assigned: true,
              idempotent: true,
              device: toPublicDevice(concurrentExisting),
              session: toPublicSession(currentSession, params.sessionId),
            },
          };
        }
      }
      return {
        status: 409,
        body: {
          success: false,
          device_registered: false,
          session_assigned: false,
          code: 'DUPLICATE_DEVICE_NAME',
          error: 'An active device with this name already exists. Select it or choose a different name.',
        },
      };
    }
    logEdgeDiagnostic('error', 'auth-gate.devices', 'auth.devices.register_failed', undefined, insertErr);
    return {
      status: 500,
      body: {
        success: false,
        device_registered: false,
        session_assigned: false,
        code: 'DEVICE_REGISTRATION_FAILED',
        error: 'Failed to register device',
      },
    };
  }

  try {
    const assignedSession = await params.repo.assignSessionToDevice({
      userId: params.userId,
      sessionId: params.sessionId,
      deviceId: createdDevice.id,
      metadata: cleanMeta,
      lastActiveAt: nowIso,
    });

    if (!assignedSession) {
      return {
        status: 500,
        body: {
          success: false,
          device_registered: true,
          session_assigned: false,
          code: 'SESSION_ASSIGNMENT_FAILED',
          error: 'Device was created, but this session could not be associated. Retry assigning the session to the new device.',
          device: toPublicDevice(createdDevice),
        },
      };
    }

    return {
      status: 200,
      body: {
        success: true,
        device_registered: true,
        session_assigned: true,
        device: toPublicDevice(createdDevice),
        session: toPublicSession(assignedSession, params.sessionId),
      },
    };
  } catch (assignErr) {
    logEdgeDiagnostic('error', 'auth-gate.devices', 'auth.devices.session_assign_failed', undefined, assignErr);
    return {
      status: 500,
      body: {
        success: false,
        device_registered: true,
        session_assigned: false,
        code: 'SESSION_ASSIGNMENT_FAILED',
        error: 'Device was created, but this session could not be associated. Retry assigning the session to the new device.',
        device: toPublicDevice(createdDevice),
      },
    };
  }
}

export async function executeAssignSessionToDevice(params: {
  repo: DeviceRepository;
  userId: string;
  sessionId: string | null;
  deviceId: unknown;
  metadata?: unknown;
  nowIso?: string;
}): Promise<DeviceServiceResponse> {
  if (!isValidUuid(params.sessionId)) {
    return {
      status: 401,
      body: {
        success: false,
        code: 'MISSING_SESSION_ID',
        error: 'Current session identifier is required',
      },
    };
  }

  if (!isValidUuid(params.deviceId)) {
    return {
      status: 400,
      body: {
        success: false,
        code: 'INVALID_DEVICE_ID',
        error: 'Invalid device identifier',
      },
    };
  }

  const device = await params.repo.findDeviceById(params.userId, params.deviceId);
  if (!device) {
    return {
      status: 404,
      body: {
        success: false,
        code: 'DEVICE_NOT_FOUND',
        error: 'Device not found',
      },
    };
  }

  if (device.is_archived) {
    return {
      status: 409,
      body: {
        success: false,
        code: 'DEVICE_ARCHIVED',
        error: 'Cannot assign a session to an archived device. Restore the device first.',
      },
    };
  }

  const nowIso = params.nowIso ?? new Date().toISOString();
  const cleanMeta = sanitizeDeviceMetadata(params.metadata);

  const assignedSession = await params.repo.assignSessionToDevice({
    userId: params.userId,
    sessionId: params.sessionId,
    deviceId: device.id,
    metadata: cleanMeta,
    lastActiveAt: nowIso,
  });

  if (!assignedSession) {
    return {
      status: 404,
      body: {
        success: false,
        code: 'SESSION_NOT_FOUND',
        error: 'Current authorized session was not found',
      },
    };
  }

  // Re-verify the device was not archived concurrently during assignment
  const latestDevice = await params.repo.findDeviceById(params.userId, device.id);
  if (!latestDevice || latestDevice.is_archived) {
    await params.repo.clearSessionDevice(params.userId, params.sessionId);
    return {
      status: 409,
      body: {
        success: false,
        code: 'DEVICE_ARCHIVED',
        error: 'Cannot assign a session to an archived device. Restore the device first.',
      },
    };
  }

  await params.repo.touchDeviceLastSeen(params.userId, device.id, nowIso);

  return {
    status: 200,
    body: {
      success: true,
      session_assigned: true,
      device: toPublicDevice({ ...device, last_seen_at: nowIso }),
      session: toPublicSession(assignedSession, params.sessionId),
    },
  };
}

export async function executeRenameDevice(params: {
  repo: DeviceRepository;
  userId: string;
  deviceId: unknown;
  deviceName: unknown;
  nowIso?: string;
}): Promise<DeviceServiceResponse> {
  if (!isValidUuid(params.deviceId)) {
    return {
      status: 400,
      body: {
        success: false,
        code: 'INVALID_DEVICE_ID',
        error: 'Invalid device identifier',
      },
    };
  }

  const nameValidation = validateDeviceName(params.deviceName);
  if (!nameValidation.ok) {
    return {
      status: 400,
      body: {
        success: false,
        code: 'INVALID_DEVICE_NAME',
        error: nameValidation.error,
      },
    };
  }

  const existing = await params.repo.findDeviceById(params.userId, params.deviceId);
  if (!existing) {
    return {
      status: 404,
      body: {
        success: false,
        code: 'DEVICE_NOT_FOUND',
        error: 'Device not found',
      },
    };
  }

  const cleanName = nameValidation.name;
  const conflict = await params.repo.findActiveDeviceByName(params.userId, cleanName);
  if (conflict && conflict.id !== existing.id) {
    return {
      status: 409,
      body: {
        success: false,
        code: 'DUPLICATE_DEVICE_NAME',
        error: 'Another active device already uses this name',
      },
    };
  }

  const nowIso = params.nowIso ?? new Date().toISOString();
  let updated: OwnerDeviceRow | null;
  try {
    updated = await params.repo.updateDeviceName({
      userId: params.userId,
      deviceId: existing.id,
      deviceName: cleanName,
      updatedAt: nowIso,
    });
  } catch (updateErr) {
    if (isDuplicateDeviceNameError(updateErr)) {
      return {
        status: 409,
        body: {
          success: false,
          code: 'DUPLICATE_DEVICE_NAME',
          error: 'Another active device already uses this name',
        },
      };
    }
    throw updateErr;
  }

  if (!updated) {
    return {
      status: 404,
      body: {
        success: false,
        code: 'DEVICE_NOT_FOUND',
        error: 'Device not found',
      },
    };
  }

  return {
    status: 200,
    body: {
      success: true,
      device: toPublicDevice(updated),
    },
  };
}

export async function executeArchiveDevice(params: {
  repo: DeviceRepository;
  userId: string;
  deviceId: unknown;
  nowIso?: string;
}): Promise<DeviceServiceResponse> {
  if (!isValidUuid(params.deviceId)) {
    return {
      status: 400,
      body: {
        success: false,
        code: 'INVALID_DEVICE_ID',
        error: 'Invalid device identifier',
      },
    };
  }

  const existing = await params.repo.findDeviceById(params.userId, params.deviceId);
  if (!existing) {
    return {
      status: 404,
      body: {
        success: false,
        code: 'DEVICE_NOT_FOUND',
        error: 'Device not found',
      },
    };
  }

  if (existing.is_archived) {
    return {
      status: 200,
      body: {
        success: true,
        idempotent: true,
        device: toPublicDevice(existing),
      },
    };
  }

  try {
    await params.repo.cleanupOrphanedSessions();
  } catch {
    // Best-effort cleanup before counting remaining sessions
  }

  const sessionCount = await params.repo.countSessionsForDevice(params.userId, existing.id);
  if (sessionCount > 0) {
    return {
      status: 409,
      body: {
        success: false,
        code: 'DEVICE_HAS_ACTIVE_SESSIONS',
        error: 'Cannot archive a device while it still has authorized sessions.',
      },
    };
  }

  const nowIso = params.nowIso ?? new Date().toISOString();
  const updated = await params.repo.setDeviceArchived({
    userId: params.userId,
    deviceId: existing.id,
    isArchived: true,
    updatedAt: nowIso,
  });

  if (!updated) {
    return {
      status: 404,
      body: {
        success: false,
        code: 'DEVICE_NOT_FOUND',
        error: 'Device not found',
      },
    };
  }

  // Re-verify no session was assigned concurrently during archive
  const postArchiveSessions = await params.repo.countSessionsForDevice(params.userId, existing.id);
  if (postArchiveSessions > 0) {
    await params.repo.setDeviceArchived({
      userId: params.userId,
      deviceId: existing.id,
      isArchived: false,
      updatedAt: new Date().toISOString(),
    });
    return {
      status: 409,
      body: {
        success: false,
        code: 'DEVICE_HAS_ACTIVE_SESSIONS',
        error: 'Cannot archive a device while it still has authorized sessions.',
      },
    };
  }

  return {
    status: 200,
    body: {
      success: true,
      device: toPublicDevice(updated),
    },
  };
}

export async function executeRestoreDevice(params: {
  repo: DeviceRepository;
  userId: string;
  deviceId: unknown;
  nowIso?: string;
}): Promise<DeviceServiceResponse> {
  if (!isValidUuid(params.deviceId)) {
    return {
      status: 400,
      body: {
        success: false,
        code: 'INVALID_DEVICE_ID',
        error: 'Invalid device identifier',
      },
    };
  }

  const existing = await params.repo.findDeviceById(params.userId, params.deviceId);
  if (!existing) {
    return {
      status: 404,
      body: {
        success: false,
        code: 'DEVICE_NOT_FOUND',
        error: 'Device not found',
      },
    };
  }

  if (!existing.is_archived) {
    return {
      status: 200,
      body: {
        success: true,
        idempotent: true,
        device: toPublicDevice(existing),
      },
    };
  }

  const conflict = await params.repo.findActiveDeviceByName(params.userId, existing.device_name);
  if (conflict && conflict.id !== existing.id) {
    return {
      status: 409,
      body: {
        success: false,
        code: 'DUPLICATE_DEVICE_NAME',
        error: 'An active device already uses this name. Rename one before restoring.',
      },
    };
  }

  const nowIso = params.nowIso ?? new Date().toISOString();
  let updated: OwnerDeviceRow | null;
  try {
    updated = await params.repo.setDeviceArchived({
      userId: params.userId,
      deviceId: existing.id,
      isArchived: false,
      updatedAt: nowIso,
    });
  } catch (restoreErr) {
    if (isDuplicateDeviceNameError(restoreErr)) {
      return {
        status: 409,
        body: {
          success: false,
          code: 'DUPLICATE_DEVICE_NAME',
          error: 'An active device already uses this name. Rename one before restoring.',
        },
      };
    }
    throw restoreErr;
  }

  if (!updated) {
    return {
      status: 404,
      body: {
        success: false,
        code: 'DEVICE_NOT_FOUND',
        error: 'Device not found',
      },
    };
  }

  // Re-verify no session was assigned concurrently during archive
  const postArchiveSessions = await params.repo.countSessionsForDevice(params.userId, existing.id);
  if (postArchiveSessions > 0) {
    await params.repo.setDeviceArchived({
      userId: params.userId,
      deviceId: existing.id,
      isArchived: false,
      updatedAt: new Date().toISOString(),
    });
    return {
      status: 409,
      body: {
        success: false,
        code: 'DEVICE_HAS_ACTIVE_SESSIONS',
        error: 'Cannot archive a device while it still has authorized sessions.',
      },
    };
  }

  return {
    status: 200,
    body: {
      success: true,
      device: toPublicDevice(updated),
    },
  };
}

/**
 * Updates `owner_authorized_sessions.last_active_at` and associated
 * `owner_devices.last_seen_at` at most once per `throttleMs` (default 5 minutes).
 * Best-effort: swallows errors so activity tracking never revokes or fails a valid session.
 */
export async function recordThrottledSessionActivity(params: {
  repo: DeviceRepository;
  userId: string;
  sessionId: string;
  metadata?: unknown;
  nowMs?: number;
  throttleMs?: number;
}): Promise<{ updated: boolean }> {
  const nowMs = params.nowMs ?? Date.now();
  const throttleMs = params.throttleMs ?? ACTIVITY_THROTTLE_MS;
  const nowIso = new Date(nowMs).toISOString();
  const staleBeforeIso = new Date(nowMs - throttleMs).toISOString();
  const cleanMeta = sanitizeDeviceMetadata(params.metadata);

  try {
    const res = await params.repo.touchSessionActivityIfStale({
      userId: params.userId,
      sessionId: params.sessionId,
      staleBeforeIso,
      nowIso,
      metadata: cleanMeta,
    });

    if (res.updated && res.deviceId) {
      await params.repo.touchDeviceLastSeenIfStale({
        userId: params.userId,
        deviceId: res.deviceId,
        staleBeforeIso,
        nowIso,
      });
    }

    return { updated: res.updated };
  } catch (err) {
    logEdgeDiagnostic('warn', 'auth-gate.devices', 'auth.session.activity_touch_failed', undefined, err);
    return { updated: false };
  }
}
