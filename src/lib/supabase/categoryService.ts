import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '../../types/database.ts';
import type {
  CategoryLifecycleStatus,
  CreateNeuralGoalInput,
  GoalPriority,
  GoalTimeline,
  UpdateUserCategoryInput,
  UserCategoryRecord,
} from '../../types/category.ts';
import {
  DEFAULT_CATEGORY_ICON_KEY,
  isAccentColorTaken,
  normalizeCategoryAccent,
  normalizeCategoryAccentStrict,
  pickFirstAvailableAccent,
} from '../categoryIcons.ts';
import { sanitizeNeuralReferences } from '../neuralReferences.ts';
import {
  buildBuiltinCategoryRecords,
  normalizeCategorySlug,
  sortCategoryRecords,
  validateCategorySlug,
} from '../categoryRegistry.ts';
import { getNotesDb } from '../notesIndexedDb.ts';
import { generateRandomUUID } from '../uuid.ts';
import { isSupabaseConfigured, supabase } from './client.ts';
import {
  isPersonalDataSyncEnabled,
  isSyncSessionRevoked,
  reportAuthOrRlsError,
  verifySessionAuthorization,
} from './personalDataService.ts';
import { getPendingRoadmapOps } from './roadmapService.ts';
import type { Note } from '../../types/content.ts';

type UserCategoryRow = Database['public']['Tables']['user_categories']['Row'];

export const LOCAL_CATEGORY_USER_ID = 'local-owner';
const PENDING_OPS_STORAGE_PREFIX = 'second-brain.category-pending-ops.';

export type CategoryPendingOp =
  | {
      opId: string;
      type: 'create';
      category: UserCategoryRecord;
      createdAt: number;
    }
  | {
      opId: string;
      type: 'update';
      categoryId: string;
      patch: UpdateUserCategoryInput;
      updatedAt: number;
    }
  | {
      opId: string;
      type: 'archive';
      categoryId: string;
      createdAt: number;
    }
  | {
      opId: string;
      type: 'restore';
      categoryId: string;
      createdAt: number;
    }
  | {
      opId: string;
      type: 'delete';
      categoryId: string;
      createdAt: number;
    }
  | {
      opId: string;
      type: 'reorder';
      orderedIds: string[];
      createdAt: number;
    };

function mapRowToRecord(row: UserCategoryRow): UserCategoryRecord {
  const status = (['planned', 'active', 'archived'].includes(row.status)
    ? row.status
    : 'planned') as CategoryLifecycleStatus;
  const priority = (['high', 'medium', 'low'].includes(row.priority)
    ? row.priority
    : 'medium') as GoalPriority;
  const learningTimeline = (['next', 'later', 'exploring'].includes(row.learning_timeline)
    ? row.learning_timeline
    : 'next') as GoalTimeline;

  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    slug: row.slug,
    description: row.description ?? '',
    icon: row.icon || DEFAULT_CATEGORY_ICON_KEY,
    accentColor: normalizeCategoryAccent(row.accent_color),
    status,
    priority,
    learningTimeline,
    targetStartAt: row.target_start_at ?? null,
    references: sanitizeNeuralReferences(row.reference_links),
    activatedAt: row.activated_at ?? null,
    archivedAt: row.archived_at ?? null,
    orderIndex: typeof row.order_index === 'number' ? row.order_index : 0,
    isBuiltin: Boolean(row.is_builtin),
    subcategories: Array.isArray(row.subcategories) ? row.subcategories : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getPendingOpsStorageKey(userId: string): string {
  return `${PENDING_OPS_STORAGE_PREFIX}${userId}`;
}

export function getPendingCategoryOps(userId: string): CategoryPendingOp[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getPendingOpsStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CategoryPendingOp[]) : [];
  } catch {
    return [];
  }
}

function savePendingCategoryOps(userId: string, ops: CategoryPendingOp[]): void {
  if (typeof window === 'undefined') return;
  try {
    if (ops.length === 0) {
      window.localStorage.removeItem(getPendingOpsStorageKey(userId));
    } else {
      window.localStorage.setItem(getPendingOpsStorageKey(userId), JSON.stringify(ops));
    }
  } catch {
    // ignore storage quota errors
  }
}

