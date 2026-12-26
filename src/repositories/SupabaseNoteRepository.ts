import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase/client.ts';
import type { Database } from '../types/database.ts';
import { asLegacySupabaseClient, type LegacyTables } from '../types/legacyDatabase.ts';
import type { Note, NoteMeta, TocHeading } from '../types/content.ts';
import type { ContentBlock } from '../types/structuredContent.ts';
import {
  extractPracticeProblemsFromBlocks,
  stripNeuralChallengesBlocks,
} from '../lib/neuralChallenges.ts';
import { normalizeSubcategory } from '../lib/classification.ts';
import { categories } from '../data/categories.ts';
import { BuiltinNoteRepository } from './BuiltinNoteRepository.ts';
import type { INoteRepository } from './INoteRepository.ts';
import { logDiagnostic } from '../lib/diagnosticLogger.ts';

const categoryOrder = new Map(categories.map((category, index) => [category.slug, index]));

export interface SupabaseNoteRepositoryOptions {
  cacheTtlMs?: number;
  fallbackRepo?: BuiltinNoteRepository;
}

type CanonicalRow = LegacyTables['canonical_notes']['Row'];

/**
 * Validates whether a database JSONB object is a valid ContentBlock array.
 */
function isValidContentBlocks(blocks: unknown): blocks is ContentBlock[] {
  if (!Array.isArray(blocks)) return false;
  return blocks.every(
    (b) => b && typeof b === 'object' && typeof (b as { type?: unknown }).type === 'string'
  );
}

/**
 * Maps a remote PostgreSQL row from `canonical_notes` to the application `Note` model.
 */
function mapRowToNote(row: CanonicalRow, fallbackNote?: Note | null): Note {
  const rawBlocks = isValidContentBlocks(row.content_blocks) ? row.content_blocks : undefined;
  const practiceProblems = rawBlocks ? extractPracticeProblemsFromBlocks(rawBlocks) : [];
  const contentBlocks = rawBlocks ? stripNeuralChallengesBlocks(rawBlocks) : undefined;

  const toc: TocHeading[] = Array.isArray(row.toc)
    ? (row.toc as { id?: string; text?: string; level?: number }[]).map((h) => ({
        id: String(h.id || ''),
        text: String(h.text || ''),
        level: (h.level === 3 ? 3 : 2) as 2 | 3,
      }))
    : [];

  const meta: NoteMeta = {
    id: row.id,
    source: 'builtin',
    slug: row.slug,
    title: row.title,
    category: row.category,
    subcategory: normalizeSubcategory(row.subcategory),
    description: row.description || '',
    tags: Array.isArray(row.tags) ? row.tags : [],
    readingTime: row.reading_time || 5,
    createdAt: row.created_at ? row.created_at.split('T')[0] : '',
    updatedAt: row.updated_at ? row.updated_at.split('T')[0] : '',
    featured: Boolean(row.featured),
    order: typeof row.order_index === 'number' ? row.order_index : undefined,
    related: Array.isArray(row.related_slugs) ? row.related_slugs : undefined,
    version: row.version || 1,
  };

  return {
    id: row.id,
    meta,
    plainText: row.plain_text || '',
    codeExamples: row.code_examples || 0,
    toc,
    contentBlocks,
    ...(practiceProblems.length > 0 ? { practiceProblems } : {}),
    content: row.plain_text || '',
    // Secondary fallback: retain compiled MDX component if available locally
    Content: fallbackNote?.Content,
  };
}

export class SupabaseNoteRepository implements INoteRepository {
  private client: SupabaseClient<Database>;
  private fallbackRepo: BuiltinNoteRepository;
  private cacheTtlMs: number;

  private cachedNotes: Note[] | null = null;
  private bySlug = new Map<string, Note>();
  private byId = new Map<string, Note>();
  private cacheTimestamp = 0;
  private inFlightPromise: Promise<Note[]> | null = null;
  private lastError: Error | null = null;
  private usingFallback = false;

  constructor(
    client: SupabaseClient<Database> = supabase,
    options: SupabaseNoteRepositoryOptions = {}
  ) {
    this.client = client;
    this.fallbackRepo = options.fallbackRepo || new BuiltinNoteRepository();
    // Default cache TTL: 5 minutes (in-memory)
    this.cacheTtlMs = options.cacheTtlMs ?? 5 * 60 * 1000;
  }

