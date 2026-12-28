import type {
  ContentBlock,
  NeuralChallenge,
  NeuralChallengeDifficulty,
  NeuralChallengesBlock,
} from '../types/structuredContent.ts';

export interface ParsedLeetCodeUrl {
  valid: boolean;
  normalizedUrl: string;
  slug: string;
  generatedTitle: string;
  error?: string;
}

export interface NeuralChallengeDraft {
  id: string;
  url: string;
  title: string;
  problemNumber: string;
  difficulty: NeuralChallengeDifficulty | '';
  titleManuallyEdited: boolean;
  neuralIQ?: string;
}

export const NEURAL_IQ_TEMPLATE = `### Solution Decision Points

| Description / Constraint | Thinking / Decision |
|---|---|
|  |  |

### Operation Points

| Step | Operation |
|---|---|
| 1 |  |

### Complexity Analysis

| Complexity | Value |
|---|---|
| Best time complexity |  |
| Average time complexity |  |
| Worst time complexity |  |
| Space complexity |  |

**Core Pattern:** 

### Edge Cases (Optional)

- 

### Alternative Approaches (Optional)

- `;

export interface NeuralChallengeDraftError {
  url?: string;
  title?: string;
  problemNumber?: string;
  difficulty?: string;
}

const VALID_LEETCODE_HOSTS = new Set(['leetcode.com', 'www.leetcode.com']);
const PROBLEM_PATH_REGEX = /^\/problems\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/(.*))?$/i;
const MAX_SLUG_LENGTH = 200;

/**
 * Generates a readable title from a LeetCode problem slug.
 * Example: "longest-substring-without-repeating-characters" -> "Longest Substring Without Repeating Characters"
 */
export function generateTitleFromLeetCodeSlug(slug: string): string {
  return slug
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function hasWhitespaceOrControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 32 || code === 127) {
      return true;
    }
  }
  return false;
}

/**
 * Parses, validates, and normalizes a LeetCode problem URL on the client.
 * Rejects non-LeetCode hostnames, non-problem paths, and unsafe schemes.
 */
export function parseLeetCodeUrl(rawUrl: string): ParsedLeetCodeUrl {
  if (typeof rawUrl !== 'string') {
    return {
      valid: false,
      normalizedUrl: '',
      slug: '',
      generatedTitle: '',
      error: 'LeetCode URL is required.',
    };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      normalizedUrl: '',
      slug: '',
      generatedTitle: '',
      error: 'LeetCode URL is required.',
    };
  }

  // Reject whitespace or control characters anywhere inside the URL
  if (hasWhitespaceOrControlChar(trimmed)) {
    return {
      valid: false,
      normalizedUrl: '',
      slug: '',
      generatedTitle: '',
      error: 'Enter a valid LeetCode problem URL without spaces.',
    };
  }

  // Only allow bare leetcode.com/... without scheme if it does not already carry a scheme
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed);
  const candidate =
    !hasExplicitScheme && /^(?:www\.)?leetcode\.com\//i.test(trimmed)
      ? `https://${trimmed}`
      : trimmed;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      valid: false,
      normalizedUrl: '',
      slug: '',
      generatedTitle: '',
      error: 'Enter a valid URL (e.g. https://leetcode.com/problems/two-sum/).',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      normalizedUrl: '',
      slug: '',
      generatedTitle: '',
      error: 'Only http/https LeetCode URLs are supported.',
    };
  }

  if (parsed.username || parsed.password || parsed.port) {
    return {
      valid: false,
      normalizedUrl: '',
      slug: '',
      generatedTitle: '',
      error: 'Enter a standard LeetCode problem URL.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (!VALID_LEETCODE_HOSTS.has(host)) {
    return {
      valid: false,
      normalizedUrl: '',
      slug: '',
      generatedTitle: '',
      error: 'URL must belong to leetcode.com.',
    };
  }

  const pathMatch = parsed.pathname.match(PROBLEM_PATH_REGEX);
  if (!pathMatch) {
    return {
      valid: false,
      normalizedUrl: '',
      slug: '',
      generatedTitle: '',
      error: 'URL must be a LeetCode problem link (e.g. https://leetcode.com/problems/two-sum/).',
    };
  }

  const slug = pathMatch[1].toLowerCase();
  const extraSegments = pathMatch[2] || '';
  if (!slug || slug.length > MAX_SLUG_LENGTH || extraSegments.includes('..')) {
    return {
      valid: false,
      normalizedUrl: '',
      slug: '',
      generatedTitle: '',
      error: 'Invalid LeetCode problem path.',
    };
  }

  const normalizedUrl = `https://leetcode.com/problems/${slug}/`;
  const generatedTitle = generateTitleFromLeetCodeSlug(slug);

  return {
    valid: true,
    normalizedUrl,
    slug,
    generatedTitle,
  };
}

