import { generateRandomUUID } from './uuid.ts';
import type {
  CategoryRoadmap,
  NextRoadmapTopicResult,
  RoadmapAnchorPosition,
  RoadmapConcurrentMergeResult,
  RoadmapFilter,
  RoadmapImportParseResult,
  RoadmapImportStrategy,
  RoadmapRequiredAnchor,
  RoadmapSection,
  RoadmapSectionStats,
  RoadmapStats,
  RoadmapTopic,
  RoadmapValidationWarning,
} from '../types/roadmap.ts';

// ============================================================================
// TITLE NORMALIZATION & VALIDATION
// ============================================================================

/**
 * Collapses extra internal whitespace and trims outer whitespace while preserving
 * punctuation, Unicode characters, and meaningful inline formatting.
 */
export function normalizeRoadmapTitle(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

/**
 * Normalizes a title into a case-insensitive key for duplicate & merge matching.
 */
export function getRoadmapTitleKey(value: string): string {
  return normalizeRoadmapTitle(value).toLowerCase();
}

/**
 * Formats 1-based section order numbers dynamically (`01`..`99`, `100`, `101`, ...).
 */
export function formatRoadmapSectionNumber(sectionNumber: number): string {
  const safe = Math.max(1, Math.floor(sectionNumber));
  return String(safe).padStart(2, '0');
}

export function makeSectionSortableId(sectionId: string): string {
  return `section:${sectionId}`;
}

export function makeTopicSortableId(topicId: string): string {
  return `topic:${topicId}`;
}

export function makeContainerDroppableId(sectionId: string): string {
  return `container:${sectionId}`;
}

/**
 * Strips leading ordinal section prefixes (e.g. `1. `, `02. `, `3) `, `4: `, `5 - `,
 * `Section 1: `) when parsing Markdown headings so the UI never displays duplicate numbers.
 */
export function stripSectionNumberPrefix(rawHeading: string): string {
  let clean = normalizeRoadmapTitle(rawHeading);
  // Strip optional "Section N:" / "Part N." / "Module N -" / "Phase N:" / "Chapter N." prefix
  clean = clean.replace(
    /^(?:section|part|module|phase|chapter)\s+\d{1,3}\s*(?:[.):\-–—]\s*|\s+)/i,
    ''
  );
  // Strip leading numeric ordinal prefix like "1. ", "01. ", "1) ", "1: ", "1 - "
  // Note: preserves meaningful numeric titles like "2-SAT", "0–1 BFS", "2D Prefix Sum",
  // "3D Geometry", "0/1 Knapsack", and 4-digit years like "2026 Plan".
  clean = clean.replace(/^\d{1,3}(?:[.)]\s+|:\s+|\s+[-–—]\s+)/, '');
  return normalizeRoadmapTitle(clean);
}

export function isValidRoadmapTopic(topic: unknown): topic is RoadmapTopic {
  if (!topic || typeof topic !== 'object' || Array.isArray(topic)) return false;
  const t = topic as Record<string, unknown>;
  if (typeof t.id !== 'string' || !t.id.trim()) return false;
  if (typeof t.title !== 'string' || !t.title.trim()) return false;
  if (typeof t.completed !== 'boolean') return false;
  if (t.noteId !== undefined && t.noteId !== null && typeof t.noteId !== 'string') return false;
  if (t.completedAt !== undefined && t.completedAt !== null && typeof t.completedAt !== 'string') {
    return false;
  }
  return true;
}

export function isValidRoadmapSection(section: unknown): section is RoadmapSection {
  if (!section || typeof section !== 'object' || Array.isArray(section)) return false;
  const s = section as Record<string, unknown>;
  if (typeof s.id !== 'string' || !s.id.trim()) return false;
  if (typeof s.title !== 'string' || !s.title.trim()) return false;
  if (!Array.isArray(s.topics)) return false;
  return s.topics.every(isValidRoadmapTopic);
}

export function isValidRoadmapSections(sections: unknown): sections is RoadmapSection[] {
  if (!Array.isArray(sections)) return false;
  return sections.every(isValidRoadmapSection);
}

/**
 * Sanitizes raw JSONB sections into cleanly typed RoadmapSection objects,
 * assigning fallback UUIDs only if missing and dropping empty/invalid entries.
 */
export function normalizeRoadmapSections(raw: unknown): RoadmapSection[] {
  if (!Array.isArray(raw)) return [];
  const result: RoadmapSection[] = [];

  for (const rawSection of raw) {
    if (!rawSection || typeof rawSection !== 'object' || Array.isArray(rawSection)) continue;
    const sec = rawSection as Record<string, unknown>;
    const title = typeof sec.title === 'string' ? normalizeRoadmapTitle(sec.title) : '';
    if (!title) continue;

    const sectionId =
      typeof sec.id === 'string' && sec.id.trim() ? sec.id.trim() : generateRandomUUID();

    const rawTopics = Array.isArray(sec.topics) ? sec.topics : [];
    const topics: RoadmapTopic[] = [];
    const seenTopicIds = new Set<string>();

    for (const rawTopic of rawTopics) {
      if (!rawTopic || typeof rawTopic !== 'object' || Array.isArray(rawTopic)) continue;
      const top = rawTopic as Record<string, unknown>;
      const topicTitle = typeof top.title === 'string' ? normalizeRoadmapTitle(top.title) : '';
      if (!topicTitle) continue;

      let topicId =
        typeof top.id === 'string' && top.id.trim() ? top.id.trim() : generateRandomUUID();
      if (seenTopicIds.has(topicId)) {
        topicId = generateRandomUUID();
      }
      seenTopicIds.add(topicId);

      const completed = Boolean(top.completed);
      const noteId =
        typeof top.noteId === 'string' && top.noteId.trim() ? top.noteId.trim() : undefined;
      const completedAt =
        completed && typeof top.completedAt === 'string' && top.completedAt.trim()
          ? top.completedAt.trim()
          : undefined;

      topics.push({
        id: topicId,
        title: topicTitle,
        completed,
        ...(noteId ? { noteId } : {}),
        ...(completedAt ? { completedAt } : {}),
      });
    }

    result.push({
      id: sectionId,
      title,
      topics,
    });
  }

  return result;
}

export function cloneRoadmapSections(sections: readonly RoadmapSection[]): RoadmapSection[] {
  return sections.map((section) => ({
    id: section.id,
    title: section.title,
    topics: section.topics.map((topic) => ({ ...topic })),
  }));
}

// ============================================================================
// PROGRESS & NAVIGATION CALCULATIONS
// ============================================================================

