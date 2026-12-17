import type { NoteTombstone, StoredUserNote } from '../types/content.ts';
import type { CategoryRoadmap } from '../types/roadmap.ts';
import type { UserCategoryRecord } from '../types/category.ts';

const DB_NAME = 'notely_notes_db';
const DB_VERSION = 4;
const STORE_USER_NOTES = 'user_notes';
const STORE_TOMBSTONES = 'tombstones';
const STORE_ROADMAPS = 'user_category_roadmaps';
const STORE_LIFECYCLE_QUEUE = 'lifecycle_mutations';
const STORE_USER_CATEGORIES = 'user_categories';

interface StoredCategoryRoadmapRecord {
  cacheKey: string;
  userId: string;
  categoryId: string;
  roadmap: CategoryRoadmap;
  cachedAt: number;
}

interface StoredUserCategoryRecord {
  cacheKey: string;
  userId: string;
  categoryId: string;
  category: UserCategoryRecord;
  cachedAt: number;
}

function getCategoryCacheKey(userId: string, categoryId: string): string {
  return `${userId}::${categoryId}`;
}

function getRoadmapCacheKey(userId: string, categoryId: string): string {
  return `${userId}::${categoryId}`;
}

export interface INotesDb {
  getAllUserNotes(): Promise<StoredUserNote[]>;
  getUserNoteById(id: string): Promise<StoredUserNote | null>;
  getUserNoteBySlug(slug: string): Promise<StoredUserNote | null>;
  putUserNote(note: StoredUserNote): Promise<void>;
  deleteUserNote(id: string): Promise<boolean>;
  getAllTombstones(): Promise<NoteTombstone[]>;
  getTombstoneByIdOrSlug(idOrSlug: string): Promise<NoteTombstone | null>;
  putTombstone(tombstone: NoteTombstone): Promise<void>;
  deleteTombstone(id: string): Promise<boolean>;
  getCategoryRoadmap(userId: string, categoryId: string): Promise<CategoryRoadmap | null>;
  getAllCategoryRoadmaps(userId: string): Promise<CategoryRoadmap[]>;
  putCategoryRoadmap(roadmap: CategoryRoadmap): Promise<void>;
  deleteCategoryRoadmap(userId: string, categoryId: string): Promise<boolean>;
  getLifecycleQueue<T>(userId: string): Promise<T[]>;
  saveLifecycleQueue<T>(userId: string, queue: T[]): Promise<void>;
  getAllUserCategories(userId: string): Promise<UserCategoryRecord[]>;
  putUserCategory(category: UserCategoryRecord): Promise<void>;
  replaceUserCategories(userId: string, categories: UserCategoryRecord[]): Promise<void>;
  deleteUserCategory(userId: string, categoryId: string): Promise<boolean>;
  clearAll(): Promise<void>;
}

/**
 * In-memory fallback implementation for environments without IndexedDB (e.g. Node tests).
 */
class MemoryNotesDb implements INotesDb {
  private userNotes = new Map<string, StoredUserNote>();
  private tombstones = new Map<string, NoteTombstone>();
  private roadmaps = new Map<string, StoredCategoryRoadmapRecord>();
  private lifecycleQueues = new Map<string, unknown[]>();
  private userCategories = new Map<string, StoredUserCategoryRecord>();

  async getAllUserNotes(): Promise<StoredUserNote[]> {
    return Array.from(this.userNotes.values());
  }

  async getUserNoteById(id: string): Promise<StoredUserNote | null> {
    return this.userNotes.get(id) ?? null;
  }

  async getUserNoteBySlug(slug: string): Promise<StoredUserNote | null> {
    for (const note of this.userNotes.values()) {
      if (note.meta.slug === slug) return note;
    }
    return null;
  }

  async putUserNote(note: StoredUserNote): Promise<void> {
    this.userNotes.set(note.id, { ...note });
  }

  async deleteUserNote(id: string): Promise<boolean> {
    return this.userNotes.delete(id);
  }

  async getAllTombstones(): Promise<NoteTombstone[]> {
    return Array.from(this.tombstones.values());
  }

  async getTombstoneByIdOrSlug(idOrSlug: string): Promise<NoteTombstone | null> {
    const byId = this.tombstones.get(idOrSlug);
    if (byId) return byId;
    for (const t of this.tombstones.values()) {
      if (t.slug === idOrSlug) return t;
    }
    return null;
  }

  async putTombstone(tombstone: NoteTombstone): Promise<void> {
    this.tombstones.set(tombstone.id, { ...tombstone });
  }

  async deleteTombstone(id: string): Promise<boolean> {
    return this.tombstones.delete(id);
  }