function enqueuePendingCategoryOp(userId: string, op: CategoryPendingOp): void {
  const existing = getPendingCategoryOps(userId);
  let next = [...existing];

  // Stale replay protection: if a category is deleted, drop prior create/update/archive/restore ops for it
  if (op.type === 'delete') {
    const hadCreate = next.some((item) => item.type === 'create' && item.category.id === op.categoryId);
    next = next.filter(
      (item) =>
        !(
          (item.type === 'create' && item.category.id === op.categoryId) ||
          ('categoryId' in item && item.categoryId === op.categoryId)
        )
    );
    if (hadCreate) {
      savePendingCategoryOps(userId, next);
      return;
    }
  } else if (op.type === 'reorder') {
    next = next.filter((item) => item.type !== 'reorder');
  }

  next.push(op);
  savePendingCategoryOps(userId, next);
}

export function shouldUseRemoteCategorySync(userId: string | null | undefined): boolean {
  return Boolean(
    userId &&
      userId !== LOCAL_CATEGORY_USER_ID &&
      isSupabaseConfigured() &&
      isPersonalDataSyncEnabled()
  );
}

const RECOVERABLE_PG_CODES = new Set(['40P01', '40001']);

async function runCategoryRpcWithTransientRetry<T>(
  operation: () => PromiseLike<{ data: T | null; error: { code?: string; message?: string } | null }>
): Promise<{ data: T | null; error: { code?: string; message?: string } | null }> {
  const first = await operation();
  if (!first.error || !first.error.code || !RECOVERABLE_PG_CODES.has(first.error.code)) {
    return first;
  }
  await new Promise((resolve) => setTimeout(resolve, 120));
  return operation();
}

export async function fetchCachedUserCategories(userId: string): Promise<UserCategoryRecord[]> {
  try {
    const db = getNotesDb();
    const cached = await db.getAllUserCategories(userId);
    if (cached.length > 0) {
      return sortCategoryRecords(cached);
    }
  } catch {
    // ignore cache read error
  }
  return buildBuiltinCategoryRecords(userId);
}

export async function cacheUserCategories(
  userId: string,
  records: UserCategoryRecord[]
): Promise<void> {
  try {
    const db = getNotesDb();
    await db.replaceUserCategories(userId, records);
  } catch {
    // ignore cache write error
  }
}

export async function replayPendingCategoryOps(
  userId: string,
  client: SupabaseClient<Database> = supabase
): Promise<void> {
  if (!shouldUseRemoteCategorySync(userId)) return;
  const ops = getPendingCategoryOps(userId);
  if (ops.length === 0) return;

  const remaining: CategoryPendingOp[] = [];
  let blocked = false;

  for (const op of ops) {
    if (blocked) {
      remaining.push(op);
      continue;
    }

    try {
      if (op.type === 'create') {
        const { error } = await client.from('user_categories').upsert(
          {
            id: op.category.id,
            user_id: userId,
            name: op.category.name,
            slug: op.category.slug,
            description: op.category.description,
            icon: op.category.icon,
            accent_color: op.category.accentColor,
            status: op.category.status,
            priority: op.category.priority,
            learning_timeline: op.category.learningTimeline,
            target_start_at: op.category.targetStartAt,
            reference_links: op.category.references as unknown as NonNullable<Json>,
            order_index: op.category.orderIndex,
            is_builtin: false,
            subcategories: op.category.subcategories,
          },
          { onConflict: 'id' }
        );
        if (error) throw error;
      } else if (op.type === 'update') {
        const updatePayload: Database['public']['Tables']['user_categories']['Update'] = {};
        if (op.patch.name !== undefined) updatePayload.name = op.patch.name.trim();
        if (op.patch.slug !== undefined) updatePayload.slug = op.patch.slug;
        if (op.patch.icon !== undefined) updatePayload.icon = op.patch.icon;
        if (op.patch.accentColor !== undefined) {
          updatePayload.accent_color = normalizeCategoryAccent(op.patch.accentColor);
        }
        if (op.patch.priority !== undefined) updatePayload.priority = op.patch.priority;
        if (op.patch.learningTimeline !== undefined) {
          updatePayload.learning_timeline = op.patch.learningTimeline;
        }
        if (op.patch.targetStartAt !== undefined) {
          updatePayload.target_start_at = op.patch.targetStartAt;
        }
        if (op.patch.references !== undefined) {
          updatePayload.reference_links = sanitizeNeuralReferences(op.patch.references) as unknown as NonNullable<Json>;
        }

        const { error } = await client
          .from('user_categories')
          .update(updatePayload)
          .eq('id', op.categoryId)
          .eq('user_id', userId);
        if (error) throw error;
      } else if (op.type === 'archive') {
        const { error } = await client.rpc('archive_user_category', {
          p_category_id: op.categoryId,
        });
        if (error) throw error;
      } else if (op.type === 'restore') {
        const { error } = await client.rpc('restore_user_category', {
          p_category_id: op.categoryId,
        });
        if (error) throw error;
      } else if (op.type === 'delete') {
        const { error } = await client
          .from('user_categories')
          .delete()
          .eq('id', op.categoryId)
          .eq('user_id', userId)
          .eq('status', 'planned')
          .eq('is_builtin', false);
        if (error) throw error;
      } else if (op.type === 'reorder') {
        const { error } = await client.rpc('reorder_user_categories', {
          p_ordered_ids: op.orderedIds,
        });
        if (error) throw error;
      }
    } catch (err) {
      const code = (err as { code?: string })?.code;
      // Drop permanently invalid mutations (e.g., not found P0002 or constraint violation 23xxx)
      if (code === 'P0002' || (code && code.startsWith('23'))) {
        continue;
      }
      blocked = true;
      remaining.push(op);
    }
  }

  savePendingCategoryOps(userId, remaining);
}