export function calculateSectionStats(section: RoadmapSection): RoadmapSectionStats {
  const totalTopics = section.topics.length;
  let completedTopics = 0;
  for (const topic of section.topics) {
    if (topic.completed) completedTopics += 1;
  }
  const remainingTopics = Math.max(0, totalTopics - completedTopics);
  const percent = totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;

  return {
    totalTopics,
    completedTopics,
    remainingTopics,
    percent: Math.min(100, Math.max(0, percent)),
    isComplete: totalTopics > 0 && completedTopics === totalTopics,
  };
}

export function calculateRoadmapStats(sections: readonly RoadmapSection[]): RoadmapStats {
  let totalTopics = 0;
  let completedTopics = 0;
  let completedSections = 0;

  for (const section of sections) {
    const sectionTotal = section.topics.length;
    let sectionCompleted = 0;
    for (const topic of section.topics) {
      if (topic.completed) sectionCompleted += 1;
    }
    totalTopics += sectionTotal;
    completedTopics += sectionCompleted;
    if (sectionTotal > 0 && sectionCompleted === sectionTotal) {
      completedSections += 1;
    }
  }

  const remainingTopics = Math.max(0, totalTopics - completedTopics);
  const percent = totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;

  return {
    totalTopics,
    completedTopics,
    remainingTopics,
    percent: Math.min(100, Math.max(0, percent)),
    sectionCount: sections.length,
    completedSections,
  };
}

/**
 * Returns the first incomplete topic following the roadmap's section and topic order.
 * Returns `null` when the roadmap is empty or all topics are completed.
 */
export function getNextRoadmapTopic(
  sections: readonly RoadmapSection[]
): NextRoadmapTopicResult | null {
  for (let sIdx = 0; sIdx < sections.length; sIdx++) {
    const section = sections[sIdx];
    for (let tIdx = 0; tIdx < section.topics.length; tIdx++) {
      const topic = section.topics[tIdx];
      if (!topic.completed) {
        return {
          section,
          sectionIndex: sIdx,
          topic,
          topicIndex: tIdx,
        };
      }
    }
  }
  return null;
}

export interface FilteredRoadmapSection {
  section: RoadmapSection;
  /** 1-based position in the original roadmap */
  originalSectionNumber: number;
  /** Original full section stats (never affected by active filter) */
  fullStats: RoadmapSectionStats;
  /** Topics matching current search & completion filter, preserving original order */
  visibleTopics: RoadmapTopic[];
  /** Whether the section title itself matched the search query */
  sectionTitleMatched: boolean;
}

/**
 * Filters sections and topics for search and completion filters while preserving
 * original section numbers, learning order, and full-roadmap statistics.
 */
export function filterRoadmapSections(
  sections: readonly RoadmapSection[],
  query: string,
  filter: RoadmapFilter
): FilteredRoadmapSection[] {
  const cleanQuery = query.trim().toLowerCase();
  const queryTerms = cleanQuery ? cleanQuery.split(/\s+/).filter(Boolean) : [];
  const results: FilteredRoadmapSection[] = [];

  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    const fullStats = calculateSectionStats(section);
    const sectionLower = section.title.toLowerCase();
    const sectionTitleMatched =
      queryTerms.length > 0 && queryTerms.every((term) => sectionLower.includes(term));

    const visibleTopics = section.topics.filter((topic) => {
      if (filter === 'pending' && topic.completed) return false;
      if (filter === 'completed' && !topic.completed) return false;

      if (queryTerms.length === 0) return true;
      if (sectionTitleMatched) return true;

      const combined = `${sectionLower} ${topic.title.toLowerCase()}`;
      return queryTerms.every((term) => combined.includes(term));
    });

    if (queryTerms.length === 0 && filter === 'all') {
      results.push({
        section,
        originalSectionNumber: i + 1,
        fullStats,
        visibleTopics,
        sectionTitleMatched: false,
      });
    } else if (visibleTopics.length > 0 || (sectionTitleMatched && filter === 'all')) {
      results.push({
        section,
        originalSectionNumber: i + 1,
        fullStats,
        visibleTopics,
        sectionTitleMatched,
      });
    }
  }

  return results;
}

// ============================================================================
// MARKDOWN PARSING & SERIALIZATION
// ============================================================================

const HEADING_REGEX = /^#{1,6}\s*(.*)$/;
const CHECKLIST_REGEX = /^(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s*(.*)$/;
const MALFORMED_CHECKBOX_REGEX = /^(?:[-*+]|\d+[.)])\s+\[([^\]]*)\]\s*(.*)$/;
const PLAIN_BULLET_REGEX = /^(?:[-*+]|\d+[.)])\s+(.+)$/;
const HORIZONTAL_RULE_REGEX = /^(?:[-*_]\s*){3,}$/;

/**
 * Unwraps an outer ```markdown / ```md / ``` code fence if the user pasted a
 * ChatGPT response enclosed in a single fenced block.
 */
function unwrapOuterMarkdownFence(raw: string): string {
  const lines = raw.split('\n');
  let start = 0;
  let end = lines.length - 1;

  while (start <= end && lines[start].trim() === '') start++;
  while (end >= start && lines[end].trim() === '') end--;

  if (start < end) {
    const first = lines[start].trim();
    const last = lines[end].trim();
    if (/^```(?:markdown|md)?\s*$/i.test(first) && /^```\s*$/.test(last)) {
      return lines.slice(start + 1, end).join('\n');
    }
  }
  return raw;
}

/**
 * Parses standard Markdown checklist roadmaps into ordered `RoadmapSection[]`
 * with validation feedback and same-section duplicate detection.
 */
