import type { Category, Note } from '../types/content.ts';

export const UNCATEGORIZED_KEY = '__uncategorized__' as const;
export const UNCATEGORIZED_LABEL = 'Uncategorized' as const;

/**
 * Explicit semantic alias mappings (categorySlug -> normalized alias key -> target canonical label).
 * Semantic aliases are NEVER inferred automatically via fuzzy matching; only explicitly approved
 * mappings may appear here.
 */
export const APPROVED_SUBCATEGORY_ALIASES: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = {};

export interface FocusAreaGroup {
  key: string;
  label: string;
  count: number;
  isCurated: boolean;
  isUncategorized: boolean;
  items: Note[];
}

export interface CategoryTaxonomy {
  totalCount: number;
  namedSubcategoryCount: number;
  focusAreas: FocusAreaGroup[];
  byKey: ReadonlyMap<string, FocusAreaGroup>;
  allTopics: Note[];
}

export interface CategoryMetrics {
  topicsCount: number;
  totalReadingTime: number;
  codeExamples: number;
}

export interface SubcategorySuggestion {
  key: string;
  label: string;
  count: number;
  isCurated: boolean;
}

/**
 * Normalizes a raw subcategory value by collapsing internal whitespace and trimming.
 * Empty or nullish inputs return `undefined`.
 */
export function normalizeSubcategory(value?: string | null): string | undefined {
  if (typeof value !== 'string') return undefined;
  const collapsed = value.replace(/\s+/g, ' ').trim();
  return collapsed.length > 0 ? collapsed : undefined;
}

/**
 * Computes the canonical case-insensitive comparison key for a subcategory label.
 */
export function getSubcategoryKey(value: string): string {
  const normalized = normalizeSubcategory(value);
  return normalized ? normalized.toLowerCase() : '';
}

/**
 * Resolves an explicitly approved semantic alias if one exists for the category.
 */
export function applyApprovedSubcategoryAlias(
  categorySlug: string,
  normalizedValue: string,
  aliases: Readonly<Record<string, Readonly<Record<string, string>>>> = APPROVED_SUBCATEGORY_ALIASES
): string {
  const categoryAliases = aliases[categorySlug];
  if (!categoryAliases) return normalizedValue;
  const key = normalizedValue.toLowerCase();
  return categoryAliases[key] ?? normalizedValue;
}

/**
 * Resolves the display label for a subcategory input within a category:
 * - Normalizes whitespace / returns `undefined` if empty.
 * - Applies only explicitly approved aliases (if any).
 * - Snaps to matching curated casing (case-insensitive).
 * - Otherwise snaps to an existing active note's casing in that category (case-insensitive)
 *   to prevent case/whitespace duplicates.
 */
export function resolveSubcategoryLabel(
  category: Category | undefined,
  rawValue?: string | null,
  categoryNotes: readonly Note[] = [],
  aliases: Readonly<Record<string, Readonly<Record<string, string>>>> = APPROVED_SUBCATEGORY_ALIASES
): string | undefined {
  const clean = normalizeSubcategory(rawValue);
  if (!clean) return undefined;

  const categorySlug = category?.slug ?? '';
  const aliased = categorySlug ? applyApprovedSubcategoryAlias(categorySlug, clean, aliases) : clean;
  const targetKey = getSubcategoryKey(aliased);

  if (category) {
    for (const curated of category.subcategories) {
      const curatedNormalized = normalizeSubcategory(curated);
      if (curatedNormalized && getSubcategoryKey(curatedNormalized) === targetKey) {
        return curatedNormalized;
      }
    }
  }

  for (const note of categoryNotes) {
    if (note.meta.isArchived) continue;
    if (category && note.meta.category !== category.slug) continue;
    const existing = normalizeSubcategory(note.meta.subcategory);
    if (existing && getSubcategoryKey(existing) === targetKey) {
      return existing;
    }
  }

  return aliased;
}

/**
 * Applies consistent update semantics for `subcategory`:
 * - `undefined` (omitted): preserve `existingSubcategory`
 * - `null` or empty/whitespace string: explicitly clear (`undefined`)
 * - non-empty string: normalize and return resolved label
 */
