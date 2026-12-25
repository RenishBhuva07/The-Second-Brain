import { generateRandomUUID } from './uuid.ts';
import { parsePropsString } from './propParser.ts';
import { resolveNoteMarkdownContent } from './noteUtils.ts';
import type { Note } from '../types/content.ts';
import type {
  InterviewDifficulty,
  NeuralInterviewBlock,
  NeuralInterviewCodeExample,
  NeuralInterviewFollowUp,
  NeuralInterviewQuestion,
} from '../types/structuredContent.ts';

export const INTERVIEW_DIFFICULTIES: readonly InterviewDifficulty[] = [
  'basic',
  'intermediate',
  'advanced',
] as const;

export interface InterviewCodeLanguageOption {
  value: string;
  label: string;
}

export const INTERVIEW_CODE_LANGUAGE_OPTIONS: readonly InterviewCodeLanguageOption[] = [
  { value: 'typescript', label: 'TypeScript' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'python', label: 'Python' },
  { value: 'java', label: 'Java' },
  { value: 'cpp', label: 'C++' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
  { value: 'sql', label: 'SQL' },
  { value: 'bash', label: 'Bash' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'json', label: 'JSON' },
  { value: 'text', label: 'Plain Text' },
] as const;

export const INTERVIEW_CODE_LANGUAGES: readonly string[] =
  INTERVIEW_CODE_LANGUAGE_OPTIONS.map((opt) => opt.value);

export function isValidInterviewDifficulty(value: unknown): value is InterviewDifficulty {
  return value === 'basic' || value === 'intermediate' || value === 'advanced';
}

export function generateInterviewEntityId(): string {
  return generateRandomUUID();
}

function normalizeOptionalString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.replace(/\r\n?/g, '\n').trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function resolveUniqueId(rawId: unknown, usedIds: Set<string>): string {
  const candidateBase =
    typeof rawId === 'string' && rawId.trim().length > 0 ? rawId.trim() : generateInterviewEntityId();
  let candidate = candidateBase;
  let suffix = 2;
  while (usedIds.has(candidate)) {
    candidate = `${candidateBase}-${suffix}`;
    suffix++;
  }
  usedIds.add(candidate);
  return candidate;
}

export function normalizeInterviewCodeExample(raw: unknown): NeuralInterviewCodeExample | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const candidate = raw as Record<string, unknown>;
  const rawCode = typeof candidate.code === 'string' ? candidate.code.replace(/\r\n?/g, '\n') : '';
  if (!rawCode.trim()) return undefined;
  const language =
    typeof candidate.language === 'string' && candidate.language.trim().length > 0
      ? candidate.language.trim().toLowerCase()
      : 'typescript';
  return {
    language,
    code: rawCode.replace(/\s+$/g, ''),
  };
}

export function normalizeInterviewFollowUps(raw: unknown): NeuralInterviewFollowUp[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const usedIds = new Set<string>();
  const result: NeuralInterviewFollowUp[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;
    const question = normalizeOptionalString(candidate.question);
    const answer = normalizeOptionalString(candidate.answer);
    if (!question || !answer) continue;

    result.push({
      id: resolveUniqueId(candidate.id, usedIds),
      question,
      answer,
    });
  }

  return result.length > 0 ? result : undefined;
}

/**
 * Normalizes and validates an array of interview questions.
 * Rejects entries with missing/empty question or answer.
 * Preserves existing IDs and prevents duplicate IDs.
 */
export function normalizeInterviewQuestions(raw: unknown): NeuralInterviewQuestion[] {
  if (!Array.isArray(raw)) return [];

  const usedIds = new Set<string>();
  const result: NeuralInterviewQuestion[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;

    const question = normalizeOptionalString(candidate.question);
    const answer = normalizeOptionalString(candidate.answer);
    if (!question || !answer) continue;

    const id = resolveUniqueId(candidate.id, usedIds);
    const difficulty: InterviewDifficulty = isValidInterviewDifficulty(candidate.difficulty)
      ? candidate.difficulty
      : 'basic';
    const explanation = normalizeOptionalString(candidate.explanation);
    const codeExample = normalizeInterviewCodeExample(candidate.codeExample);
    const followUps = normalizeInterviewFollowUps(candidate.followUps);

    result.push({
      id,
      question,
      answer,
      difficulty,
      ...(explanation ? { explanation } : {}),
      ...(codeExample ? { codeExample } : {}),
      ...(followUps ? { followUps } : {}),
    });
  }

  return result;
}