/**
 * Returns the canonical normalized LeetCode problem URL, or null if invalid.
 */
export function normalizeLeetCodeUrl(rawUrl: string): string | null {
  const parsed = parseLeetCodeUrl(rawUrl);
  return parsed.valid ? parsed.normalizedUrl : null;
}

/**
 * Checks whether a URL is a safe, valid LeetCode problem URL suitable for rendering as an external link.
 */
export function isSafeLeetCodeUrl(rawUrl: string): boolean {
  return parseLeetCodeUrl(rawUrl).valid;
}

export function isValidChallengeDifficulty(value: unknown): value is NeuralChallengeDifficulty {
  return value === 'easy' || value === 'medium' || value === 'hard';
}

export function parsePositiveProblemNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 1 ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const num = Number(trimmed);
    return Number.isSafeInteger(num) && num >= 1 ? num : null;
  }
  return null;
}

/**
 * Losslessly converts a legacy array of Neural IQ points into a valid ordered Markdown list,
 * preserving order, inline Markdown formatting, and multiline indentation.
 */
export function convertLegacyNeuralIQToMarkdown(points: unknown[]): string | undefined {
  const cleaned: string[] = [];
  for (const item of points) {
    if (typeof item !== 'string') continue;
    const normalized = item.replace(/\r\n?/g, '\n').trim();
    if (normalized.length > 0) {
      cleaned.push(normalized);
    }
  }
  if (cleaned.length === 0) return undefined;

  return cleaned
    .map((point, index) => {
      const prefix = `${index + 1}. `;
      const indent = ' '.repeat(prefix.length);
      const lines = point.split('\n');
      return lines
        .map((line, lineIdx) => {
          if (lineIdx === 0) return `${prefix}${line}`;
          return line.trim().length === 0 ? '' : `${indent}${line}`;
        })
        .join('\n');
    })
    .join('\n');
}

/**
 * Sanitizes and normalizes Neural IQ Markdown content.
 * Supports both modern Markdown strings and legacy string[] arrays (lossless conversion),
 * returning undefined for missing, empty, or whitespace-only values.
 */
export function normalizeNeuralIQ(raw: unknown): string | undefined {
  if (typeof raw === 'string') {
    const normalized = raw.replace(/\r\n?/g, '\n').trim();
    return normalized.length > 0 ? normalized : undefined;
  }
  if (Array.isArray(raw)) {
    return convertLegacyNeuralIQToMarkdown(raw);
  }
  return undefined;
}

/**
 * Returns true if the challenge has non-empty Neural IQ content (string or legacy array).
 */
export function hasNeuralIQContent(raw: unknown): boolean {
  return Boolean(normalizeNeuralIQ(raw));
}

/**
 * Extracts normalized Neural IQ Markdown content from an editor challenge draft.
 */