export async function fetchAndSyncUserCategories(
  userId: string,
  client: SupabaseClient<Database> = supabase
): Promise<UserCategoryRecord[]> {
  if (!shouldUseRemoteCategorySync(userId)) {
    const local = await fetchCachedUserCategories(userId);
    await cacheUserCategories(userId, local);
    return local;
  }

  if (isSyncSessionRevoked()) {
    throw new Error('Unauthorized: Session has been revoked.');
  }

  await replayPendingCategoryOps(userId, client);

  const { data, error } = await client
    .from('user_categories')
    .select('*')
    .eq('user_id', userId)
    .order('order_index', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    void reportAuthOrRlsError(error);
    throw error;
  }

  let rows = data ?? [];
  if (rows.length === 0) {
    const authorized = await verifySessionAuthorization(true);
    if (!authorized) {
      throw new Error('Unauthorized: Session revoked or invalid.');
    }

    const { data: seeded, error: seedError } = await client.rpc('initialize_builtin_categories');
    if (seedError) {
      void reportAuthOrRlsError(seedError);
      throw seedError;
    }
    rows = seeded ?? [];
  }

  const mapped = sortCategoryRecords(rows.map(mapRowToRecord));
  await cacheUserCategories(userId, mapped);
  return mapped;
}

export async function createNeuralGoalRecord(
  userId: string,
  input: CreateNeuralGoalInput,
  existingCategories: UserCategoryRecord[],
  client: SupabaseClient<Database> = supabase
): Promise<UserCategoryRecord> {
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    throw new Error('Goal name is required.');
  }

  const nameConflict = existingCategories.find(
    (c) => c.name.trim().toLowerCase() === trimmedName.toLowerCase()
  );
  if (nameConflict) {
    throw new Error(`A category or goal named "${trimmedName}" already exists.`);
  }

  const rawSlug = input.slug?.trim() ? input.slug : normalizeCategorySlug(trimmedName);
  const slugCheck = validateCategorySlug(rawSlug, existingCategories);
  if (!slugCheck.valid) {
    throw new Error(slugCheck.error || 'Invalid category slug.');
  }

  const plannedCategories = existingCategories.filter((c) => c.status === 'planned');
  const nextOrder =
    plannedCategories.reduce((max, c) => Math.max(max, c.orderIndex), -1) + 1;

  const resolvedAccent = input.accentColor
    ? normalizeCategoryAccentStrict(input.accentColor)
    : pickFirstAvailableAccent(existingCategories);

  if (!resolvedAccent) {
    throw new Error('Accent color must be a valid 6-digit HEX color (e.g. #0D9488).');
  }
  if (isAccentColorTaken(resolvedAccent, existingCategories)) {
    throw new Error(`Accent color ${resolvedAccent} is already assigned to another category or goal.`);
  }

  const now = new Date().toISOString();
  const newRecord: UserCategoryRecord = {
    id: generateRandomUUID(),
    userId,
    name: trimmedName,
    slug: slugCheck.normalized,
    description: '',
    icon: input.icon?.trim() || DEFAULT_CATEGORY_ICON_KEY,
    accentColor: resolvedAccent,
    status: 'planned',
    priority: input.priority ?? 'medium',
    learningTimeline: input.learningTimeline ?? 'next',
    targetStartAt: input.targetStartAt || null,
    references: sanitizeNeuralReferences(input.references),
    activatedAt: null,
    archivedAt: null,
    orderIndex: nextOrder,
    isBuiltin: false,
    subcategories: [],
    createdAt: now,
    updatedAt: now,
  };

  if (shouldUseRemoteCategorySync(userId)) {
    try {
      const { data, error } = await client
        .from('user_categories')
        .insert({
          id: newRecord.id,
          user_id: userId,
          name: newRecord.name,
          slug: newRecord.slug,
          description: newRecord.description,
          icon: newRecord.icon,
          accent_color: newRecord.accentColor,
          status: 'planned',
          priority: newRecord.priority,
          learning_timeline: newRecord.learningTimeline,
          target_start_at: newRecord.targetStartAt,
          reference_links: newRecord.references as unknown as NonNullable<Json>,
          order_index: newRecord.orderIndex,
          is_builtin: false,
          subcategories: [],
        })
        .select('*')
        .single();

      if (error) throw error;
      const synced = mapRowToRecord(data);
      const db = getNotesDb();
      await db.putUserCategory(synced);
      return synced;
    } catch (err) {
      const code = (err as { code?: string })?.code;
      const msg = (err as { message?: string })?.message ?? '';
      if (code && code.startsWith('23')) {
        if (msg.includes('color')) {
          throw new Error(`Accent color ${newRecord.accentColor} is already reserved by another category. Please choose another color.`);
        }
        throw new Error('A category or goal with this slug already exists.');
      }
      enqueuePendingCategoryOp(userId, {
        opId: generateRandomUUID(),
        type: 'create',
        category: newRecord,
        createdAt: Date.now(),
      });
    }
  }

  const db = getNotesDb();
  await db.putUserCategory(newRecord);
  return newRecord;
}