export function normalizeNeuralInterviewBlock(raw: unknown): NeuralInterviewBlock | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  if (candidate.type !== 'neuralInterview') return null;

  const questions = normalizeInterviewQuestions(candidate.questions);
  if (questions.length === 0) return null;

  const id = typeof candidate.id === 'string' && candidate.id.trim().length > 0
    ? candidate.id.trim()
    : undefined;

  return {
    type: 'neuralInterview',
    ...(id ? { id } : {}),
    questions,
  };
}

export function extractNeuralInterviewBlocks(blocks: unknown): NeuralInterviewBlock[] {
  if (!Array.isArray(blocks)) return [];
  const result: NeuralInterviewBlock[] = [];
  for (const block of blocks) {
    const normalized = normalizeNeuralInterviewBlock(block);
    if (normalized) {
      result.push(normalized);
    }
  }
  return result;
}

/**
 * Serializes a NeuralInterviewBlock to a self-closing JSX tag in Markdown
 * for lossless round-tripping through `parseMarkdownToStructuredBlocks` and
 * `structuredBlocksToMarkdown`.
 */
export function formatNeuralInterviewMarkdown(
  questions: NeuralInterviewQuestion[],
  blockId?: string
): string {
  const normalized = normalizeInterviewQuestions(questions);
  const attrs: string[] = [];
  if (blockId && blockId.trim()) {
    attrs.push(`id={${JSON.stringify(blockId.trim())}}`);
  }
  attrs.push(`questions={${JSON.stringify(normalized)}}`);
  return `<NeuralInterview ${attrs.join(' ')} />`;
}

export interface ParsedNeuralInterviewOccurrence {
  id?: string;
  questions: NeuralInterviewQuestion[];
  startIndex: number;
  endIndex: number;
  raw: string;
}

function isTagBoundaryChar(ch: string | undefined): boolean {
  return (
    ch === undefined ||
    ch === ' ' ||
    ch === '\t' ||
    ch === '\n' ||
    ch === '\r' ||
    ch === '>' ||
    ch === '/'
  );
}

/**
 * Scans all `<NeuralInterview ... />` occurrences in a Markdown string,
 * ignoring fenced code blocks.
 */
export function extractNeuralInterviewFromMarkdown(
  markdown: string
): ParsedNeuralInterviewOccurrence[] {
  if (!markdown) return [];
  const occurrences: ParsedNeuralInterviewOccurrence[] = [];
  const tagName = 'NeuralInterview';
  const prefix = `<${tagName}`;
  let i = 0;
  let inFence = false;

  while (i < markdown.length) {
    // Track fenced code blocks at line starts
    if (i === 0 || markdown[i - 1] === '\n') {
      const lineEnd = markdown.indexOf('\n', i);
      const line = (lineEnd === -1 ? markdown.slice(i) : markdown.slice(i, lineEnd)).trim();
      if (line.startsWith('```') || line.startsWith('~~~')) {
        inFence = !inFence;
        i = lineEnd === -1 ? markdown.length : lineEnd + 1;
        continue;
      }
    }

    if (!inFence && markdown.startsWith(prefix, i) && isTagBoundaryChar(markdown[i + prefix.length])) {
      let cursor = i + prefix.length;
      let inQuote: string | null = null;
      let braceDepth = 0;
      let tagEnd = -1;
      let isSelfClosing = false;

      while (cursor < markdown.length) {
        const ch = markdown[cursor];
        if (inQuote) {
          if (ch === '\\') {
            cursor += 2;
            continue;
          }
          if (ch === inQuote) {
            inQuote = null;
          }
        } else {
          if (ch === '"' || ch === "'" || ch === '`') {
            inQuote = ch;
          } else if (ch === '{') {
            braceDepth++;
          } else if (ch === '}') {
            if (braceDepth > 0) braceDepth--;
          } else if (braceDepth === 0) {
            if (ch === '/' && markdown[cursor + 1] === '>') {
              isSelfClosing = true;
              tagEnd = cursor + 2;
              break;
            }
            if (ch === '>') {
              tagEnd = cursor + 1;
              break;
            }
          }
        }
        cursor++;
      }

      if (tagEnd !== -1) {
        const attrString = markdown.slice(i + prefix.length, isSelfClosing ? tagEnd - 2 : tagEnd - 1);
        let finalEnd = tagEnd;
        if (!isSelfClosing) {
          const closeIdx = markdown.indexOf(`</${tagName}>`, tagEnd);
          if (closeIdx !== -1) {
            finalEnd = closeIdx + `</${tagName}>`.length;
          }
        }

        const props = parsePropsString(attrString);
        const questions = normalizeInterviewQuestions(props.questions);
        const id = typeof props.id === 'string' && props.id.trim() ? props.id.trim() : undefined;

        occurrences.push({
          ...(id ? { id } : {}),
          questions,
          startIndex: i,
          endIndex: finalEnd,
          raw: markdown.slice(i, finalEnd),
        });
        i = finalEnd;
        continue;
      }
    }

    i++;
  }

  return occurrences;
}

