import { readStorage, writeStorage } from './storage.ts';

export const FAVORITES_STORAGE_KEY = 'second-brain.favorites';
export const LEGACY_FAVORITES_STORAGE_KEY = 'notely.favorites';

export function loadStoredFavorites(): string[] {
  const stored =
    readStorage<unknown>(FAVORITES_STORAGE_KEY, null) ??
    readStorage<unknown>(LEGACY_FAVORITES_STORAGE_KEY, []);

  if (Array.isArray(stored)) {
    const uniqueSlugs: string[] = [];
    for (const item of stored) {
      if (typeof item === 'string' && item.trim()) {
        const slug = item.trim();
        if (!uniqueSlugs.includes(slug)) {
          uniqueSlugs.push(slug);
        }
      } else if (
        item &&
        typeof item === 'object' &&
        'slug' in item &&
        typeof (item as { slug: unknown }).slug === 'string'
      ) {
        const slug = (item as { slug: string }).slug.trim();
        if (slug && !uniqueSlugs.includes(slug)) {
          uniqueSlugs.push(slug);
        }
      }
    }
    return uniqueSlugs;
  }
  return [];
}

export function saveStoredFavorites(favorites: string[]): void {
  const unique = Array.from(new Set(favorites.filter((s) => typeof s === 'string' && s.trim().length > 0)));
  writeStorage(FAVORITES_STORAGE_KEY, unique);
}

export function toggleFavoriteSlug(favorites: string[], slug: string): string[] {
  if (!slug) return favorites;
  if (favorites.includes(slug)) {
    return favorites.filter((id) => id !== slug);
  }
  return [slug, ...favorites.filter((id) => id !== slug)];
}

export function addFavoriteSlug(favorites: string[], slug: string): string[] {
  if (!slug || favorites.includes(slug)) return favorites;
  return [slug, ...favorites];
}

export function removeFavoriteSlug(favorites: string[], slug: string): string[] {
  if (!slug) return favorites;
  return favorites.filter((id) => id !== slug);
}