export function parseRoadmapMarkdown(
  rawInput: string,
  options?: { nowIso?: string }
): RoadmapImportParseResult {
  const normalizedLineEndings = rawInput.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const unwrapped = unwrapOuterMarkdownFence(normalizedLineEndings);
  const lines = unwrapped.split('\n');

  const warnings: RoadmapValidationWarning[] = [];
  const errors: RoadmapValidationWarning[] = [];
  const sections: RoadmapSection[] = [];
  const sectionTopicKeys = new Map<string, Set<string>>();

  let currentSection: RoadmapSection | null = null;
  let hasHeadings = false;
  let preHeadingWarningIndex: number | null = null;
  const completedAtDefault = options?.nowIso ?? new Date().toISOString();
  let insideNestedFence = false;

  const ensureFallbackSection = (lineNum: number): RoadmapSection => {
    if (currentSection) return currentSection;
    preHeadingWarningIndex = warnings.length;
    warnings.push({
      line: lineNum,
      severity: 'warning',
      message: 'Topics found before any section heading were placed under "General".',
    });
    const fallback: RoadmapSection = {
      id: generateRandomUUID(),
      title: 'General',
      topics: [],
    };
    sections.push(fallback);
    sectionTopicKeys.set(fallback.id, new Set());
    currentSection = fallback;
    return fallback;
  };

  for (let i = 0; i < lines.length; i++) {
    const lineNum = i + 1;
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) continue;

    if (trimmed.startsWith('```')) {
      insideNestedFence = !insideNestedFence;
      warnings.push({
        line: lineNum,
        severity: 'warning',
        message: `Line ${lineNum}: Code fence delimiter "${trimmed}" was ignored.`,
        rawLine,
      });
      continue;
    }

    if (insideNestedFence) {
      warnings.push({
        line: lineNum,
        severity: 'warning',
        message: `Line ${lineNum}: Content inside a fenced code block was ignored.`,
        rawLine,
      });
      continue;
    }

    if (HORIZONTAL_RULE_REGEX.test(trimmed)) {
      continue;
    }

    // 1. Markdown Heading -> Roadmap Section
    const headingMatch = trimmed.match(HEADING_REGEX);
    if (headingMatch) {
      const strippedTitle = stripSectionNumberPrefix(headingMatch[1] ?? '');
      if (!strippedTitle) {
        warnings.push({
          line: lineNum,
          severity: 'warning',
          message: `Line ${lineNum}: Empty heading was ignored.`,
          rawLine,
        });
        continue;
      }

      hasHeadings = true;
      const section: RoadmapSection = {
        id: generateRandomUUID(),
        title: strippedTitle,
        topics: [],
      };
      sections.push(section);
      sectionTopicKeys.set(section.id, new Set());
      currentSection = section;
      continue;
    }

    // 2. Standard Checklist Item (`- [ ] Topic`, `- [x] Topic`, `- [X] Topic`)
    const checklistMatch = trimmed.match(CHECKLIST_REGEX);
    if (checklistMatch) {
      const marker = checklistMatch[1];
      const topicTitle = normalizeRoadmapTitle(checklistMatch[2] ?? '');
      if (!topicTitle) {
        warnings.push({
          line: lineNum,
          severity: 'warning',
          message: `Line ${lineNum}: Checklist item has no topic title and was skipped.`,
          rawLine,
        });
        continue;
      }

      const targetSection = ensureFallbackSection(lineNum);
      const keysSet = sectionTopicKeys.get(targetSection.id)!;
      const topicKey = getRoadmapTitleKey(topicTitle);

      if (keysSet.has(topicKey)) {
        warnings.push({
          line: lineNum,
          severity: 'warning',
          message: `Line ${lineNum}: Duplicate topic "${topicTitle}" in section "${targetSection.title}" was skipped.`,
          rawLine,
        });
        continue;
      }

      keysSet.add(topicKey);
      const completed = marker === 'x' || marker === 'X';
      targetSection.topics.push({
        id: generateRandomUUID(),
        title: topicTitle,
        completed,
        ...(completed ? { completedAt: completedAtDefault } : {}),
      });
      continue;
    }

    // 3. Malformed Checkbox (e.g., `- [] Topic` or `- [?] Topic`)
    const malformedMatch = trimmed.match(MALFORMED_CHECKBOX_REGEX);
    if (malformedMatch) {
      warnings.push({
        line: lineNum,
        severity: 'warning',
        message: `Line ${lineNum}: Unsupported checkbox syntax "[${malformedMatch[1]}]" — use "[ ]" or "[x]".`,
        rawLine,
      });
      continue;
    }

    // 4. Plain bullet list item without checkbox (e.g., `- Bubble Sort`)
    const plainBulletMatch = trimmed.match(PLAIN_BULLET_REGEX);
    if (plainBulletMatch) {
      warnings.push({
        line: lineNum,
        severity: 'warning',
        message: `Line ${lineNum}: Plain bullet "${plainBulletMatch[1].trim()}" is missing a checklist marker ("[ ]" or "[x]") and was skipped.`,
        rawLine,
      });
      continue;
    }

    // 5. Any other non-empty unrecognized prose line
    warnings.push({
      line: lineNum,
      severity: 'warning',
      message: `Line ${lineNum}: Unrecognized Markdown line was skipped ("${trimmed.slice(0, 60)}${trimmed.length > 60 ? '…' : ''}").`,
      rawLine,
    });
  }

  for (const section of sections) {
    if (section.topics.length === 0) {
      warnings.push({
        line: 0,
        severity: 'warning',
        message: `Section "${section.title}" contains no topics.`,
      });
    }
  }

  const stats = calculateRoadmapStats(sections);
  const isTopicOnly = !hasHeadings && stats.totalTopics > 0;
  const topicOnlyItems = sections.flatMap((s) => s.topics.map((t) => ({ ...t })));

  // Topic-only task lists are a first-class import format; suppress the "placed under General" warning
  if (isTopicOnly && preHeadingWarningIndex !== null) {
    warnings.splice(preHeadingWarningIndex, 1);
  }

  if (!rawInput.trim()) {
    errors.push({
      line: 1,
      severity: 'error',
      message: 'Paste Markdown roadmap content before importing.',
    });
  } else if (sections.length === 0 || stats.totalTopics === 0) {
    errors.push({
      line: 1,
      severity: 'error',
      message:
        'No valid checklist topics were detected. Use headings like "## 1. Sorting" and checklist items like "- [ ] Bubble Sort".',
    });
  }

  return {
    sections,
    isTopicOnly,
    topicOnlyItems,
    stats: {
      sectionCount: sections.length,
      topicCount: stats.totalTopics,
      completedCount: stats.completedTopics,
      remainingCount: stats.remainingTopics,
    },
    warnings,
    errors,
    isValid: errors.length === 0,
  };
}

/**
 * Serializes a roadmap into clean, portable standard Markdown checklist format.
 * Preserves section order, section titles, topic order, topic titles, and completion states.
 */
export function serializeRoadmapToMarkdown(sections: readonly RoadmapSection[]): string {
  if (sections.length === 0) return '';

  const blocks = sections.map((section, idx) => {
    const header = `## ${idx + 1}. ${section.title}`;
    if (section.topics.length === 0) {
      return header;
    }
    const items = section.topics.map(
      (topic) => `- [${topic.completed ? 'x' : ' '}] ${topic.title}`
    );
    return `${header}\n\n${items.join('\n')}`;
  });

  return blocks.join('\n\n') + '\n';
}

// ============================================================================
// DYNAMIC INSERTION & REORDERING UTILITIES
// ============================================================================

export function insertSectionAtIndex(
  sections: readonly RoadmapSection[],
  index: number,
  rawTitle: string
): { sections: RoadmapSection[]; newSection: RoadmapSection } | { sections: RoadmapSection[]; error: string } {
  const title = normalizeRoadmapTitle(rawTitle);
  if (!title) {
    return { sections: cloneRoadmapSections(sections), error: 'Section title cannot be empty.' };
  }
  const newSection: RoadmapSection = {
    id: generateRandomUUID(),
    title,
    topics: [],
  };
  const next = cloneRoadmapSections(sections);
  const clamped = Math.max(0, Math.min(index, next.length));
  next.splice(clamped, 0, newSection);
  return { sections: next, newSection };
}