export function replaceNeuralInterviewInMarkdown(
  markdown: string,
  occurrenceIndex: number,
  questions: NeuralInterviewQuestion[],
  blockId?: string
): string {
  const occurrences = extractNeuralInterviewFromMarkdown(markdown);
  const target = occurrences[occurrenceIndex];
  if (!target) return markdown;
  const replacement = formatNeuralInterviewMarkdown(questions, blockId ?? target.id);
  return (
    markdown.slice(0, target.startIndex) +
    replacement +
    markdown.slice(target.endIndex)
  );
}

export function removeNeuralInterviewInMarkdown(
  markdown: string,
  occurrenceIndex: number
): string {
  const occurrences = extractNeuralInterviewFromMarkdown(markdown);
  const target = occurrences[occurrenceIndex];
  if (!target) return markdown;
  const before = markdown.slice(0, target.startIndex).replace(/\n+$/, '');
  const after = markdown.slice(target.endIndex).replace(/^\n+/, '');
  if (!before) return after;
  if (!after) return before;
  return `${before}\n\n${after}`;
}

export interface NeuralInterviewQuestionError {
  question?: string;
  answer?: string;
  followUps?: Record<string, { question?: string; answer?: string }>;
}

export function validateNeuralInterviewQuestions(
  questions: NeuralInterviewQuestion[]
): {
  isValid: boolean;
  errorsById: Record<string, NeuralInterviewQuestionError>;
  firstErrorMessage: string | null;
  normalized: NeuralInterviewQuestion[];
} {
  const errorsById: Record<string, NeuralInterviewQuestionError> = {};
  let isValid = true;
  let firstErrorMessage: string | null = null;

  questions.forEach((q, idx) => {
    const label = `Question #${idx + 1}`;
    const qErr: NeuralInterviewQuestionError = {};
    if (!q.question || !q.question.trim()) {
      qErr.question = `${label}: Question text is required.`;
      isValid = false;
      if (!firstErrorMessage) firstErrorMessage = qErr.question;
    }
    if (!q.answer || !q.answer.trim()) {
      qErr.answer = `${label}: Interview-ready answer is required.`;
      isValid = false;
      if (!firstErrorMessage) firstErrorMessage = qErr.answer;
    }

    if (Array.isArray(q.followUps)) {
      const fuErrors: Record<string, { question?: string; answer?: string }> = {};
      q.followUps.forEach((fu, fuIdx) => {
        const fuErr: { question?: string; answer?: string } = {};
        if (!fu.question || !fu.question.trim()) {
          fuErr.question = `Follow-up #${fuIdx + 1}: Question is required.`;
          isValid = false;
          if (!firstErrorMessage) firstErrorMessage = fuErr.question;
        }
        if (!fu.answer || !fu.answer.trim()) {
          fuErr.answer = `Follow-up #${fuIdx + 1}: Answer is required.`;
          isValid = false;
          if (!firstErrorMessage) firstErrorMessage = fuErr.answer;
        }
        if (fuErr.question || fuErr.answer) {
          fuErrors[fu.id] = fuErr;
        }
      });
      if (Object.keys(fuErrors).length > 0) {
        qErr.followUps = fuErrors;
      }
    }

    if (qErr.question || qErr.answer || qErr.followUps) {
      errorsById[q.id] = qErr;
    }
  });

  const normalized = normalizeInterviewQuestions(questions);
  if (isValid && questions.length === 0) {
    isValid = false;
    firstErrorMessage = 'Add at least one interview question.';
  }

  return {
    isValid,
    errorsById,
    firstErrorMessage,
    normalized,
  };
}

/**
 * Appends a single validated question to a specific Neural Interview block
 * inside a note's Markdown source, preserving all existing questions, IDs,
 * ordering, and surrounding content.
 */