export function resolveSubcategoryPatch(
  existingSubcategory: string | undefined,
  patchSubcategory: string | null | undefined,
  options?: {
    category?: Category;
    categoryNotes?: readonly Note[];
  }
): string | undefined {
  if (patchSubcategory === undefined) {
    return normalizeSubcategory(existingSubcategory);
  }
  if (patchSubcategory === null) {
    return undefined;
  }
  const clean = normalizeSubcategory(patchSubcategory);
  if (!clean) {
    return undefined;
  }
  return options?.category
    ? resolveSubcategoryLabel(options.category, clean, options.categoryNotes ?? [])
    : clean;
}

/**
 * Database-column variant of `resolveSubcategoryPatch` returning `string | null`
 * for nullable PostgreSQL `subcategory TEXT` columns.
 */
export function resolveDbSubcategoryPatch(
  existingSubcategory: string | null | undefined,
  patchSubcategory: string | null | undefined
): string | null {
  return resolveSubcategoryPatch(existingSubcategory ?? undefined, patchSubcategory) ?? null;
}

/**
 * Single-pass category taxonomy builder.
 * Guarantees:
 * - Every active note belongs to exactly one named subcategory or `Uncategorized`.
 * - Empty curated subcategories are omitted from focusAreas on category pages.
 * - Custom subcategories from active notes appear automatically.
 * - `Uncategorized` appears only when notes without a subcategory exist.
 * - `sum(focusAreas.map(f => f.count)) === totalCount` always holds.
 */
export function buildCategoryTaxonomy(
  category: Category,
  topics: readonly Note[],
  aliases: Readonly<Record<string, Readonly<Record<string, string>>>> = APPROVED_SUBCATEGORY_ALIASES
): CategoryTaxonomy {
  const curatedLabelsByKey = new Map<string, string>();
  const curatedOrder: string[] = [];

  for (const rawCurated of category.subcategories) {
    const cleanCurated = normalizeSubcategory(rawCurated);
    if (!cleanCurated) continue;
    const key = getSubcategoryKey(cleanCurated);
    if (!curatedLabelsByKey.has(key)) {
      curatedLabelsByKey.set(key, cleanCurated);
      curatedOrder.push(key);
    }
  }

  const buckets = new Map<string, FocusAreaGroup>();
  const activeTopics: Note[] = [];

  for (const note of topics) {
    if (note.meta.isArchived || note.meta.category !== category.slug) {
      continue;
    }
    activeTopics.push(note);

    const cleanRaw = normalizeSubcategory(note.meta.subcategory);
    if (!cleanRaw) {
      let uncategorized = buckets.get(UNCATEGORIZED_KEY);
      if (!uncategorized) {
        uncategorized = {
          key: UNCATEGORIZED_KEY,
          label: UNCATEGORIZED_LABEL,
          count: 0,
          isCurated: false,
          isUncategorized: true,
          items: [],
        };
        buckets.set(UNCATEGORIZED_KEY, uncategorized);
      }
      uncategorized.items.push(note);
      uncategorized.count += 1;
      continue;
    }

    const aliased = applyApprovedSubcategoryAlias(category.slug, cleanRaw, aliases);
    const key = getSubcategoryKey(aliased);
    const curatedLabel = curatedLabelsByKey.get(key);
    let group = buckets.get(key);
    if (!group) {
      group = {
        key,
        label: curatedLabel ?? aliased,
        count: 0,
        isCurated: Boolean(curatedLabel),
        isUncategorized: false,
        items: [],
      };
      buckets.set(key, group);
    }
    group.items.push(note);
    group.count += 1;
  }

  const focusAreas: FocusAreaGroup[] = [];
  const consumedKeys = new Set<string>();

  for (const key of curatedOrder) {
    const group = buckets.get(key);
    if (group && group.count > 0) {
      focusAreas.push(group);
      consumedKeys.add(key);
    }
  }

  const dynamicGroups: FocusAreaGroup[] = [];
  for (const [key, group] of buckets.entries()) {
    if (consumedKeys.has(key) || group.isUncategorized || group.count === 0) {
      continue;
    }
    dynamicGroups.push(group);
  }
  dynamicGroups.sort((a, b) => a.label.localeCompare(b.label));
  focusAreas.push(...dynamicGroups);

  const uncategorizedGroup = buckets.get(UNCATEGORIZED_KEY);
  if (uncategorizedGroup && uncategorizedGroup.count > 0) {
    focusAreas.push(uncategorizedGroup);
  }

  const byKey = new Map<string, FocusAreaGroup>(focusAreas.map((group) => [group.key, group]));
  const namedSubcategoryCount = focusAreas.filter((group) => !group.isUncategorized).length;

  return {
    totalCount: activeTopics.length,
    namedSubcategoryCount,
    focusAreas,
    byKey,
    allTopics: activeTopics,
  };
}