export async function updateUserCategoryRecord(
  userId: string,
  categoryId: string,
  patch: UpdateUserCategoryInput,
  existingCategories: UserCategoryRecord[],
  client: SupabaseClient<Database> = supabase
): Promise<UserCategoryRecord> {
  const existing = existingCategories.find((c) => c.id === categoryId);
  if (!existing) {
    throw new Error('Category or goal not found.');
  }

  const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
  if (!nextName) {
    throw new Error('Goal name is required.');
  }

  const nameConflict = existingCategories.find(
    (c) => c.id !== categoryId && c.name.trim().toLowerCase() === nextName.toLowerCase()
  );
  if (nameConflict) {
    throw new Error(`A category or goal named "${nextName}" already exists.`);
  }

  // Preserve slug after activation unless explicitly planned
  let nextSlug = existing.slug;
  if (patch.slug !== undefined && existing.status === 'planned') {
    const slugCheck = validateCategorySlug(patch.slug, existingCategories, categoryId);
    if (!slugCheck.valid) {
      throw new Error(slugCheck.error || 'Invalid category slug.');
    }
    nextSlug = slugCheck.normalized;
  }

  let nextAccent = existing.accentColor;
  if (patch.accentColor !== undefined) {
    const strictAccent = normalizeCategoryAccentStrict(patch.accentColor);
    if (!strictAccent) {
      throw new Error('Accent color must be a valid 6-digit HEX color (e.g. #0D9488).');
    }
    if (isAccentColorTaken(strictAccent, existingCategories, categoryId)) {
      throw new Error(`Accent color ${strictAccent} is already assigned to another category or goal.`);
    }
    nextAccent = strictAccent;
  }

  const nextReferences =
    patch.references !== undefined
      ? sanitizeNeuralReferences(patch.references)
      : existing.references;

  const updatedRecord: UserCategoryRecord = {
    ...existing,
    name: nextName,
    slug: nextSlug,
    icon: patch.icon !== undefined ? patch.icon.trim() || DEFAULT_CATEGORY_ICON_KEY : existing.icon,
    accentColor: nextAccent,
    priority: patch.priority ?? existing.priority,
    learningTimeline: patch.learningTimeline ?? existing.learningTimeline,
    targetStartAt:
      patch.targetStartAt !== undefined ? patch.targetStartAt || null : existing.targetStartAt,
    references: nextReferences,
    updatedAt: new Date().toISOString(),
  };

  if (shouldUseRemoteCategorySync(userId)) {
    try {
      const updatePayload: Database['public']['Tables']['user_categories']['Update'] = existing.isBuiltin
        ? {
            reference_links: updatedRecord.references as unknown as NonNullable<Json>,
          }
        : {
            name: updatedRecord.name,
            slug: updatedRecord.slug,
            icon: updatedRecord.icon,
            accent_color: updatedRecord.accentColor,
            priority: updatedRecord.priority,
            learning_timeline: updatedRecord.learningTimeline,
            target_start_at: updatedRecord.targetStartAt,
            reference_links: updatedRecord.references as unknown as NonNullable<Json>,
          };

      const { data, error } = await client
        .from('user_categories')
        .update(updatePayload)
        .eq('id', categoryId)
        .eq('user_id', userId)
        .select('*')
        .single();

      if (error) throw error;
      const synced = mapRowToRecord(data);
      const db = getNotesDb();
      await db.putUserCategory(synced);
      return synced;
    } catch (err) {
      const code = (err as { code?: string })?.code;
      const msg = (err as { message?: string })?.message ?? '';
      if (code && code.startsWith('23')) {
        if (msg.includes('color')) {
          throw new Error(`Accent color ${updatedRecord.accentColor} is already reserved by another category. Please choose another color.`);
        }
        throw new Error('A category or goal with this slug already exists.');
      }
      enqueuePendingCategoryOp(userId, {
        opId: generateRandomUUID(),
        type: 'update',
        categoryId,
        patch: {
          ...patch,
          name: updatedRecord.name,
          slug: updatedRecord.slug,
        },
        updatedAt: Date.now(),
      });
    }
  }

  const db = getNotesDb();
  await db.putUserCategory(updatedRecord);
  return updatedRecord;
}

