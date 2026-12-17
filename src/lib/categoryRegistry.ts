import { categories as builtinCategories } from '../data/categories.ts';
import {
  DEFAULT_CATEGORY_ACCENT,
  DEFAULT_CATEGORY_ICON_KEY,
  normalizeCategoryAccent,
  resolveCategoryIcon,
} from './categoryIcons.ts';
import type {
  CategoryLifecycleStatus,
  GoalPriority,
  GoalTimeline,
  ResolvedCategory,
  UserCategoryRecord,
} from '../types/category.ts';
import { RESERVED_CATEGORY_SLUGS } from '../types/category.ts';

const BUILTIN_ICON_KEYS: Readonly<Record<string, string>> = {
  javascript: 'braces',
  react: 'atom',
  'react-native': 'smartphone',
  nodejs: 'server',
  dsa: 'binary',
  'system-design': 'network',
  typescript: 'shield-check',
  'web-development': 'globe',
};

export function normalizeCategorySlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 80);
}

export function validateCategorySlug(
  slug: string,
  existingRecords: readonly Pick<UserCategoryRecord, 'id' | 'slug'>[],
  excludeId?: string
): { valid: boolean; normalized: string; error?: string } {
  const normalized = normalizeCategorySlug(slug);
  if (!normalized) {
    return { valid: false, normalized, error: 'Slug is required and must contain letters or numbers.' };
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Slug may only contain lowercase letters, numbers, and single hyphens.',
    };
  }
  if (RESERVED_CATEGORY_SLUGS.has(normalized)) {
    return {
      valid: false,
      normalized,
      error: `"${normalized}" is a reserved route name. Please choose another slug.`,
    };
  }
  const duplicate = existingRecords.find(
    (rec) => rec.slug.toLowerCase() === normalized && rec.id !== excludeId
  );
  if (duplicate) {
    return {
      valid: false,
      normalized,
      error: `A category or goal with slug "${normalized}" already exists.`,
    };
  }
  return { valid: true, normalized };
}

export function buildBuiltinCategoryRecords(userId: string): UserCategoryRecord[] {
  const now = new Date(0).toISOString();
  return builtinCategories.map((cat, index) => ({
    id: `builtin-${cat.slug}`,
    userId,
    name: cat.title,
    slug: cat.slug,
    description: cat.description,
    icon: BUILTIN_ICON_KEYS[cat.slug] ?? DEFAULT_CATEGORY_ICON_KEY,
    accentColor: normalizeCategoryAccent(cat.accent),
    status: 'active',
    priority: 'medium',
    learningTimeline: 'next',
    targetStartAt: null,
    references: [],
    activatedAt: null,
    archivedAt: null,
    orderIndex: index,
    isBuiltin: true,
    subcategories: [...cat.subcategories],
    createdAt: now,
    updatedAt: now,
  }));
}

export function toResolvedCategory(record: UserCategoryRecord): ResolvedCategory {
  return {
    id: record.id,
    slug: record.slug,
    title: record.name,
    description: record.description,
    icon: resolveCategoryIcon(record.icon),
    iconKey: record.icon,
    accent: normalizeCategoryAccent(record.accentColor),
    subcategories: record.subcategories ?? [],
    status: record.status,
    priority: record.priority,
    learningTimeline: record.learningTimeline,
    targetStartAt: record.targetStartAt,
    references: record.references ?? [],
    activatedAt: record.activatedAt,
    archivedAt: record.archivedAt,
    orderIndex: record.orderIndex,
    isBuiltin: record.isBuiltin,
  };
}

export function sortCategoryRecords(records: readonly UserCategoryRecord[]): UserCategoryRecord[] {
  return [...records].sort((a, b) => {
    if (a.orderIndex !== b.orderIndex) return a.orderIndex - b.orderIndex;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

// Module-level synchronous snapshot kept in sync by CategoryProvider so non-hook
// helpers (e.g. resolveCategoryArtwork) can resolve dynamic categories safely.
let dynamicCategorySnapshot: ResolvedCategory[] = buildBuiltinCategoryRecords('local').map(toResolvedCategory);

export function setDynamicCategorySnapshot(records: readonly UserCategoryRecord[]): void {
  dynamicCategorySnapshot = sortCategoryRecords(records).map(toResolvedCategory);
}

export function getDynamicCategorySnapshot(): ResolvedCategory[] {
  return dynamicCategorySnapshot;
}

export function resolveDynamicCategoryBySlug(slug: string): ResolvedCategory | undefined {
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return undefined;
  return dynamicCategorySnapshot.find((c) => c.slug.toLowerCase() === normalized);
}

export function createFallbackResolvedCategory(slug: string): ResolvedCategory {
  const normalized = normalizeCategorySlug(slug) || slug.trim().toLowerCase() || 'unknown';
  const title = normalized
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
  return {
    slug: normalized,
    title: title || 'Custom Category',
    description: '',
    icon: resolveCategoryIcon(DEFAULT_CATEGORY_ICON_KEY),
    iconKey: DEFAULT_CATEGORY_ICON_KEY,
    accent: DEFAULT_CATEGORY_ACCENT,
    subcategories: [],
    status: 'active' as CategoryLifecycleStatus,
    priority: 'medium' as GoalPriority,
    learningTimeline: 'next' as GoalTimeline,
    references: [],
    orderIndex: 999,
    isBuiltin: false,
  };
}

const TIMELINE_WEIGHT: Record<GoalTimeline, number> = {
  next: 0,
  later: 1,
  exploring: 2,
};

const PRIORITY_WEIGHT: Record<GoalPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export function selectTopUpcomingGoals(
  plannedGoals: readonly UserCategoryRecord[],
  limit: number = 3
): UserCategoryRecord[] {
  return [...plannedGoals]
    .sort((a, b) => {
      const timelineDiff = TIMELINE_WEIGHT[a.learningTimeline] - TIMELINE_WEIGHT[b.learningTimeline];
      if (timelineDiff !== 0) return timelineDiff;
      const priorityDiff = PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
      if (priorityDiff !== 0) return priorityDiff;
      if (a.orderIndex !== b.orderIndex) return a.orderIndex - b.orderIndex;
      return a.createdAt.localeCompare(b.createdAt);
    })
    .slice(0, limit);
}
