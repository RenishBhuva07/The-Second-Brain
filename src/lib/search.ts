import Fuse from 'fuse.js';
import { escapeRegExp } from '@/lib/text';
import { libraryTopics } from '@/lib/contentRegistry';
import type { Topic } from '@/types/content';

const fuse = new Fuse(libraryTopics, {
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
});

export function searchTopics(query: string): Topic[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  return fuse.search(trimmed).map((result) => result.item);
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