export async function activateNeuralGoalRecord(
  userId: string,
  categoryId: string,
  existingCategories: UserCategoryRecord[],
  client: SupabaseClient<Database> = supabase
): Promise<UserCategoryRecord> {
  const existing = existingCategories.find((c) => c.id === categoryId);
  if (!existing) {
    throw new Error('Neural Goal not found.');
  }
  if (existing.status === 'active') {
    return existing;
  }
  if (existing.status === 'archived') {
    throw new Error('Archived goals must be restored before they can be activated.');
  }

  if (shouldUseRemoteCategorySync(userId)) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error(
        'Goal activation requires an active internet connection so your new learning category can be synced safely.'
      );
    }

    // Flush any pending create/update ops before activating so remote has latest metadata
    await replayPendingCategoryOps(userId, client);
    const remainingOps = getPendingCategoryOps(userId);
    if (
      remainingOps.some(
        (op) =>
          (op.type === 'create' && op.category.id === categoryId) ||
          ('categoryId' in op && op.categoryId === categoryId)
      )
    ) {
      throw new Error(
        'Unable to sync pending goal changes before activation. Please check your connection and try again.'
      );
    }

    const { data, error } = await runCategoryRpcWithTransientRetry(() =>
      client.rpc('activate_neural_goal', {
        p_category_id: categoryId,
      })
    );

    if (error || !data) {
      throw new Error(error?.message || 'Failed to activate Neural Goal.');
    }

    const synced = mapRowToRecord(data);
    const db = getNotesDb();
    await db.putUserCategory(synced);
    return synced;
  }

  const activeCategories = existingCategories.filter((c) => c.status === 'active');
  const nextOrder =
    activeCategories.reduce((max, c) => Math.max(max, c.orderIndex), -1) + 1;
  const now = new Date().toISOString();
  const activated: UserCategoryRecord = {
    ...existing,
    status: 'active',
    activatedAt: existing.activatedAt ?? now,
    archivedAt: null,
    orderIndex: nextOrder,
    updatedAt: now,
  };

  const db = getNotesDb();
  await db.putUserCategory(activated);
  return activated;
}