export function createEmptyChallengeDraft(): NeuralChallengeDraft {
  return {
    id: `challenge-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    url: '',
    title: '',
    problemNumber: '',
    difficulty: 'easy',
    titleManuallyEdited: false,
    neuralIQ: '',
  };
}

export function getDraftNeuralIQ(draft: NeuralChallengeDraft): string | undefined {
  return normalizeNeuralIQ(draft.neuralIQ);
}

/**
 * Equality check for Neural IQ content (normalizes legacy arrays and whitespace consistently).
 */
export function areNeuralIQEqual(a?: unknown, b?: unknown): boolean {
  return (normalizeNeuralIQ(a) ?? '') === (normalizeNeuralIQ(b) ?? '');
}

/**
 * Validates all challenge drafts in the note editor.
 * Enforces valid URL, duplicate URL detection after normalization, non-empty title,
 * positive integer problem number, and explicit difficulty selection.
 */
export function validateNeuralChallengeDrafts(drafts: NeuralChallengeDraft[]): {
  isValid: boolean;
  errorsById: Record<string, NeuralChallengeDraftError>;
  firstErrorMessage: string | null;
  challenges: NeuralChallenge[];
} {
  const errorsById: Record<string, NeuralChallengeDraftError> = {};
  const urlCounts = new Map<string, number>();
  const parsedById = new Map<string, ParsedLeetCodeUrl>();

  for (const draft of drafts) {
    const parsed = parseLeetCodeUrl(draft.url);
    parsedById.set(draft.id, parsed);
    if (parsed.valid) {
      urlCounts.set(parsed.normalizedUrl, (urlCounts.get(parsed.normalizedUrl) ?? 0) + 1);
    }
  }

  let isValid = true;
  let firstErrorMessage: string | null = null;
  const challenges: NeuralChallenge[] = [];

  const recordError = (
    draftId: string,
    field: keyof NeuralChallengeDraftError,
    message: string
  ) => {
    isValid = false;
    if (!errorsById[draftId]) {
      errorsById[draftId] = {};
    }
    errorsById[draftId][field] = message;
    if (!firstErrorMessage) {
      firstErrorMessage = message;
    }
  };

  drafts.forEach((draft, index) => {
    const label = `Challenge #${index + 1}`;
    const parsed = parsedById.get(draft.id)!;

    if (!parsed.valid) {
      recordError(draft.id, 'url', parsed.error || `${label}: Invalid LeetCode URL.`);
    } else if ((urlCounts.get(parsed.normalizedUrl) ?? 0) > 1) {
      recordError(draft.id, 'url', 'Duplicate LeetCode problem URL in this note.');
    }

    const cleanTitle = draft.title.trim();
    if (!cleanTitle) {
      recordError(draft.id, 'title', `${label}: Problem title is required.`);
    }

    const parsedNumber = parsePositiveProblemNumber(draft.problemNumber);
    if (parsedNumber === null) {
      recordError(draft.id, 'problemNumber', 'Enter a positive integer.');
    }

    if (!isValidChallengeDifficulty(draft.difficulty)) {
      recordError(draft.id, 'difficulty', 'Select a difficulty.');
    }

    if (
      parsed.valid &&
      (urlCounts.get(parsed.normalizedUrl) ?? 0) === 1 &&
      cleanTitle &&
      parsedNumber !== null &&
      isValidChallengeDifficulty(draft.difficulty)
    ) {
      const neuralIQ = getDraftNeuralIQ(draft);
      challenges.push({
        problemNumber: parsedNumber,
        title: cleanTitle,
        difficulty: draft.difficulty,
        url: parsed.normalizedUrl,
        ...(neuralIQ ? { neuralIQ } : {}),
      });
    }
  });

  if (!isValid && !firstErrorMessage) {
    firstErrorMessage = 'Please fix the highlighted Neural Challenge fields before saving.';
  }

  return {
    isValid,
    errorsById,
    firstErrorMessage,
    challenges,
  };
}

/**
 * Sanitizes and normalizes persisted Neural Challenges, preserving order and deduplicating URLs.
 * Safely drops malformed entries and treats missing/invalid input as an empty array.
 */