export function appendQuestionToNoteMarkdown(
  note: Pick<Note, 'content' | 'contentBlocks' | 'plainText'>,
  target: { blockId?: string; blockIndex?: number },
  newQuestion: NeuralInterviewQuestion
): {
  updatedMarkdown: string;
  updatedQuestions: NeuralInterviewQuestion[];
  targetIndex: number;
} {
  const markdown = resolveNoteMarkdownContent(note);
  const occurrences = extractNeuralInterviewFromMarkdown(markdown);

  if (occurrences.length === 0) {
    throw new Error('Target Neural Interview block could not be found in this note.');
  }

  let targetIndex = -1;
  if (target.blockId && target.blockId.trim()) {
    targetIndex = occurrences.findIndex((occ) => occ.id === target.blockId!.trim());
  }
  if (targetIndex === -1) {
    const idx = typeof target.blockIndex === 'number' ? target.blockIndex : 0;
    if (idx >= 0 && idx < occurrences.length) {
      targetIndex = idx;
    }
  }

  if (targetIndex === -1) {
    throw new Error('Target Neural Interview block could not be found in this note.');
  }

  const targetOccurrence = occurrences[targetIndex];
  const updatedQuestions = normalizeInterviewQuestions([
    ...targetOccurrence.questions,
    newQuestion,
  ]);
  const updatedMarkdown = replaceNeuralInterviewInMarkdown(
    markdown,
    targetIndex,
    updatedQuestions,
    targetOccurrence.id
  );

  return {
    updatedMarkdown,
    updatedQuestions,
    targetIndex,
  };
}

export function canManageNoteInterviewQuestions(
  note: Pick<Note, 'id' | 'meta'> | undefined | null,
  options: { isAuthorized?: boolean; isPreview?: boolean } = {}
): boolean {
  const { isAuthorized = true, isPreview = false } = options;
  if (!note || !note.id || isPreview || !isAuthorized) return false;
  if (note.meta?.isArchived) return false;
  return true;
}

function resolveTargetOccurrenceForQuestion(
  occurrences: ParsedNeuralInterviewOccurrence[],
  target: { blockId?: string; blockIndex?: number; questionId: string }
): { targetIndex: number; questionIndex: number } {
  if (occurrences.length === 0) {
    throw new Error('Target Neural Interview block could not be found in this note.');
  }

  const trimmedBlockId = target.blockId?.trim();
  let targetIndex = -1;

  if (trimmedBlockId) {
    targetIndex = occurrences.findIndex((occ) => occ.id === trimmedBlockId);
    if (targetIndex === -1) {
      throw new Error('Target Neural Interview block could not be found in this note.');
    }
  } else {
    const idx = typeof target.blockIndex === 'number' ? target.blockIndex : 0;
    if (idx >= 0 && idx < occurrences.length && occurrences[idx].questions.some((q) => q.id === target.questionId)) {
      targetIndex = idx;
    } else {
      const matchingIndices = occurrences
        .map((occ, i) => (occ.questions.some((q) => q.id === target.questionId) ? i : -1))
        .filter((i) => i !== -1);
      if (matchingIndices.length === 1) {
        targetIndex = matchingIndices[0];
      } else if (idx >= 0 && idx < occurrences.length) {
        targetIndex = idx;
      } else {
        throw new Error('Target Neural Interview block could not be found in this note.');
      }
    }
  }

  const questionIndex = occurrences[targetIndex].questions.findIndex(
    (q) => q.id === target.questionId
  );
  if (questionIndex === -1) {
    throw new Error('This interview question could not be found. It may have been modified or deleted.');
  }

  return { targetIndex, questionIndex };
}

/**
 * Updates a single validated question inside a specific Neural Interview block
 * in a note's Markdown source, preserving the question ID, block identity,
 * question ordering, and surrounding content.
 */
export function updateQuestionInNoteMarkdown(
  note: Pick<Note, 'content' | 'contentBlocks' | 'plainText'>,
  target: { blockId?: string; blockIndex?: number; questionId: string },
  updatedQuestion: NeuralInterviewQuestion
): {
  updatedMarkdown: string;
  updatedQuestions: NeuralInterviewQuestion[];
  updatedQuestion: NeuralInterviewQuestion;
  targetIndex: number;
} {
  const markdown = resolveNoteMarkdownContent(note);
  const occurrences = extractNeuralInterviewFromMarkdown(markdown);
  const { targetIndex, questionIndex } = resolveTargetOccurrenceForQuestion(occurrences, target);

  const targetOccurrence = occurrences[targetIndex];
  const preservedId = targetOccurrence.questions[questionIndex].id;
  const nextQuestionsRaw = targetOccurrence.questions.map((q, idx) =>
    idx === questionIndex ? { ...updatedQuestion, id: preservedId } : q
  );
  const updatedQuestions = normalizeInterviewQuestions(nextQuestionsRaw);
  const persistedQuestion = updatedQuestions.find((q) => q.id === preservedId);
  if (!persistedQuestion) {
    throw new Error('Updated question failed validation.');
  }

  const updatedMarkdown = replaceNeuralInterviewInMarkdown(
    markdown,
    targetIndex,
    updatedQuestions,
    targetOccurrence.id
  );

  return {
    updatedMarkdown,
    updatedQuestions,
    updatedQuestion: persistedQuestion,
    targetIndex,
  };
}