export interface DeactivateNeuralGoalOptions {
  notes?: readonly Note[];
  roadmapSectionsCount?: number;
}

export async function deactivateNeuralGoalRecord(
  userId: string,
  categoryId: string,
  existingCategories: UserCategoryRecord[],
  options: DeactivateNeuralGoalOptions = {},
  client: SupabaseClient<Database> = supabase
): Promise<UserCategoryRecord> {
  const existing = existingCategories.find((c) => c.id === categoryId);
  if (!existing) {
    throw new Error('Neural Goal not found.');
  }
  if (existing.isBuiltin) {
    throw new Error('Built-in core categories cannot be moved to Upcoming.');
  }
  if (existing.status === 'planned') {
    return existing;
  }
  if (existing.status === 'archived') {
    throw new Error('Archived goals must be restored before moving to Upcoming.');
  }

  const categoryNotes = (options.notes ?? []).filter(
    (note) => note.meta.category === existing.slug
  );
  if (categoryNotes.length > 0) {
    throw new Error(
      `Cannot move "${existing.name}" to Upcoming because it still has ${categoryNotes.length} ${
        categoryNotes.length === 1 ? 'note' : 'notes'
      }. Delete or move those notes first.`
    );
  }

  if ((options.roadmapSectionsCount ?? 0) > 0) {
    throw new Error(
      `Cannot move "${existing.name}" to Upcoming because it has a Neural Roadmap. Clear or remove the roadmap first.`
    );
  }

  const pendingRoadmapOps = getPendingRoadmapOps(userId, existing.slug);
  if (pendingRoadmapOps.length > 0) {
    throw new Error(
      `Cannot move "${existing.name}" to Upcoming while Neural Roadmap changes are pending sync. Please sync first.`
    );
  }

  const db = getNotesDb();
  const lifecycleQueue = await db.getLifecycleQueue<{ noteId?: string; slug?: string }>(userId);
  if (lifecycleQueue.length > 0 && categoryNotes.length > 0) {
    throw new Error(
      `Cannot move "${existing.name}" to Upcoming while learning state changes are pending sync.`
    );
  }

  if (shouldUseRemoteCategorySync(userId)) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error(
        'Moving an active category back to Upcoming requires an active internet connection so dependencies can be verified safely.'
      );
    }

    await replayPendingCategoryOps(userId, client);
    const remainingOps = getPendingCategoryOps(userId);
    if (
      remainingOps.some(
        (op) =>
          (op.type === 'create' && op.category.id === categoryId) ||
          ('categoryId' in op && op.categoryId === categoryId)
      )
    ) {
      throw new Error(
        'Unable to sync pending category changes before moving to Upcoming. Please check your connection and try again.'
      );
    }

    const { data, error } = await runCategoryRpcWithTransientRetry(() =>
      client.rpc('deactivate_neural_goal', {
        p_category_id: categoryId,
      })
    );

    if (error || !data) {
      throw new Error(error?.message || 'Failed to move Neural Goal to Upcoming.');
    }

    const synced = mapRowToRecord(data);
    await db.putUserCategory(synced);
    return synced;
  }

  const plannedCategories = existingCategories.filter((c) => c.status === 'planned');
  const nextOrder =
    plannedCategories.reduce((max, c) => Math.max(max, c.orderIndex), -1) + 1;
  const now = new Date().toISOString();
  const deactivated: UserCategoryRecord = {
    ...existing,
    status: 'planned',
    activatedAt: null,
    archivedAt: null,
    orderIndex: nextOrder,
    updatedAt: now,
  };

  await db.putUserCategory(deactivated);
  return deactivated;
}

