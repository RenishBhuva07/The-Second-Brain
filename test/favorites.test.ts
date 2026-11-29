import test from 'node:test';
import assert from 'node:assert/strict';

// Mock localStorage in global scope for testing persistence
const storage = new Map<string, string>();
const mockLocalStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => { storage.set(key, value); },
  removeItem: (key: string) => { storage.delete(key); },
  clear: () => { storage.clear(); },
};
(globalThis as unknown as { window: unknown }).window = {
  localStorage: mockLocalStorage,
};

// Import storage and favorites helpers
import { readStorage, writeStorage } from '../src/lib/storage.ts';
import {
  FAVORITES_STORAGE_KEY,
  loadStoredFavorites,
  saveStoredFavorites,
  toggleFavoriteSlug,
  addFavoriteSlug,
  removeFavoriteSlug,
} from '../src/lib/favorites.ts';

test('1. A note can be added to Favorites', () => {
  storage.clear();
  const slug = 'react-server-components';
  const initialFavorites: string[] = [];
  const nextFavorites = addFavoriteSlug(initialFavorites, slug);
  saveStoredFavorites(nextFavorites);

  const stored = loadStoredFavorites();
  assert.equal(stored.length, 1);
  assert.equal(stored[0], slug);
});

test('2. A note can be removed from Favorites', () => {
  const slug = 'react-server-components';
  const current = loadStoredFavorites();
  assert.ok(current.includes(slug));

  const afterRemoval = removeFavoriteSlug(current, slug);
  saveStoredFavorites(afterRemoval);

  const stored = loadStoredFavorites();
  assert.equal(stored.length, 0);
  assert.ok(!stored.includes(slug));
});

test('3. Favorite status persists across application reload', () => {
  storage.clear();
  const sampleSlugs = ['typescript-generics', 'docker-containers'];
  saveStoredFavorites(sampleSlugs);

  // Simulate cold reload by reading freshly from storage
  const reloaded = loadStoredFavorites();
  assert.deepEqual(reloaded, sampleSlugs);
});

test('4. A note can be both bookmarked and favorited simultaneously', () => {
  storage.clear();
  const BOOKMARKS_STORAGE_KEY = 'second-brain.user-data';
  const testSlug = 'database-indexing';

  // Add bookmark in user-data
  writeStorage(BOOKMARKS_STORAGE_KEY, { bookmarks: [testSlug], recent: [] });
  // Add favorite in favorites
  saveStoredFavorites([testSlug]);

  const bookmarksData = readStorage<{ bookmarks: string[] }>(BOOKMARKS_STORAGE_KEY, { bookmarks: [] });
  const favoritesData = loadStoredFavorites();

  assert.ok(bookmarksData.bookmarks.includes(testSlug), 'Note should be bookmarked');
  assert.ok(favoritesData.includes(testSlug), 'Note should be favorited');
});

test('5. Removing a favorite does not remove its bookmark', () => {
  const BOOKMARKS_STORAGE_KEY = 'second-brain.user-data';
  const testSlug = 'database-indexing';

  // Remove from favorites only
  const favoritesData = loadStoredFavorites();
  const updatedFavorites = removeFavoriteSlug(favoritesData, testSlug);
  saveStoredFavorites(updatedFavorites);

  // Check bookmarks still intact
  const bookmarksData = readStorage<{ bookmarks: string[] }>(BOOKMARKS_STORAGE_KEY, { bookmarks: [] });
  const freshFavorites = loadStoredFavorites();

  assert.ok(!freshFavorites.includes(testSlug), 'Favorite should be removed');
  assert.ok(bookmarksData.bookmarks.includes(testSlug), 'Bookmark must remain untouched');
});

test('6. Removing a bookmark does not remove its favorite', () => {
  const BOOKMARKS_STORAGE_KEY = 'second-brain.user-data';
  const testSlug = 'state-management';

  // Set up both
  writeStorage(BOOKMARKS_STORAGE_KEY, { bookmarks: [testSlug], recent: [] });
  saveStoredFavorites([testSlug]);

  // Remove from bookmarks
  const bookmarksData = readStorage<{ bookmarks: string[] }>(BOOKMARKS_STORAGE_KEY, { bookmarks: [] });
  writeStorage(BOOKMARKS_STORAGE_KEY, {
    bookmarks: bookmarksData.bookmarks.filter(s => s !== testSlug),
    recent: [],
  });

  const freshBookmarks = readStorage<{ bookmarks: string[] }>(BOOKMARKS_STORAGE_KEY, { bookmarks: [] });
  const freshFavorites = loadStoredFavorites();

  assert.ok(!freshBookmarks.bookmarks.includes(testSlug), 'Bookmark should be removed');
  assert.ok(freshFavorites.includes(testSlug), 'Favorite must remain untouched');
});

test('7. Adding a favorite does NOT automatically bookmark it', () => {
  storage.clear();
  const BOOKMARKS_STORAGE_KEY = 'second-brain.user-data';
  const testSlug = 'css-subgrid';

  // User favorites a note
  saveStoredFavorites([testSlug]);

  const bookmarksData = readStorage<{ bookmarks: string[] }>(BOOKMARKS_STORAGE_KEY, { bookmarks: [] });
  const favoritesData = loadStoredFavorites();

  assert.ok(favoritesData.includes(testSlug));
  assert.ok(!bookmarksData.bookmarks.includes(testSlug), 'Favorites must NOT contaminate bookmarks');
});

test('8. Duplicate favorites cannot be created', () => {
  const slug = 'graphql-federation';
  const favorites = [slug];

  // Try adding duplicate via addFavoriteSlug
  const withDuplicate = addFavoriteSlug(favorites, slug);
  assert.equal(withDuplicate.length, 1);
  assert.equal(withDuplicate[0], slug);

  // Try saving list with duplicate
  saveStoredFavorites([slug, slug, slug]);
  const loaded = loadStoredFavorites();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0], slug);
});

test('9. Toggle favorite operates correctly', () => {
  const slug = 'async-await-concurrency';
  let list: string[] = [];

  // Toggle on
  list = toggleFavoriteSlug(list, slug);
  assert.deepEqual(list, [slug]);

  // Toggle off
  list = toggleFavoriteSlug(list, slug);
  assert.deepEqual(list, []);
});

test('10. Storage schema backward and forward compatibility', () => {
  // Test reading legacy or object-based structures
  const mixedData = ['slug-1', { slug: 'slug-2' }, 'slug-1'];
  storage.set(FAVORITES_STORAGE_KEY, JSON.stringify(mixedData));

  const loaded = loadStoredFavorites();
  assert.deepEqual(loaded, ['slug-1', 'slug-2']);
});