  getFallbackRepo(): BuiltinNoteRepository {
    return this.fallbackRepo;
  }

  isUsingFallback(): boolean {
    return this.usingFallback;
  }

  getLastError(): Error | null {
    return this.lastError;
  }

  /**
   * Explicitly clears the cache, forcing the next fetch to hit the remote database.
   */
  invalidateCache(): void {
    this.cachedNotes = null;
    this.bySlug.clear();
    this.byId.clear();
    this.cacheTimestamp = 0;
    this.inFlightPromise = null;
  }

  private isCacheFresh(): boolean {
    if (!this.cachedNotes || this.cachedNotes.length === 0) return false;
    return Date.now() - this.cacheTimestamp < this.cacheTtlMs;
  }

  private setCache(notes: Note[], isFallback = false): void {
    this.cachedNotes = [...notes];
    this.cacheTimestamp = Date.now();
    this.usingFallback = isFallback;
    this.bySlug.clear();
    this.byId.clear();
    for (const note of notes) {
      this.bySlug.set(note.meta.slug, note);
      this.byId.set(note.id, note);
    }
  }

  async getAllNotes(): Promise<Note[]> {
    if (this.isCacheFresh()) {
      return [...(this.cachedNotes || [])];
    }

    if (this.inFlightPromise) {
      return this.inFlightPromise;
    }

    this.inFlightPromise = (async () => {
      try {
        const { data, error } = await asLegacySupabaseClient(this.client as SupabaseClient<Database>)
          .from('canonical_notes')
          .select('*');

        if (error) {
          throw new Error(`Supabase error [${error.code}]: ${error.message}`);
        }

        if (!data || data.length === 0) {
          throw new Error('Supabase returned an empty canonical notes list');
        }

        const rows = data as unknown as CanonicalRow[];

        // Map and preserve fallback React components if present
        const mappedNotes: Note[] = [];
        for (const row of rows) {
          const fallbackNote = await this.fallbackRepo.getNoteBySlug(row.slug);
          mappedNotes.push(mapRowToNote(row, fallbackNote));
        }

        // Sort consistently: category order, order index, title
        mappedNotes.sort(
          (a, b) =>
            (categoryOrder.get(a.meta.category) ?? 0) - (categoryOrder.get(b.meta.category) ?? 0) ||
            (a.meta.order ?? 0) - (b.meta.order ?? 0) ||
            a.meta.title.localeCompare(b.meta.title)
        );

        this.setCache(mappedNotes, false);
        this.lastError = null;
        return [...mappedNotes];
      } catch (err) {
        this.lastError = err instanceof Error ? err : new Error(String(err));
        logDiagnostic('warn', 'CANONICAL_NOTES_FALLBACK', 'Failed to fetch canonical notes from Supabase; falling back to built-in notes.', {
          err: this.lastError,
          meta: { resourceType: 'notes', operation: 'fetch', fallbackUsed: true },
        });

        // Fallback to local built-in notes without overwriting valid data
        const fallbackNotes = await this.fallbackRepo.getAllNotes();
        this.setCache(fallbackNotes, true);
        return [...fallbackNotes];
      } finally {
        this.inFlightPromise = null;
      }
    })();

    return this.inFlightPromise;
  }

  async getNoteBySlug(slug: string): Promise<Note | null> {
    if (this.isCacheFresh() && this.bySlug.has(slug)) {
      return this.bySlug.get(slug) ?? null;
    }

    const all = await this.getAllNotes();
    return all.find((n) => n.meta.slug === slug) ?? null;
  }

  async getNoteById(id: string): Promise<Note | null> {
    if (this.isCacheFresh() && this.byId.has(id)) {
      return this.byId.get(id) ?? null;
    }

    const all = await this.getAllNotes();
    return all.find((n) => n.id === id) ?? null;
  }

  async createNote(): Promise<Note> {
    throw new Error('SupabaseNoteRepository is read-only for canonical notes. Use CompositeNoteRepository.');
  }

  async updateNote(): Promise<Note> {
    throw new Error('SupabaseNoteRepository is read-only for canonical notes. Use CompositeNoteRepository.');
  }

  async deleteNote(): Promise<boolean> {
    throw new Error('SupabaseNoteRepository is read-only for canonical notes. Use CompositeNoteRepository.');
  }

  async resetNote(): Promise<boolean> {
    throw new Error('SupabaseNoteRepository is read-only for canonical notes. Use CompositeNoteRepository.');
  }
}