export async function archiveUserCategoryRecord(
  userId: string,
  categoryId: string,
  existingCategories: UserCategoryRecord[],
  client: SupabaseClient<Database> = supabase
): Promise<UserCategoryRecord> {
  const existing = existingCategories.find((c) => c.id === categoryId);
  if (!existing) {
    throw new Error('Category or goal not found.');
  }
  if (existing.isBuiltin) {
    throw new Error('Built-in core categories cannot be archived.');
  }
  if (existing.status === 'archived') {
    return existing;
  }

  const now = new Date().toISOString();
  const archived: UserCategoryRecord = {
    ...existing,
    status: 'archived',
    archivedAt: now,
    updatedAt: now,
  };

  if (shouldUseRemoteCategorySync(userId)) {
    try {
      const { data, error } = await client.rpc('archive_user_category', {
        p_category_id: categoryId,
      });
      if (error) throw error;
      const synced = mapRowToRecord(data);
      const db = getNotesDb();
      await db.putUserCategory(synced);
      return synced;
    } catch {
      enqueuePendingCategoryOp(userId, {
        opId: generateRandomUUID(),
        type: 'archive',
        categoryId,
        createdAt: Date.now(),
      });
    }
  }

  const db = getNotesDb();
  await db.putUserCategory(archived);
  return archived;
}

export async function restoreUserCategoryRecord(
  userId: string,
  categoryId: string,
  existingCategories: UserCategoryRecord[],
  client: SupabaseClient<Database> = supabase
): Promise<UserCategoryRecord> {
  const existing = existingCategories.find((c) => c.id === categoryId);
  if (!existing) {
    throw new Error('Category or goal not found.');
  }
  if (existing.status !== 'archived') {
    return existing;
  }

  const targetStatus: CategoryLifecycleStatus = existing.activatedAt ? 'active' : 'planned';
  const targetPool = existingCategories.filter((c) => c.status === targetStatus);
  const nextOrder = targetPool.reduce((max, c) => Math.max(max, c.orderIndex), -1) + 1;

  const restored: UserCategoryRecord = {
    ...existing,
    status: targetStatus,
    archivedAt: null,
    orderIndex: nextOrder,
    updatedAt: new Date().toISOString(),
  };

  if (shouldUseRemoteCategorySync(userId)) {
    try {
      const { data, error } = await client.rpc('restore_user_category', {
        p_category_id: categoryId,
      });
      if (error) throw error;
      const synced = mapRowToRecord(data);
      const db = getNotesDb();
      await db.putUserCategory(synced);
      return synced;
    } catch {
      enqueuePendingCategoryOp(userId, {
        opId: generateRandomUUID(),
        type: 'restore',
        categoryId,
        createdAt: Date.now(),
      });
    }
  }

  const db = getNotesDb();
  await db.putUserCategory(restored);
  return restored;
}

export async function deletePlannedGoalRecord(
  userId: string,
  categoryId: string,
  existingCategories: UserCategoryRecord[],
  client: SupabaseClient<Database> = supabase
): Promise<void> {
  const existing = existingCategories.find((c) => c.id === categoryId);
  if (!existing) return;
  if (existing.isBuiltin || existing.status !== 'planned') {
    throw new Error('Only planned goals can be permanently deleted. Archive active categories instead.');
  }

  if (shouldUseRemoteCategorySync(userId)) {
    try {
      const { error } = await client
        .from('user_categories')
        .delete()
        .eq('id', categoryId)
        .eq('user_id', userId)
        .eq('status', 'planned')
        .eq('is_builtin', false);
      if (error) throw error;
    } catch {
      enqueuePendingCategoryOp(userId, {
        opId: generateRandomUUID(),
        type: 'delete',
        categoryId,
        createdAt: Date.now(),
      });
    }
  }

  const db = getNotesDb();
  await db.deleteUserCategory(userId, categoryId);
}

export async function reorderNeuralGoalsRecords(
  userId: string,
  orderedIds: string[],
  existingCategories: UserCategoryRecord[],
  client: SupabaseClient<Database> = supabase
): Promise<UserCategoryRecord[]> {
  const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
  const now = new Date().toISOString();
  const updated = existingCategories.map((cat) => {
    const newIdx = orderMap.get(cat.id);
    if (newIdx === undefined) return cat;
    return { ...cat, orderIndex: newIdx, updatedAt: now };
  });

  const sorted = sortCategoryRecords(updated);
  await cacheUserCategories(userId, sorted);

  if (shouldUseRemoteCategorySync(userId)) {
    try {
      const { error } = await client.rpc('reorder_user_categories', {
        p_ordered_ids: orderedIds,
      });
      if (error) throw error;
    } catch {
      enqueuePendingCategoryOp(userId, {
        opId: generateRandomUUID(),
        type: 'reorder',
        orderedIds,
        createdAt: Date.now(),
      });
    }
  }

  return sorted;
}