export function insertTopicAtIndex(
  sections: readonly RoadmapSection[],
  sectionId: string,
  index: number,
  rawTitle: string
): {
  sections: RoadmapSection[];
  newTopic?: RoadmapTopic;
  duplicateError?: string;
} {
  const title = normalizeRoadmapTitle(rawTitle);
  if (!title) {
    return {
      sections: cloneRoadmapSections(sections),
      duplicateError: 'Topic title cannot be empty.',
    };
  }

  const targetSection = sections.find((s) => s.id === sectionId);
  if (!targetSection) {
    return {
      sections: cloneRoadmapSections(sections),
      duplicateError: 'Destination section was not found.',
    };
  }

  const key = getRoadmapTitleKey(title);
  if (targetSection.topics.some((t) => getRoadmapTitleKey(t.title) === key)) {
    return {
      sections: cloneRoadmapSections(sections),
      duplicateError: `"${title}" already exists in "${targetSection.title}".`,
    };
  }

  const newTopic: RoadmapTopic = {
    id: generateRandomUUID(),
    title,
    completed: false,
  };

  const next = sections.map((sec) => {
    if (sec.id !== sectionId) return { ...sec, topics: sec.topics.map((t) => ({ ...t })) };
    const nextTopics = sec.topics.map((t) => ({ ...t }));
    const clamped = Math.max(0, Math.min(index, nextTopics.length));
    nextTopics.splice(clamped, 0, newTopic);
    return { ...sec, topics: nextTopics };
  });

  return { sections: next, newTopic };
}