  async getCategoryRoadmap(userId: string, categoryId: string): Promise<CategoryRoadmap | null> {
    const rec = this.roadmaps.get(getRoadmapCacheKey(userId, categoryId));
    return rec ? structuredClone(rec.roadmap) : null;
  }

  async getAllCategoryRoadmaps(userId: string): Promise<CategoryRoadmap[]> {
    const results: CategoryRoadmap[] = [];
    for (const rec of this.roadmaps.values()) {
      if (rec.userId === userId) {
        results.push(structuredClone(rec.roadmap));
      }
    }
    return results;
  }

  async putCategoryRoadmap(roadmap: CategoryRoadmap): Promise<void> {
    const cacheKey = getRoadmapCacheKey(roadmap.userId, roadmap.categoryId);
    this.roadmaps.set(cacheKey, {
      cacheKey,
      userId: roadmap.userId,
      categoryId: roadmap.categoryId,
      roadmap: structuredClone(roadmap),
      cachedAt: Date.now(),
    });
  }

  async deleteCategoryRoadmap(userId: string, categoryId: string): Promise<boolean> {
    return this.roadmaps.delete(getRoadmapCacheKey(userId, categoryId));
  }

  async getLifecycleQueue<T>(userId: string): Promise<T[]> {
    return (this.lifecycleQueues.get(userId) as T[] | undefined) ?? [];
  }

  async saveLifecycleQueue<T>(userId: string, queue: T[]): Promise<void> {
    this.lifecycleQueues.set(userId, queue);
  }

  async getAllUserCategories(userId: string): Promise<UserCategoryRecord[]> {
    const results: UserCategoryRecord[] = [];
    for (const rec of this.userCategories.values()) {
      if (rec.userId === userId) {
        results.push(structuredClone(rec.category));
      }
    }
    return results;
  }

  async putUserCategory(category: UserCategoryRecord): Promise<void> {
    const cacheKey = getCategoryCacheKey(category.userId, category.id);
    this.userCategories.set(cacheKey, {
      cacheKey,
      userId: category.userId,
      categoryId: category.id,
      category: structuredClone(category),
      cachedAt: Date.now(),
    });
  }

  async replaceUserCategories(userId: string, categories: UserCategoryRecord[]): Promise<void> {
    for (const [key, rec] of this.userCategories.entries()) {
      if (rec.userId === userId) {
        this.userCategories.delete(key);
      }
    }
    for (const cat of categories) {
      await this.putUserCategory(cat);
    }
  }

  async deleteUserCategory(userId: string, categoryId: string): Promise<boolean> {
    return this.userCategories.delete(getCategoryCacheKey(userId, categoryId));
  }

  async clearAll(): Promise<void> {
    this.userNotes.clear();
    this.tombstones.clear();
    this.roadmaps.clear();
    this.lifecycleQueues.clear();
    this.userCategories.clear();
  }
}

/**
 * Native IndexedDB implementation.
 */
class IndexedDbNotesDb implements INotesDb {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private getDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;