export function normalizePracticeProblems(raw: unknown): NeuralChallenge[] {
  if (!Array.isArray(raw)) return [];

  const seenUrls = new Set<string>();
  const result: NeuralChallenge[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;

    const parsedUrl = parseLeetCodeUrl(typeof candidate.url === 'string' ? candidate.url : '');
    if (!parsedUrl.valid) continue;
    if (seenUrls.has(parsedUrl.normalizedUrl)) continue;

    const problemNumber = parsePositiveProblemNumber(candidate.problemNumber);
    if (problemNumber === null) continue;

    if (!isValidChallengeDifficulty(candidate.difficulty)) continue;

    const rawTitle = typeof candidate.title === 'string' ? candidate.title.trim() : '';
    const title = rawTitle || parsedUrl.generatedTitle;
    if (!title) continue;

    const neuralIQ = normalizeNeuralIQ(candidate.neuralIQ);

    seenUrls.add(parsedUrl.normalizedUrl);
    result.push({
      problemNumber,
      title,
      difficulty: candidate.difficulty,
      url: parsedUrl.normalizedUrl,
      ...(neuralIQ ? { neuralIQ } : {}),
    });
  }

  return result;
}

/**
 * Single source of truth for the Neural Challenges rendered on a note page.
 */
export function getVisibleNeuralChallenges(challenges?: NeuralChallenge[]): NeuralChallenge[] {
  return normalizePracticeProblems(challenges).filter((item) => isSafeLeetCodeUrl(item.url));
}

/**
 * Extracts Neural Challenges from a note's `content_blocks` JSONB array.
 * Supports `{ type: 'neuralChallenges', practiceProblems: [...] }` blocks cleanly.
 */
export function extractPracticeProblemsFromBlocks(blocks: unknown): NeuralChallenge[] {
  if (!Array.isArray(blocks)) return [];

  const collected: NeuralChallenge[] = [];
  const seenUrls = new Set<string>();

  for (const block of blocks) {
    if (
      block &&
      typeof block === 'object' &&
      (block as { type?: unknown }).type === 'neuralChallenges'
    ) {
      const problems = normalizePracticeProblems(
        (block as { practiceProblems?: unknown }).practiceProblems
      );
      for (const problem of problems) {
        if (!seenUrls.has(problem.url)) {
          seenUrls.add(problem.url);
          collected.push(problem);
        }
      }
    }
  }

  return collected;
}

/**
 * Removes any `neuralChallenges` storage blocks from a ContentBlock array so body rendering
 * and Markdown round-tripping remain unaffected.
 */
export function stripNeuralChallengesBlocks(blocks: ContentBlock[]): ContentBlock[] {
  if (!Array.isArray(blocks)) return [];
  return blocks.filter((block) => block.type !== 'neuralChallenges');
}

/**
 * Combines body ContentBlocks with optional Neural Challenges into a single JSONB-compatible array.
 */
export function mergePracticeProblemsIntoBlocks(
  bodyBlocks: ContentBlock[],
  practiceProblems?: NeuralChallenge[]
): ContentBlock[] {
  const cleanBody = stripNeuralChallengesBlocks(bodyBlocks);
  const normalized = normalizePracticeProblems(practiceProblems);
  if (normalized.length === 0) {
    return cleanBody;
  }

  const challengesBlock: NeuralChallengesBlock = {
    type: 'neuralChallenges',
    practiceProblems: normalized,
  };

  return [...cleanBody, challengesBlock];
}

/**
 * Order-sensitive equality check for dirty state detection and persistence comparisons.
 */
export function arePracticeProblemsEqual(
  a?: NeuralChallenge[] | null,
  b?: NeuralChallenge[] | null
): boolean {
  const listA = normalizePracticeProblems(a ?? []);
  const listB = normalizePracticeProblems(b ?? []);
  if (listA.length !== listB.length) return false;

  for (let i = 0; i < listA.length; i++) {
    if (
      listA[i].problemNumber !== listB[i].problemNumber ||
      listA[i].title !== listB[i].title ||
      listA[i].difficulty !== listB[i].difficulty ||
      listA[i].url !== listB[i].url ||
      !areNeuralIQEqual(listA[i].neuralIQ, listB[i].neuralIQ)
    ) {
      return false;
    }
  }
  return true;
}
