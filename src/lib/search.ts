import Fuse from 'fuse.js';
import { escapeRegExp } from './text.ts';
import { libraryTopics } from './contentRegistry.ts';
import type { Note } from '../types/content.ts';

const FUSE_OPTIONS = {
  keys: [
    { name: 'meta.title', weight: 0.4 },
    { name: 'meta.tags', weight: 0.2 },
    { name: 'meta.description', weight: 0.2 },
    { name: 'meta.subcategory', weight: 0.05 },
    { name: 'plainText', weight: 0.15 },
  ],
  threshold: 0.35,
  ignoreLocation: true,
  minMatchCharLength: 2,
};

let fuseInstance = new Fuse<Note>(libraryTopics, FUSE_OPTIONS);

/**
 * Dynamically re-indexes Fuse.js with the latest collection of notes.
 */
export function updateSearchIndex(notes: Note[]): void {
  fuseInstance = new Fuse<Note>(notes, FUSE_OPTIONS);
}

/**
 * Searches indexed notes by query string.
 */
export function searchTopics(query: string, customNotes?: Note[]): Note[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  if (customNotes) {
    const customFuse = new Fuse<Note>(customNotes, FUSE_OPTIONS);
    return customFuse.search(trimmed).map((result) => result.item);
  }
  return fuseInstance.search(trimmed).map((result) => result.item);
}

export interface HighlightPart {
  text: string;
  match: boolean;
}

export function splitHighlight(text: string, query: string): HighlightPart[] {
  const terms = query
    .trim()
    .split(/\s+/)
    .filter((term) => term.length > 1)
    .map(escapeRegExp);
  if (terms.length === 0) return [{ text, match: false }];
  const parts = text.split(new RegExp(`(${terms.join('|')})`, 'gi'));
  return parts.filter(Boolean).map((part, index) => ({ text: part, match: index % 2 === 1 }));
}