    this.dbPromise = new Promise((resolve, reject) => {
      if (typeof window === 'undefined' || !window.indexedDB) {
        reject(new Error('IndexedDB is not available'));
        return;
      }

      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;

        // User notes store
        if (!db.objectStoreNames.contains(STORE_USER_NOTES)) {
          const userStore = db.createObjectStore(STORE_USER_NOTES, { keyPath: 'id' });
          userStore.createIndex('slug', 'meta.slug', { unique: true });
          userStore.createIndex('updatedAt', 'meta.updatedAt', { unique: false });
        }

        // Tombstones store (for deleted built-in notes)
        if (!db.objectStoreNames.contains(STORE_TOMBSTONES)) {
          const tombstoneStore = db.createObjectStore(STORE_TOMBSTONES, { keyPath: 'id' });
          tombstoneStore.createIndex('slug', 'slug', { unique: true });
        }

        // User category roadmaps cache store (v2)
        if (!db.objectStoreNames.contains(STORE_ROADMAPS)) {
          const roadmapStore = db.createObjectStore(STORE_ROADMAPS, { keyPath: 'cacheKey' });
          roadmapStore.createIndex('userId', 'userId', { unique: false });
        }

        // Durable lifecycle mutation queue (v3)
        if (!db.objectStoreNames.contains(STORE_LIFECYCLE_QUEUE)) {
          db.createObjectStore(STORE_LIFECYCLE_QUEUE, { keyPath: 'userId' });
        }

        // User categories & Neural Goals cache store (v4)
        if (!db.objectStoreNames.contains(STORE_USER_CATEGORIES)) {
          const catStore = db.createObjectStore(STORE_USER_CATEGORIES, { keyPath: 'cacheKey' });
          catStore.createIndex('userId', 'userId', { unique: false });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    return this.dbPromise;
  }

  async getAllUserNotes(): Promise<StoredUserNote[]> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_USER_NOTES, 'readonly');
      const store = tx.objectStore(STORE_USER_NOTES);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async getUserNoteById(id: string): Promise<StoredUserNote | null> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_USER_NOTES, 'readonly');
      const store = tx.objectStore(STORE_USER_NOTES);
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  }

  async getUserNoteBySlug(slug: string): Promise<StoredUserNote | null> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_USER_NOTES, 'readonly');
      const store = tx.objectStore(STORE_USER_NOTES);
      const index = store.index('slug');
      const req = index.get(slug);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  }

  async putUserNote(note: StoredUserNote): Promise<void> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_USER_NOTES, 'readwrite');
      const store = tx.objectStore(STORE_USER_NOTES);
      // Ensure we only store pure serializable data (never React components or functions)
      const serializableData: StoredUserNote = {
        id: note.id,
        meta: { ...note.meta },
        content: note.content,
        plainText: note.plainText,
        codeExamples: note.codeExamples,
        toc: note.toc ? [...note.toc] : [],
        ...(note.contentBlocks ? { contentBlocks: note.contentBlocks } : {}),
        ...(note.practiceProblems && note.practiceProblems.length > 0
          ? { practiceProblems: note.practiceProblems }
          : {}),
      };
      const req = store.put(serializableData);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async deleteUserNote(id: string): Promise<boolean> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_USER_NOTES, 'readwrite');
      const store = tx.objectStore(STORE_USER_NOTES);
      const req = store.delete(id);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async getAllTombstones(): Promise<NoteTombstone[]> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TOMBSTONES, 'readonly');
      const store = tx.objectStore(STORE_TOMBSTONES);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async getTombstoneByIdOrSlug(idOrSlug: string): Promise<NoteTombstone | null> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TOMBSTONES, 'readonly');
      const store = tx.objectStore(STORE_TOMBSTONES);
      const req = store.get(idOrSlug);
      req.onsuccess = () => {
        if (req.result) {
          resolve(req.result);
          return;
        }
        // Try slug index
        const index = store.index('slug');
        const slugReq = index.get(idOrSlug);
        slugReq.onsuccess = () => resolve(slugReq.result ?? null);
        slugReq.onerror = () => reject(slugReq.error);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async putTombstone(tombstone: NoteTombstone): Promise<void> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TOMBSTONES, 'readwrite');
      const store = tx.objectStore(STORE_TOMBSTONES);
      const req = store.put(tombstone);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async deleteTombstone(id: string): Promise<boolean> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TOMBSTONES, 'readwrite');
      const store = tx.objectStore(STORE_TOMBSTONES);
      const req = store.delete(id);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async getCategoryRoadmap(userId: string, categoryId: string): Promise<CategoryRoadmap | null> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ROADMAPS, 'readonly');
      const store = tx.objectStore(STORE_ROADMAPS);
      const req = store.get(getRoadmapCacheKey(userId, categoryId));
      req.onsuccess = () => {
        const rec = req.result as StoredCategoryRoadmapRecord | undefined;
        resolve(rec?.roadmap ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async getAllCategoryRoadmaps(userId: string): Promise<CategoryRoadmap[]> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ROADMAPS, 'readonly');
      const store = tx.objectStore(STORE_ROADMAPS);
      const index = store.index('userId');
      const req = index.getAll(userId);
      req.onsuccess = () => {
        const rows = (req.result || []) as StoredCategoryRoadmapRecord[];
        resolve(rows.map((r) => r.roadmap));
      };
      req.onerror = () => reject(req.error);
    });
  }

  async putCategoryRoadmap(roadmap: CategoryRoadmap): Promise<void> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ROADMAPS, 'readwrite');
      const store = tx.objectStore(STORE_ROADMAPS);
      const serializable: StoredCategoryRoadmapRecord = {
        cacheKey: getRoadmapCacheKey(roadmap.userId, roadmap.categoryId),
        userId: roadmap.userId,
        categoryId: roadmap.categoryId,
        roadmap: {
          id: roadmap.id,
          userId: roadmap.userId,
          categoryId: roadmap.categoryId,
          sections: roadmap.sections.map((s) => ({
            id: s.id,
            title: s.title,
            topics: s.topics.map((t) => ({ ...t })),
          })),
          version: roadmap.version,
          createdAt: roadmap.createdAt,
          updatedAt: roadmap.updatedAt,
        },
        cachedAt: Date.now(),
      };
      const req = store.put(serializable);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async deleteCategoryRoadmap(userId: string, categoryId: string): Promise<boolean> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_ROADMAPS, 'readwrite');
      const store = tx.objectStore(STORE_ROADMAPS);
      const req = store.delete(getRoadmapCacheKey(userId, categoryId));
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async getLifecycleQueue<T>(userId: string): Promise<T[]> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_LIFECYCLE_QUEUE, 'readonly');
      const store = tx.objectStore(STORE_LIFECYCLE_QUEUE);
      const req = store.get(userId);
      req.onsuccess = () => resolve((req.result?.queue as T[] | undefined) ?? []);
      req.onerror = () => reject(req.error);
    });
  }

  async saveLifecycleQueue<T>(userId: string, queue: T[]): Promise<void> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_LIFECYCLE_QUEUE, 'readwrite');
      const store = tx.objectStore(STORE_LIFECYCLE_QUEUE);
      const req = store.put({ userId, queue });
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async getAllUserCategories(userId: string): Promise<UserCategoryRecord[]> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains(STORE_USER_CATEGORIES)) {
        resolve([]);
        return;
      }
      const tx = db.transaction(STORE_USER_CATEGORIES, 'readonly');
      const store = tx.objectStore(STORE_USER_CATEGORIES);
      const index = store.index('userId');
      const req = index.getAll(userId);
      req.onsuccess = () => {
        const records = (req.result || []) as StoredUserCategoryRecord[];
        resolve(records.map((r) => r.category));
      };
      req.onerror = () => reject(req.error);
    });
  }

  async putUserCategory(category: UserCategoryRecord): Promise<void> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains(STORE_USER_CATEGORIES)) {
        resolve();
        return;
      }
      const tx = db.transaction(STORE_USER_CATEGORIES, 'readwrite');
      const store = tx.objectStore(STORE_USER_CATEGORIES);
      const record: StoredUserCategoryRecord = {
        cacheKey: getCategoryCacheKey(category.userId, category.id),
        userId: category.userId,
        categoryId: category.id,
        category,
        cachedAt: Date.now(),
      };
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async replaceUserCategories(userId: string, categories: UserCategoryRecord[]): Promise<void> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains(STORE_USER_CATEGORIES)) {
        resolve();
        return;
      }
      const tx = db.transaction(STORE_USER_CATEGORIES, 'readwrite');
      const store = tx.objectStore(STORE_USER_CATEGORIES);
      const index = store.index('userId');
      const getKeysReq = index.getAllKeys(userId);
      getKeysReq.onsuccess = () => {
        const existingKeys = getKeysReq.result || [];
        for (const key of existingKeys) {
          store.delete(key);
        }
        for (const cat of categories) {
          const record: StoredUserCategoryRecord = {
            cacheKey: getCategoryCacheKey(userId, cat.id),
            userId,
            categoryId: cat.id,
            category: cat,
            cachedAt: Date.now(),
          };
          store.put(record);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async deleteUserCategory(userId: string, categoryId: string): Promise<boolean> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      if (!db.objectStoreNames.contains(STORE_USER_CATEGORIES)) {
        resolve(false);
        return;
      }
      const tx = db.transaction(STORE_USER_CATEGORIES, 'readwrite');
      const store = tx.objectStore(STORE_USER_CATEGORIES);
      const req = store.delete(getCategoryCacheKey(userId, categoryId));
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async clearAll(): Promise<void> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const storeNames = [STORE_USER_NOTES, STORE_TOMBSTONES];
      if (db.objectStoreNames.contains(STORE_ROADMAPS)) {
        storeNames.push(STORE_ROADMAPS);
      }
      if (db.objectStoreNames.contains(STORE_USER_CATEGORIES)) {
        storeNames.push(STORE_USER_CATEGORIES);
      }
      const tx = db.transaction(storeNames, 'readwrite');
      tx.objectStore(STORE_USER_NOTES).clear();
      tx.objectStore(STORE_TOMBSTONES).clear();
      if (db.objectStoreNames.contains(STORE_ROADMAPS)) {
        tx.objectStore(STORE_ROADMAPS).clear();
      }
      if (db.objectStoreNames.contains(STORE_USER_CATEGORIES)) {
        tx.objectStore(STORE_USER_CATEGORIES).clear();
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

/**
 * Returns the appropriate INotesDb instance based on environment.
 */
let dbInstance: INotesDb | null = null;

export function getNotesDb(): INotesDb {
  if (dbInstance) return dbInstance;

  const hasIndexedDb =
    typeof window !== 'undefined' &&
    typeof window.indexedDB !== 'undefined' &&
    window.indexedDB !== null;

  if (hasIndexedDb) {
    dbInstance = new IndexedDbNotesDb();
  } else {
    dbInstance = new MemoryNotesDb();
  }

  return dbInstance;
}

/**
 * Creates a fresh in-memory database instance (ideal for isolated testing).
 */
export function createMemoryNotesDb(): INotesDb {
  return new MemoryNotesDb();
}