/**
 * Computes live reading time and code example statistics directly from active notes
 * rather than static build-time MDX registries.
 */
export function computeCategoryMetrics(
  topics: readonly Note[],
  categorySlug?: string
): CategoryMetrics {
  let topicsCount = 0;
  let totalReadingTime = 0;
  let codeExamples = 0;

  for (const topic of topics) {
    if (topic.meta.isArchived) continue;
    if (categorySlug && topic.meta.category !== categorySlug) continue;
    topicsCount += 1;
    totalReadingTime += topic.meta.readingTime || 0;
    codeExamples += topic.codeExamples || 0;
  }

  return {
    topicsCount,
    totalReadingTime,
    codeExamples,
  };
}

/**
 * Builds combined curated + dynamic subcategory suggestions (including note counts)
 * for the Note Editor combobox in a single pass over notes.
 */
export function getSubcategorySuggestions(
  category: Category | undefined,
  notes: readonly Note[]
): SubcategorySuggestion[] {
  if (!category) return [];

  const countsByKey = new Map<string, number>();
  const customLabelsByKey = new Map<string, string>();
  const curatedKeys = new Set<string>();
  const curatedEntries: { key: string; label: string }[] = [];

  for (const rawCurated of category.subcategories) {
    const clean = normalizeSubcategory(rawCurated);
    if (!clean) continue;
    const key = getSubcategoryKey(clean);
    if (!curatedKeys.has(key)) {
      curatedKeys.add(key);
      curatedEntries.push({ key, label: clean });
    }
  }

  for (const note of notes) {
    if (note.meta.isArchived || note.meta.category !== category.slug) continue;
    const clean = normalizeSubcategory(note.meta.subcategory);
    if (!clean) continue;
    const aliased = applyApprovedSubcategoryAlias(category.slug, clean);
    const key = getSubcategoryKey(aliased);
    countsByKey.set(key, (countsByKey.get(key) ?? 0) + 1);
    if (!curatedKeys.has(key) && !customLabelsByKey.has(key)) {
      customLabelsByKey.set(key, aliased);
    }
  }

  const suggestions: SubcategorySuggestion[] = curatedEntries.map(({ key, label }) => ({
    key,
    label,
    count: countsByKey.get(key) ?? 0,
    isCurated: true,
  }));

  const customSuggestions: SubcategorySuggestion[] = Array.from(customLabelsByKey.entries())
    .map(([key, label]) => ({
      key,
      label,
      count: countsByKey.get(key) ?? 0,
      isCurated: false,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));

  return [...suggestions, ...customSuggestions];
}

const STOP_WORDS = new Set(['and', 'or', 'of', 'the', 'in', 'vs', 'to', 'for']);

function tokenizeForSimilarity(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

/**
 * Finds advisory near-match suggestions when the user types a new subcategory
 * that resembles an existing curated or active subcategory (e.g. "Complexity" vs "Complexity Analysis",
 * "Sorting" vs "Sorting Algorithms"). Never silently mutates the user's input.
 */
export function findNearMatchSubcategories(
  rawInput: string,
  suggestions: readonly SubcategorySuggestion[],
  limit = 3
): SubcategorySuggestion[] {
  const clean = normalizeSubcategory(rawInput);
  if (!clean) return [];

  const inputKey = getSubcategoryKey(clean);
  if (suggestions.some((s) => s.key === inputKey)) {
    return [];
  }

  const inputTokens = tokenizeForSimilarity(clean);
  if (inputTokens.length === 0) return [];

  const scored: { suggestion: SubcategorySuggestion; score: number }[] = [];

  for (const suggestion of suggestions) {
    const sugKey = suggestion.key;
    const sugTokens = tokenizeForSimilarity(suggestion.label);

    let score = 0;
    if (sugKey.includes(inputKey) || inputKey.includes(sugKey)) {
      score += 3;
    }

    for (const inTok of inputTokens) {
      for (const sugTok of sugTokens) {
        if (inTok === sugTok) {
          score += 2;
        } else if (
          inTok.length >= 4 &&
          sugTok.length >= 4 &&
          (sugTok.startsWith(inTok.slice(0, 4)) || inTok.startsWith(sugTok.slice(0, 4)))
        ) {
          score += 1;
        }
      }
    }

    if (score > 0) {
      scored.push({ suggestion, score });
    }
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.suggestion.count - a.suggestion.count ||
      Number(b.suggestion.isCurated) - Number(a.suggestion.isCurated) ||
      a.suggestion.label.localeCompare(b.suggestion.label)
  );

  return scored.slice(0, limit).map((entry) => entry.suggestion);
}

/**
 * Computes active named subcategory counts per category slug in a single pass over all notes.
 */
export function countActiveSubcategoriesByCategory(
  notes: readonly Note[],
  categoriesList: readonly Category[]
): Map<string, number> {
  const categoryBySlug = new Map(categoriesList.map((c) => [c.slug, c]));
  const keysByCategory = new Map<string, Set<string>>();

  for (const category of categoriesList) {
    keysByCategory.set(category.slug, new Set());
  }

  for (const note of notes) {
    if (note.meta.isArchived) continue;
    const catSlug = note.meta.category;
    const set = keysByCategory.get(catSlug);
    if (!set) continue;
    const clean = normalizeSubcategory(note.meta.subcategory);
    if (!clean) continue;
    const aliased = applyApprovedSubcategoryAlias(catSlug, clean);
    const key = getSubcategoryKey(aliased);
    if (key) {
      set.add(key);
    }
  }

  const counts = new Map<string, number>();
  for (const [slug, keys] of keysByCategory.entries()) {
    if (categoryBySlug.has(slug)) {
      counts.set(slug, keys.size);
    }
  }
  return counts;
}

/**
 * Finds related categories using normalized overlap of curated and active note subcategories,
 * falling back to the first 3 other categories when no overlap exists.
 */
export function getRelatedCategories(
  currentCategory: Category,
  allCategories: readonly Category[],
  notes: readonly Note[],
  limit = 3
): Category[] {
  const keysByCategory = new Map<string, Set<string>>();
  for (const cat of allCategories) {
    const keys = new Set<string>();
    for (const sub of cat.subcategories) {
      const key = getSubcategoryKey(sub);
      if (key) keys.add(key);
    }
    keysByCategory.set(cat.slug, keys);
  }

  for (const note of notes) {
    if (note.meta.isArchived) continue;
    const keys = keysByCategory.get(note.meta.category);
    if (!keys) continue;
    const clean = normalizeSubcategory(note.meta.subcategory);
    if (!clean) continue;
    const key = getSubcategoryKey(applyApprovedSubcategoryAlias(note.meta.category, clean));
    if (key) keys.add(key);
  }

  const currentKeys = keysByCategory.get(currentCategory.slug) ?? new Set<string>();
  const others = allCategories.filter((item) => item.slug !== currentCategory.slug);
  const overlapping = others.filter((item) => {
    const itemKeys = keysByCategory.get(item.slug);
    if (!itemKeys) return false;
    for (const k of itemKeys) {
      if (currentKeys.has(k)) return true;
    }
    return false;
  });

  if (overlapping.length > 0) {
    return overlapping.slice(0, limit);
  }
  return others.slice(0, limit);
}
