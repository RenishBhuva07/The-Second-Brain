import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { ContentBlock, NeuralChallenge, NeuralChallengeDifficulty } from './structuredContent.ts';

export type { NeuralChallenge, NeuralChallengeDifficulty };

export type NoteSource = 'builtin' | 'user';

export interface TopicMeta {
  slug: string;
  title: string;
  category: string;
  subcategory?: string;
  description: string;
  tags: string[];
  readingTime: number;
  createdAt: string;
  updatedAt: string;
  featured?: boolean;
  order?: number;
  related?: string[];
  // Optional extensions for backward-compatible metadata
  id?: string;
  source?: NoteSource;
}

export interface NoteMeta extends TopicMeta {
  id: string;              // Deterministic UUID for builtin notes, random UUID for user notes
  source: NoteSource;      // 'builtin' | 'user'
  userId?: string | null;  // For future Supabase compatibility
  isArchived?: boolean;    // Soft-delete / archive flag
  version?: number;        // Revision counter
}

export interface TocHeading {
  id: string;
  text: string;
  level: 2 | 3;
}

export interface Note {
  id: string;
  meta: NoteMeta;
  plainText: string;
  codeExamples: number;
  toc: TocHeading[];
  Content?: ComponentType;
  content?: string;
  contentBlocks?: ContentBlock[];
  practiceProblems?: NeuralChallenge[];
}

export type Topic = Note;

export interface Category {
  slug: string;
  title: string;
  description: string;
  icon: LucideIcon;
  accent: string;
  subcategories: string[];
}

export interface CreateNoteInput {
  title: string;
  slug?: string;
  category: string;
  subcategory?: string | null;
  description: string;
  content: string;
  tags?: string[];
  readingTime?: number;
  featured?: boolean;
  order?: number;
  related?: string[];
  practiceProblems?: NeuralChallenge[];
}

export interface UpdateNoteInput {
  title?: string;
  slug?: string;
  category?: string;
  subcategory?: string | null;
  description?: string;
  content?: string;
  tags?: string[];
  readingTime?: number;
  featured?: boolean;
  order?: number;
  related?: string[];
  isArchived?: boolean;
  practiceProblems?: NeuralChallenge[];
  expectedVersion?: number;
}

export interface StoredUserNote {
  id: string;
  meta: NoteMeta;
  content: string;
  plainText: string;
  codeExamples: number;
  toc: TocHeading[];
  contentBlocks?: ContentBlock[];
  practiceProblems?: NeuralChallenge[];
}

export interface NoteTombstone {
  id: string;
  slug: string;
  deletedAt: number;
}