export function reorderSectionsById(
  sections: readonly RoadmapSection[],
  activeId: string,
  overId: string
): RoadmapSection[] {
  if (activeId === overId) return cloneRoadmapSections(sections);
  const fromIdx = sections.findIndex((s) => s.id === activeId);
  const toIdx = sections.findIndex((s) => s.id === overId);
  if (fromIdx === -1 || toIdx === -1) return cloneRoadmapSections(sections);
  const next = cloneRoadmapSections(sections);
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function reorderTopicInSectionById(
  sections: readonly RoadmapSection[],
  sectionId: string,
  activeTopicId: string,
  overTopicId: string
): RoadmapSection[] {
  if (activeTopicId === overTopicId) return cloneRoadmapSections(sections);
  return sections.map((sec) => {
    if (sec.id !== sectionId) return { ...sec, topics: sec.topics.map((t) => ({ ...t })) };
    const fromIdx = sec.topics.findIndex((t) => t.id === activeTopicId);
    const toIdx = sec.topics.findIndex((t) => t.id === overTopicId);
    if (fromIdx === -1 || toIdx === -1) return { ...sec, topics: sec.topics.map((t) => ({ ...t })) };
    const nextTopics = sec.topics.map((t) => ({ ...t }));
    const [moved] = nextTopics.splice(fromIdx, 1);
    nextTopics.splice(toIdx, 0, moved);
    return { ...sec, topics: nextTopics };
  });
}

export function moveTopicBetweenSections(
  sections: readonly RoadmapSection[],
  sourceSectionId: string,
  topicId: string,
  targetSectionId: string,
  targetIndex?: number
): { sections: RoadmapSection[]; conflictError?: string } {
  const sourceSec = sections.find((s) => s.id === sourceSectionId);
  const targetSec = sections.find((s) => s.id === targetSectionId);
  const topic = sourceSec?.topics.find((t) => t.id === topicId);

  if (!sourceSec || !targetSec || !topic) {
    return { sections: cloneRoadmapSections(sections) };
  }

  if (sourceSectionId === targetSectionId) {
    const nextTopics = sourceSec.topics.map((t) => ({ ...t }));
    const currentIdx = nextTopics.findIndex((t) => t.id === topicId);
    const [moved] = nextTopics.splice(currentIdx, 1);
    const dest =
      targetIndex === undefined
        ? nextTopics.length
        : Math.max(0, Math.min(targetIndex, nextTopics.length));
    nextTopics.splice(dest, 0, moved);
    return {
      sections: sections.map((s) =>
        s.id === sourceSectionId ? { ...s, topics: nextTopics } : { ...s, topics: s.topics.map((t) => ({ ...t })) }
      ),
    };
  }

  const topicKey = getRoadmapTitleKey(topic.title);
  if (targetSec.topics.some((t) => getRoadmapTitleKey(t.title) === topicKey)) {
    return {
      sections: cloneRoadmapSections(sections),
      conflictError: `Cannot move "${topic.title}" — a topic with that name already exists in "${targetSec.title}".`,
    };
  }

  const movedCopy: RoadmapTopic = { ...topic };
  const next = sections.map((sec) => {
    if (sec.id === sourceSectionId) {
      return {
        ...sec,
        topics: sec.topics.filter((t) => t.id !== topicId).map((t) => ({ ...t })),
      };
    }
    if (sec.id === targetSectionId) {
      const nextTopics = sec.topics.map((t) => ({ ...t }));
      const dest =
        targetIndex === undefined
          ? nextTopics.length
          : Math.max(0, Math.min(targetIndex, nextTopics.length));
      nextTopics.splice(dest, 0, movedCopy);
      return { ...sec, topics: nextTopics };
    }
    return { ...sec, topics: sec.topics.map((t) => ({ ...t })) };
  });

  return { sections: next };
}

export interface InsertSectionsAtAnchorResult {
  sections: RoadmapSection[];
  insertedCount: number;
  insertedTopicCount: number;
  missingAnchor: boolean;
  duplicateSectionWarnings: string[];
}

export function insertSectionsAtAnchor(
  existingSections: readonly RoadmapSection[],
  importedSections: readonly RoadmapSection[],
  anchor: RoadmapAnchorPosition
): InsertSectionsAtAnchorResult {
  const next = cloneRoadmapSections(existingSections);
  let insertIndex = next.length;

  if (anchor.type === 'start') {
    insertIndex = 0;
  } else if (anchor.type === 'end') {
    insertIndex = next.length;
  } else {
    const foundIdx = next.findIndex((s) => s.id === anchor.anchorId);
    if (foundIdx === -1) {
      return {
        sections: next,
        insertedCount: 0,
        insertedTopicCount: 0,
        missingAnchor: true,
        duplicateSectionWarnings: [],
      };
    }
    insertIndex = foundIdx + 1;
  }

  const existingTitleKeys = new Set(next.map((s) => getRoadmapTitleKey(s.title)));
  const duplicateSectionWarnings: string[] = [];
  const toInsert: RoadmapSection[] = [];
  let insertedTopicCount = 0;

  for (const imp of importedSections) {
    if (existingTitleKeys.has(getRoadmapTitleKey(imp.title))) {
      duplicateSectionWarnings.push(
        `A section named "${imp.title}" already exists in this roadmap.`
      );
    }
    const cloned: RoadmapSection = {
      id: imp.id || generateRandomUUID(),
      title: imp.title,
      topics: imp.topics.map((t) => ({ ...t })),
    };
    toInsert.push(cloned);
    insertedTopicCount += cloned.topics.length;
  }

  next.splice(insertIndex, 0, ...toInsert);

  return {
    sections: next,
    insertedCount: toInsert.length,
    insertedTopicCount,
    missingAnchor: false,
    duplicateSectionWarnings,
  };
}

export interface InsertTopicsAtAnchorResult {
  sections: RoadmapSection[];
  insertedTopics: RoadmapTopic[];
  skippedDuplicates: string[];
  missingAnchor: boolean;
}

export function insertTopicsAtAnchor(
  existingSections: readonly RoadmapSection[],
  destinationSectionId: string,
  importedTopics: readonly RoadmapTopic[],
  anchor: RoadmapAnchorPosition
): InsertTopicsAtAnchorResult {
  const targetSection = existingSections.find((s) => s.id === destinationSectionId);
  if (!targetSection) {
    return {
      sections: cloneRoadmapSections(existingSections),
      insertedTopics: [],
      skippedDuplicates: [],
      missingAnchor: true,
    };
  }

  let insertIndex = targetSection.topics.length;
  if (anchor.type === 'start') {
    insertIndex = 0;
  } else if (anchor.type === 'end') {
    insertIndex = targetSection.topics.length;
  } else {
    const foundTopicIdx = targetSection.topics.findIndex((t) => t.id === anchor.anchorId);
    if (foundTopicIdx === -1) {
      return {
        sections: cloneRoadmapSections(existingSections),
        insertedTopics: [],
        skippedDuplicates: [],
        missingAnchor: true,
      };
    }
    insertIndex = foundTopicIdx + 1;
  }

  const existingKeys = new Set(targetSection.topics.map((t) => getRoadmapTitleKey(t.title)));
  const insertedTopics: RoadmapTopic[] = [];
  const skippedDuplicates: string[] = [];

  for (const topic of importedTopics) {
    const key = getRoadmapTitleKey(topic.title);
    if (existingKeys.has(key)) {
      skippedDuplicates.push(topic.title);
      continue;
    }
    existingKeys.add(key);
    insertedTopics.push({
      ...topic,
      id: topic.id || generateRandomUUID(),
    });
  }

  const next = existingSections.map((sec) => {
    if (sec.id !== destinationSectionId) {
      return { ...sec, topics: sec.topics.map((t) => ({ ...t })) };
    }
    const nextTopics = sec.topics.map((t) => ({ ...t }));
    nextTopics.splice(insertIndex, 0, ...insertedTopics);
    return { ...sec, topics: nextTopics };
  });

  return {
    sections: next,
    insertedTopics,
    skippedDuplicates,
    missingAnchor: false,
  };
}

export function doesAnchorExistInSections(
  sections: readonly RoadmapSection[],
  anchor: RoadmapRequiredAnchor
): boolean {
  if (anchor.kind === 'section') {
    return sections.some((s) => s.id === anchor.id);
  }
  if (anchor.sectionId) {
    const sec = sections.find((s) => s.id === anchor.sectionId);
    return Boolean(sec && sec.topics.some((t) => t.id === anchor.id));
  }
  return sections.some((s) => s.topics.some((t) => t.id === anchor.id));
}

// ============================================================================
// MERGE, APPEND, INSERT & REPLACE STRATEGIES
// ============================================================================

export interface MergeRoadmapResult {
  sections: RoadmapSection[];
  addedSections: number;
  addedTopics: number;
  updatedTopics: number;
  skippedDuplicates: number;
}

/**
 * Combines an imported roadmap with an existing roadmap using the chosen strategy:
 * - `merge`: Matches sections by normalized title, preserves existing section/topic IDs,
 *   note links, and completion timestamps, updates completion if marked `[x]`, and appends
 *   new topics/sections without creating same-section duplicates.
 * - `append`: Keeps all existing sections & topics untouched, appends only non-duplicate new
 *   topics to matching sections and appends new sections at the end.
 * - `replace`: Replaces the roadmap with the imported sections.
 */
export function mergeRoadmapSections(
  existingSections: readonly RoadmapSection[],
  importedSections: readonly RoadmapSection[],
  strategy: RoadmapImportStrategy,
  options?: { anchor?: RoadmapAnchorPosition }
): MergeRoadmapResult {
  if (strategy === 'insert' && existingSections.length > 0) {
    const anchor = options?.anchor ?? { type: 'end' };
    const inserted = insertSectionsAtAnchor(existingSections, importedSections, anchor);
    return {
      sections: inserted.sections,
      addedSections: inserted.insertedCount,
      addedTopics: inserted.insertedTopicCount,
      updatedTopics: 0,
      skippedDuplicates: 0,
    };
  }

  if (strategy === 'replace' || existingSections.length === 0) {
    const cloned = cloneRoadmapSections(importedSections);
    const totalTopics = cloned.reduce((acc, s) => acc + s.topics.length, 0);
    return {
      sections: cloned,
      addedSections: cloned.length,
      addedTopics: totalTopics,
      updatedTopics: 0,
      skippedDuplicates: 0,
    };
  }

  const nextSections = cloneRoadmapSections(existingSections);
  const existingSectionByKey = new Map<string, RoadmapSection>();
  for (const section of nextSections) {
    const key = getRoadmapTitleKey(section.title);
    if (!existingSectionByKey.has(key)) {
      existingSectionByKey.set(key, section);
    }
  }

  let addedSections = 0;
  let addedTopics = 0;
  let updatedTopics = 0;
  let skippedDuplicates = 0;

  for (const importedSection of importedSections) {
    const sectionKey = getRoadmapTitleKey(importedSection.title);
    const matchedSection = existingSectionByKey.get(sectionKey);

    if (!matchedSection) {
      const clonedNewSection: RoadmapSection = {
        id: importedSection.id || generateRandomUUID(),
        title: importedSection.title,
        topics: importedSection.topics.map((t) => ({ ...t })),
      };
      nextSections.push(clonedNewSection);
      existingSectionByKey.set(sectionKey, clonedNewSection);
      addedSections += 1;
      addedTopics += clonedNewSection.topics.length;
      continue;
    }

    const topicByKey = new Map<string, RoadmapTopic>();
    for (const topic of matchedSection.topics) {
      const tKey = getRoadmapTitleKey(topic.title);
      if (!topicByKey.has(tKey)) {
        topicByKey.set(tKey, topic);
      }
    }

    for (const importedTopic of importedSection.topics) {
      const topicKey = getRoadmapTitleKey(importedTopic.title);
      const existingTopic = topicByKey.get(topicKey);

      if (!existingTopic) {
        const clonedTopic: RoadmapTopic = { ...importedTopic };
        matchedSection.topics.push(clonedTopic);
        topicByKey.set(topicKey, clonedTopic);
        addedTopics += 1;
        continue;
      }

      if (strategy === 'append') {
        skippedDuplicates += 1;
        continue;
      }

      // `merge` strategy: preserve stable ID, noteId, and existing completion metadata.
      // Only upgrade completion from incomplete -> completed if the imported Markdown marked [x].
      if (importedTopic.completed && !existingTopic.completed) {
        existingTopic.completed = true;
        existingTopic.completedAt = importedTopic.completedAt ?? new Date().toISOString();
        updatedTopics += 1;
      } else {
        skippedDuplicates += 1;
      }
    }
  }

  return {
    sections: nextSections,
    addedSections,
    addedTopics,
    updatedTopics,
    skippedDuplicates,
  };
}

/**
 * Reconciles bulk Markdown editor changes back into structured sections while
 * preserving existing section IDs, topic IDs, note links, and completion timestamps
 * wherever titles match within the section (or across the roadmap if section unchanged).
 */
export function reconcileMarkdownEditsWithExisting(
  existingSections: readonly RoadmapSection[],
  editedMarkdownSections: readonly RoadmapSection[]
): RoadmapSection[] {
  const existingSectionByKey = new Map<string, RoadmapSection>();
  for (const s of existingSections) {
    const key = getRoadmapTitleKey(s.title);
    if (!existingSectionByKey.has(key)) {
      existingSectionByKey.set(key, s);
    }
  }

  return editedMarkdownSections.map((editedSec) => {
    const secKey = getRoadmapTitleKey(editedSec.title);
    const matchedSec = existingSectionByKey.get(secKey);

    const existingTopicByKey = new Map<string, RoadmapTopic>();
    if (matchedSec) {
      for (const t of matchedSec.topics) {
        const tKey = getRoadmapTitleKey(t.title);
        if (!existingTopicByKey.has(tKey)) {
          existingTopicByKey.set(tKey, t);
        }
      }
    }

    const reconciledTopics: RoadmapTopic[] = editedSec.topics.map((editedTopic) => {
      const tKey = getRoadmapTitleKey(editedTopic.title);
      const matchedTopic = existingTopicByKey.get(tKey);
      if (!matchedTopic) {
        return { ...editedTopic };
      }

      return {
        id: matchedTopic.id,
        title: editedTopic.title,
        completed: editedTopic.completed,
        ...(matchedTopic.noteId ? { noteId: matchedTopic.noteId } : {}),
        ...(editedTopic.completed
          ? {
              completedAt:
                matchedTopic.completedAt ?? editedTopic.completedAt ?? new Date().toISOString(),
            }
          : {}),
      };
    });

    return {
      id: matchedSec ? matchedSec.id : editedSec.id,
      title: editedSec.title,
      topics: reconciledTopics,
    };
  });
}

// ============================================================================
// OPTIMISTIC CONCURRENCY MERGE HELPERS
// ============================================================================

function arraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function getSharedSequence(
  ordered: readonly string[],
  allowed: ReadonlySet<string>
): string[] {
  return ordered.filter((id) => allowed.has(id));
}

function resolveOrderedIds(
  baseIds: readonly string[],
  localIds: readonly string[],
  remoteIds: readonly string[]
): {
  orderedIds: string[];
  hadConflict: boolean;
} {
  const shared = new Set(
    baseIds.filter((id) => localIds.includes(id) && remoteIds.includes(id))
  );
  const baseShared = getSharedSequence(baseIds, shared);
  const localShared = getSharedSequence(localIds, shared);
  const remoteShared = getSharedSequence(remoteIds, shared);

  const localReordered = !arraysEqual(baseShared, localShared);
  const remoteReordered = !arraysEqual(baseShared, remoteShared);

  if (localReordered && remoteReordered && !arraysEqual(localShared, remoteShared)) {
    // Conflicting reorder intentions: deterministic resolution keeps latest server sequence
    // for shared items while preserving newly added local/remote items.
    const result = [...remoteIds];
    for (const id of localIds) {
      if (!result.includes(id) && !baseIds.includes(id)) {
        result.push(id);
      }
    }
    return { orderedIds: result, hadConflict: true };
  }

  if (remoteReordered && !localReordered) {
    // Only remote reordered: apply remote order for existing items, keep brand-new local items
    // in relative position (or append if inserted at unknown anchor)
    const result = [...remoteIds];
    for (let i = 0; i < localIds.length; i++) {
      const id = localIds[i];
      if (!result.includes(id) && !baseIds.includes(id)) {
        // Insert after nearest preceding local neighbor if present in result
        let insertAt = result.length;
        for (let prev = i - 1; prev >= 0; prev--) {
          const anchorPos = result.indexOf(localIds[prev]);
          if (anchorPos !== -1) {
            insertAt = anchorPos + 1;
            break;
          }
        }
        result.splice(insertAt, 0, id);
      }
    }
    return { orderedIds: result, hadConflict: false };
  }

  // Only local reordered (or neither reordered): keep local order and append brand-new remote items
  const result = [...localIds];
  for (const id of remoteIds) {
    if (!result.includes(id) && !baseIds.includes(id)) {
      result.push(id);
    }
  }
  return { orderedIds: result, hadConflict: false };
}

/**
 * Performs a safe 3-way merge when a structural edit hits a version conflict with
 * another device's concurrent topic-level completion, note-link, or structural updates.
 *
 * Handles:
 * 1. Reorder on A + completion toggle on B -> preserves A's order & B's completion.
 * 2. Cross-section move on A + note link on B -> preserves moved topic & B's note link.
 * 3. Section insertion on A + topic addition on B -> preserves both additions.
 * 4. Conflicting reorder on A & B -> detects conflict & applies deterministic server order.
 * 5. Deletion on A + move/edit on B -> never silently resurrects deleted topics; reports conflict.
 */
export function mergeConcurrentRoadmapEditsDetailed(
  baseSections: readonly RoadmapSection[] | null,
  localSections: readonly RoadmapSection[],
  remoteSections: readonly RoadmapSection[]
): RoadmapConcurrentMergeResult {
  if (!baseSections) {
    const remoteTopicsById = new Map<string, RoadmapTopic>();
    for (const sec of remoteSections) {
      for (const t of sec.topics) {
        remoteTopicsById.set(t.id, t);
      }
    }
    return {
      sections: localSections.map((sec) => ({
        ...sec,
        topics: sec.topics.map((t) => {
          const remote = remoteTopicsById.get(t.id);
          if (!remote) return { ...t };
          return {
            ...t,
            completed: remote.completed,
            ...(remote.completedAt ? { completedAt: remote.completedAt } : {}),
            ...(remote.noteId ? { noteId: remote.noteId } : {}),
          };
        }),
      })),
      hasConflict: false,
      conflicts: [],
    };
  }

  const conflicts: string[] = [];

  const baseSectionById = new Map<string, RoadmapSection>();
  const baseTopicsById = new Map<string, RoadmapTopic>();
  const baseTopicSectionById = new Map<string, string>();
  for (const sec of baseSections) {
    baseSectionById.set(sec.id, sec);
    for (const t of sec.topics) {
      baseTopicsById.set(t.id, t);
      baseTopicSectionById.set(t.id, sec.id);
    }
  }

  const localSectionById = new Map<string, RoadmapSection>();
  const localTopicsById = new Map<string, RoadmapTopic>();
  const localTopicSectionById = new Map<string, string>();
  for (const sec of localSections) {
    localSectionById.set(sec.id, sec);
    for (const t of sec.topics) {
      localTopicsById.set(t.id, t);
      localTopicSectionById.set(t.id, sec.id);
    }
  }

  const remoteSectionById = new Map<string, RoadmapSection>();
  const remoteTopicsById = new Map<string, RoadmapTopic>();
  const remoteTopicSectionById = new Map<string, string>();
  for (const sec of remoteSections) {
    remoteSectionById.set(sec.id, sec);
    for (const t of sec.topics) {
      remoteTopicsById.set(t.id, t);
      remoteTopicSectionById.set(t.id, sec.id);
    }
  }

  // 1. Resolve section ordering (respecting deletions from either side unless brand new)
  const survivingSectionIds = new Set<string>();
  for (const sec of localSections) {
    // If section existed in base and remote deleted it, drop unless local added brand-new topics
    if (baseSectionById.has(sec.id) && !remoteSectionById.has(sec.id)) {
      const hasBrandNewLocalTopic = sec.topics.some((t) => !baseTopicsById.has(t.id));
      if (!hasBrandNewLocalTopic) {
        continue;
      }
      conflicts.push(
        `Section "${sec.title}" was deleted on another device; kept only newly added topics.`
      );
    }
    survivingSectionIds.add(sec.id);
  }
  for (const sec of remoteSections) {
    if (!baseSectionById.has(sec.id)) {
      survivingSectionIds.add(sec.id);
    }
  }

  const sectionOrderResolution = resolveOrderedIds(
    baseSections.map((s) => s.id).filter((id) => survivingSectionIds.has(id)),
    localSections.map((s) => s.id).filter((id) => survivingSectionIds.has(id)),
    remoteSections.map((s) => s.id).filter((id) => survivingSectionIds.has(id))
  );

  if (sectionOrderResolution.hadConflict) {
    conflicts.push(
      'Section order was changed concurrently on another device; applied latest server section order.'
    );
  }

  // 2. Resolve surviving topics and their owning section (supporting cross-section moves)
  const resolvedTopicById = new Map<string, RoadmapTopic>();
  const targetSectionForTopicId = new Map<string, string>();

  const allTopicIds = new Set<string>([
    ...localTopicsById.keys(),
    ...remoteTopicsById.keys(),
  ]);

  for (const topicId of allTopicIds) {
    const baseTopic = baseTopicsById.get(topicId);
    const localTopic = localTopicsById.get(topicId);
    const remoteTopic = remoteTopicsById.get(topicId);

    // Case A: Deleted remotely (existed in base, missing from remote) -> do NOT resurrect
    if (baseTopic && !remoteTopic && localTopic) {
      const localMoved =
        localTopicSectionById.get(topicId) !== baseTopicSectionById.get(topicId);
      const localModified =
        localTopic.title !== baseTopic.title ||
        localTopic.completed !== baseTopic.completed ||
        (localTopic.noteId ?? null) !== (baseTopic.noteId ?? null) ||
        localMoved;
      if (localModified) {
        conflicts.push(
          `Topic "${localTopic.title}" was deleted on another device and was not restored.`
        );
      }
      continue;
    }

    // Case B: Deleted locally (existed in base, missing from local) -> keep deletion
    if (baseTopic && !localTopic && remoteTopic) {
      const remoteMoved =
        remoteTopicSectionById.get(topicId) !== baseTopicSectionById.get(topicId);
      const remoteModified =
        remoteTopic.title !== baseTopic.title ||
        remoteTopic.completed !== baseTopic.completed ||
        (remoteTopic.noteId ?? null) !== (baseTopic.noteId ?? null) ||
        remoteMoved;
      if (remoteModified) {
        conflicts.push(
          `Topic "${remoteTopic.title}" was modified on another device while deleted here.`
        );
      }
      continue;
    }

    // Case C: Brand new on local only
    if (!baseTopic && localTopic && !remoteTopic) {
      const secId = localTopicSectionById.get(topicId)!;
      if (survivingSectionIds.has(secId)) {
        resolvedTopicById.set(topicId, { ...localTopic });
        targetSectionForTopicId.set(topicId, secId);
      }
      continue;
    }

    // Case D: Brand new on remote only
    if (!baseTopic && remoteTopic && !localTopic) {
      const secId = remoteTopicSectionById.get(topicId)!;
      if (survivingSectionIds.has(secId)) {
        resolvedTopicById.set(topicId, { ...remoteTopic });
        targetSectionForTopicId.set(topicId, secId);
      }
      continue;
    }

    // Case E: Present on both local and remote
    if (localTopic && remoteTopic) {
      const localChangedTitle = baseTopic ? localTopic.title !== baseTopic.title : true;
      const remoteChangedTitle = baseTopic ? remoteTopic.title !== baseTopic.title : false;
      const resolvedTitle =
        !localChangedTitle && remoteChangedTitle ? remoteTopic.title : localTopic.title;

      const localChangedCompleted = baseTopic
        ? localTopic.completed !== baseTopic.completed
        : false;
      const remoteChangedCompleted = baseTopic
        ? remoteTopic.completed !== baseTopic.completed
        : false;
      const resolvedCompleted =
        !localChangedCompleted && remoteChangedCompleted
          ? remoteTopic.completed
          : localTopic.completed;

      const resolvedCompletedAt = resolvedCompleted
        ? !localChangedCompleted && remoteChangedCompleted
          ? remoteTopic.completedAt
          : localTopic.completedAt ?? remoteTopic.completedAt
        : undefined;

      const localChangedNoteId = baseTopic
        ? (localTopic.noteId ?? null) !== (baseTopic.noteId ?? null)
        : Boolean(localTopic.noteId);
      const remoteChangedNoteId = baseTopic
        ? (remoteTopic.noteId ?? null) !== (baseTopic.noteId ?? null)
        : Boolean(remoteTopic.noteId);
      const resolvedNoteId =
        !localChangedNoteId && remoteChangedNoteId ? remoteTopic.noteId : localTopic.noteId;

      const baseSec = baseTopicSectionById.get(topicId);
      const localSec = localTopicSectionById.get(topicId)!;
      const remoteSec = remoteTopicSectionById.get(topicId)!;
      const localMoved = baseSec ? localSec !== baseSec : false;
      const remoteMoved = baseSec ? remoteSec !== baseSec : false;

      let chosenSectionId = localSec;
      if (!localMoved && remoteMoved && survivingSectionIds.has(remoteSec)) {
        chosenSectionId = remoteSec;
      } else if (localMoved && remoteMoved && localSec !== remoteSec) {
        chosenSectionId = survivingSectionIds.has(remoteSec) ? remoteSec : localSec;
        conflicts.push(
          `Topic "${resolvedTitle}" was moved to different sections concurrently; placed in latest server section.`
        );
      }

      if (survivingSectionIds.has(chosenSectionId)) {
        resolvedTopicById.set(topicId, {
          id: topicId,
          title: resolvedTitle,
          completed: resolvedCompleted,
          ...(resolvedCompletedAt ? { completedAt: resolvedCompletedAt } : {}),
          ...(resolvedNoteId ? { noteId: resolvedNoteId } : {}),
        });
        targetSectionForTopicId.set(topicId, chosenSectionId);
      }
    }
  }

  // 3. Build final sections, resolving per-section topic order and preventing duplicates
  const mergedSections: RoadmapSection[] = [];

  for (const sectionId of sectionOrderResolution.orderedIds) {
    const baseSec = baseSectionById.get(sectionId);
    const localSec = localSectionById.get(sectionId);
    const remoteSec = remoteSectionById.get(sectionId);

    const localTitleChanged =
      baseSec && localSec ? localSec.title !== baseSec.title : Boolean(localSec);
    const remoteTitleChanged =
      baseSec && remoteSec ? remoteSec.title !== baseSec.title : false;
    const title =
      !localTitleChanged && remoteTitleChanged
        ? remoteSec!.title
        : (localSec?.title ?? remoteSec?.title ?? 'Untitled Section');

    const baseTopicIds = (baseSec?.topics ?? [])
      .map((t) => t.id)
      .filter((id) => targetSectionForTopicId.get(id) === sectionId);
    const localTopicIds = (localSec?.topics ?? [])
      .map((t) => t.id)
      .filter((id) => targetSectionForTopicId.get(id) === sectionId);
    const remoteTopicIds = (remoteSec?.topics ?? [])
      .map((t) => t.id)
      .filter((id) => targetSectionForTopicId.get(id) === sectionId);

    // Include topics newly moved into this section from another section
    for (const [tId, ownerSecId] of targetSectionForTopicId.entries()) {
      if (ownerSecId !== sectionId) continue;
      if (!localTopicIds.includes(tId) && !remoteTopicIds.includes(tId)) {
        localTopicIds.push(tId);
      }
    }

    const topicOrder = resolveOrderedIds(baseTopicIds, localTopicIds, remoteTopicIds);
    if (topicOrder.hadConflict) {
      conflicts.push(
        `Topic order in "${title}" was changed concurrently on another device; applied latest server order.`
      );
    }

    const finalTopics: RoadmapTopic[] = [];
    const seenTitleKeys = new Set<string>();
    for (const tId of topicOrder.orderedIds) {
      const t = resolvedTopicById.get(tId);
      if (!t) continue;
      const tKey = getRoadmapTitleKey(t.title);
      if (seenTitleKeys.has(tKey)) continue;
      seenTitleKeys.add(tKey);
      finalTopics.push(t);
    }

    mergedSections.push({
      id: sectionId,
      title,
      topics: finalTopics,
    });
  }

  return {
    sections: mergedSections,
    hasConflict: conflicts.length > 0,
    conflicts,
  };
}

export function mergeConcurrentRoadmapEdits(
  baseSections: readonly RoadmapSection[] | null,
  localSections: readonly RoadmapSection[],
  remoteSections: readonly RoadmapSection[]
): RoadmapSection[] {
  return mergeConcurrentRoadmapEditsDetailed(baseSections, localSections, remoteSections)
    .sections;
}

/**
 * Applies a single topic completion toggle immutably to a CategoryRoadmap.
 */
export function applyTopicCompletionUpdate(
  roadmap: CategoryRoadmap,
  topicId: string,
  completed: boolean,
  completedAt?: string
): CategoryRoadmap {
  const effectiveCompletedAt = completed ? (completedAt ?? new Date().toISOString()) : undefined;
  let changed = false;

  const nextSections = roadmap.sections.map((section) => {
    let sectionChanged = false;
    const nextTopics = section.topics.map((topic) => {
      if (topic.id !== topicId) return topic;
      sectionChanged = true;
      changed = true;
      const next: RoadmapTopic = {
        id: topic.id,
        title: topic.title,
        completed,
        ...(topic.noteId ? { noteId: topic.noteId } : {}),
        ...(effectiveCompletedAt ? { completedAt: effectiveCompletedAt } : {}),
      };
      return next;
    });
    return sectionChanged ? { ...section, topics: nextTopics } : section;
  });

  if (!changed) return roadmap;

  return {
    ...roadmap,
    sections: nextSections,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Applies a single topic note link or unlink immutably to a CategoryRoadmap.
 */
export function applyTopicNoteLinkUpdate(
  roadmap: CategoryRoadmap,
  topicId: string,
  noteId: string | null
): CategoryRoadmap {
  let changed = false;
  const cleanNoteId = noteId && noteId.trim() ? noteId.trim() : undefined;

  const nextSections = roadmap.sections.map((section) => {
    let sectionChanged = false;
    const nextTopics = section.topics.map((topic) => {
      if (topic.id !== topicId) return topic;
      sectionChanged = true;
      changed = true;
      const next: RoadmapTopic = {
        id: topic.id,
        title: topic.title,
        completed: topic.completed,
        ...(cleanNoteId ? { noteId: cleanNoteId } : {}),
        ...(topic.completed && topic.completedAt ? { completedAt: topic.completedAt } : {}),
      };
      return next;
    });
    return sectionChanged ? { ...section, topics: nextTopics } : section;
  });

  if (!changed) return roadmap;

  return {
    ...roadmap,
    sections: nextSections,
    updatedAt: new Date().toISOString(),
  };
}