/**
 * Removes a single question from a specific Neural Interview block in a note's
 * Markdown source. When the final question in a block is removed, removes the
 * empty `<NeuralInterview />` block in accordance with block validation rules,
 * preserving all surrounding content and other blocks.
 */
export function removeQuestionFromNoteMarkdown(
  note: Pick<Note, 'content' | 'contentBlocks' | 'plainText'>,
  target: { blockId?: string; blockIndex?: number; questionId: string }
): {
  updatedMarkdown: string;
  updatedQuestions: NeuralInterviewQuestion[];
  removedBlock: boolean;
  targetIndex: number;
} {
  const markdown = resolveNoteMarkdownContent(note);
  const occurrences = extractNeuralInterviewFromMarkdown(markdown);
  const { targetIndex } = resolveTargetOccurrenceForQuestion(occurrences, target);

  const targetOccurrence = occurrences[targetIndex];
  const remainingQuestions = normalizeInterviewQuestions(
    targetOccurrence.questions.filter((q) => q.id !== target.questionId)
  );

  if (remainingQuestions.length === 0) {
    const updatedMarkdown = removeNeuralInterviewInMarkdown(markdown, targetIndex);
    return {
      updatedMarkdown,
      updatedQuestions: [],
      removedBlock: true,
      targetIndex,
    };
  }

  const updatedMarkdown = replaceNeuralInterviewInMarkdown(
    markdown,
    targetIndex,
    remainingQuestions,
    targetOccurrence.id
  );

  return {
    updatedMarkdown,
    updatedQuestions: remainingQuestions,
    removedBlock: false,
    targetIndex,
  };
}

export type InterviewBadgeDifficulty = InterviewDifficulty | 'unspecified';

export interface DifficultyBadgeStyle {
  label: string;
  pillClass: string;
  dotClass: string;
}

export const DIFFICULTY_BADGE_MAP: Record<InterviewBadgeDifficulty, DifficultyBadgeStyle> = {
  basic: {
    label: 'Basic',
    pillClass:
      'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    dotClass: 'bg-emerald-500',
  },
  intermediate: {
    label: 'Intermediate',
    pillClass:
      'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    dotClass: 'bg-amber-500',
  },
  advanced: {
    label: 'Advanced',
    pillClass:
      'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
    dotClass: 'bg-rose-500',
  },
  unspecified: {
    label: 'Unspecified',
    pillClass:
      'border-slate-500/25 bg-slate-500/10 text-slate-600 dark:text-slate-300',
    dotClass: 'bg-slate-400',
  },
};

export const COMPACT_DIFFICULTY_BADGE_MAP: Record<
  InterviewDifficulty,
  { label: string; pillClass: string }
> = {
  basic: {
    label: 'Basic',
    pillClass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400',
  },
  intermediate: {
    label: 'Intermediate',
    pillClass: 'border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400',
  },
  advanced: {
    label: 'Advanced',
    pillClass: 'border-accent/35 bg-accent/10 text-accent',
  },
};

export type NeuralInterviewModalMode = 'insert' | 'edit' | 'add-question' | 'edit-question';

export function resolveInitialInterviewQuestions(
  mode: NeuralInterviewModalMode,
  initialQuestions?: NeuralInterviewQuestion[]
): NeuralInterviewQuestion[] {
  if ((mode === 'edit' || mode === 'edit-question') && initialQuestions && initialQuestions.length > 0) {
    return initialQuestions.map((q) => ({
      ...q,
      difficulty: isValidInterviewDifficulty(q.difficulty) ? q.difficulty : 'basic',
      ...(q.codeExample ? { codeExample: { ...q.codeExample } } : {}),
      ...(q.followUps ? { followUps: q.followUps.map((fu) => ({ ...fu })) } : {}),
    }));
  }
  return [
    {
      id: generateInterviewEntityId(),
      question: '',
      answer: '',
      difficulty: 'basic',
    },
  ];
}
