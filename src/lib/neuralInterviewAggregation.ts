import { categories as defaultCategories } from '../data/categories.ts';
import type { Category, Note } from '../types/content.ts';
import type {
  InterviewDifficulty,
  NeuralInterviewBlock,
  NeuralInterviewQuestion,
} from '../types/structuredContent.ts';
import {
  extractNeuralInterviewBlocks,
  extractNeuralInterviewFromMarkdown,
} from './neuralInterview.ts';

export interface AggregatedInterviewQuestion {
  compositeId: string;
  questionId: string;
  questionIndexInBlock: number;
  blockIndex: number;
  blockId?: string;
  blockAnchorId: string;
  noteId: string;
  noteSlug: string;
  noteTitle: string;
  category: string;
  categoryTitle: string;
  subcategory?: string;
  question: NeuralInterviewQuestion;
}

export interface InterviewNoteGroup {
  noteId: string;
  noteSlug: string;
  noteTitle: string;
  category: string;
  categoryTitle: string;
  subcategory?: string;
  firstAnchorId: string;
  questions: AggregatedInterviewQuestion[];
}

export type InterviewDifficultyFilter = 'all' | InterviewDifficulty;

export interface InterviewFilterCriteria {
  query?: string;
  category?: string;
  noteId?: string;
  difficulty?: InterviewDifficultyFilter;
}

export interface InterviewSummaryMetrics {
  totalQuestions: number;
  uniqueTopics: number;
  representedCategories: number;
}

function resolveNoteInterviewBlocks(note: Note): NeuralInterviewBlock[] {
  if (Array.isArray(note.contentBlocks) && note.contentBlocks.length > 0) {
    return extractNeuralInterviewBlocks(note.contentBlocks);
  }
  if (typeof note.content === 'string' && note.content.includes('<NeuralInterview')) {
    return extractNeuralInterviewFromMarkdown(note.content)
      .filter((occ) => occ.questions.length > 0)
      .map((occ) => ({
        type: 'neuralInterview' as const,
        ...(occ.id ? { id: occ.id } : {}),
        questions: occ.questions,
      }));
  }
  return [];
}

/**
 * Pure aggregation layer deriving interview questions directly from the active
 * hydrated notes collection without duplicating or persisting separate copies.
 */
export function aggregateInterviewQuestions(
  notes: Note[],
  categoryList: Category[] = defaultCategories
): AggregatedInterviewQuestion[] {
  if (!Array.isArray(notes) || notes.length === 0) return [];

  const categoryTitleBySlug = new Map(
    categoryList.map((cat) => [cat.slug, cat.title])
  );
  const seenNoteIds = new Set<string>();
  const aggregated: AggregatedInterviewQuestion[] = [];

  for (const note of notes) {
    if (!note || !note.id || !note.meta) continue;
    if (note.meta.isArchived) continue;
    if (seenNoteIds.has(note.id)) continue;
    seenNoteIds.add(note.id);

    const blocks = resolveNoteInterviewBlocks(note);
    if (blocks.length === 0) continue;

    const categoryTitle = categoryTitleBySlug.get(note.meta.category) ?? note.meta.category;
    const seenCompositeIds = new Set<string>();

    blocks.forEach((block, blockIndex) => {
      const blockAnchorId =
        block.id && block.id.trim()
          ? block.id.trim()
          : blockIndex === 0
            ? 'neural-interview'
            : `neural-interview-${blockIndex + 1}`;
      const blockKey = block.id && block.id.trim() ? block.id.trim() : `b${blockIndex}`;

      block.questions.forEach((q, qIdx) => {
        let compositeId = `${note.id}::${blockKey}::${q.id}`;
        let suffix = 2;
        while (seenCompositeIds.has(compositeId)) {
          compositeId = `${note.id}::${blockKey}::${q.id}-${suffix}`;
          suffix++;
        }
        seenCompositeIds.add(compositeId);

        aggregated.push({
          compositeId,
          questionId: q.id,
          questionIndexInBlock: qIdx + 1,
          blockIndex,
          ...(block.id && block.id.trim() ? { blockId: block.id.trim() } : {}),
          blockAnchorId,
          noteId: note.id,
          noteSlug: note.meta.slug,
          noteTitle: note.meta.title,
          category: note.meta.category,
          categoryTitle,
          ...(note.meta.subcategory ? { subcategory: note.meta.subcategory } : {}),
          question: q,
        });
      });
    });
  }

  return aggregated;
}

export function filterInterviewQuestions(
  items: AggregatedInterviewQuestion[],
  criteria: InterviewFilterCriteria = {}
): AggregatedInterviewQuestion[] {
  const query = criteria.query?.trim().toLowerCase() ?? '';
  const category = criteria.category && criteria.category !== 'all' ? criteria.category : null;
  const noteId = criteria.noteId && criteria.noteId !== 'all' ? criteria.noteId : null;
  const difficulty = criteria.difficulty && criteria.difficulty !== 'all' ? criteria.difficulty : null;

  return items.filter((item) => {
    if (category && item.category !== category) return false;
    if (noteId && item.noteId !== noteId) return false;

    if (difficulty && item.question.difficulty !== difficulty) {
      return false;
    }

    if (query) {
      const q = item.question;
      const haystackParts = [
        q.question,
        q.answer,
        q.explanation ?? '',
        item.noteTitle,
        item.categoryTitle,
        item.subcategory ?? '',
        ...(q.followUps?.flatMap((fu) => [fu.question, fu.answer]) ?? []),
      ];
      const matches = haystackParts.some((part) => part.toLowerCase().includes(query));
      if (!matches) return false;
    }

    return true;
  });
}

export function groupInterviewQuestionsByNote(
  items: AggregatedInterviewQuestion[]
): InterviewNoteGroup[] {
  const groupMap = new Map<string, InterviewNoteGroup>();

  for (const item of items) {
    let group = groupMap.get(item.noteId);
    if (!group) {
      group = {
        noteId: item.noteId,
        noteSlug: item.noteSlug,
        noteTitle: item.noteTitle,
        category: item.category,
        categoryTitle: item.categoryTitle,
        ...(item.subcategory ? { subcategory: item.subcategory } : {}),
        firstAnchorId: item.blockAnchorId,
        questions: [],
      };
      groupMap.set(item.noteId, group);
    }
    group.questions.push(item);
  }

  return Array.from(groupMap.values());
}

export function computeInterviewMetrics(
  items: AggregatedInterviewQuestion[]
): InterviewSummaryMetrics {
  const noteIds = new Set<string>();
  const categories = new Set<string>();

  for (const item of items) {
    noteIds.add(item.noteId);
    categories.add(item.category);
  }

  return {
    totalQuestions: items.length,
    uniqueTopics: noteIds.size,
    representedCategories: categories.size,
  };
}

/**
 * Generates a randomized, non-repeating sequence for Mock Interview Mode
 * without mutating the source array.
 */
export function buildMockInterviewSequence(
  items: AggregatedInterviewQuestion[],
  requestedCount?: number,
  randomFn: () => number = Math.random
): AggregatedInterviewQuestion[] {
  if (items.length === 0) return [];
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(randomFn() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  if (typeof requestedCount === 'number' && Number.isFinite(requestedCount)) {
    const bounded = Math.max(1, Math.min(Math.floor(requestedCount), pool.length));
    return pool.slice(0, bounded);
  }
  return pool;
}
