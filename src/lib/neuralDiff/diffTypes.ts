export type DiffLineKind = 'unchanged' | 'added' | 'removed' | 'modified';

export type ChangeGroupKind = 'added' | 'modified' | 'deleted';

export interface InlineDiffSegment {
  text: string;
  kind: 'unchanged' | 'added' | 'removed';
}

export interface DiffLineAnnotation {
  /** 0-based line index in the draft text */
  draftLineIndex: number;
  /** 1-based line number in the draft text */
  draftLineNumber: number;
  /** 0-based line index in the baseline text when paired, or null */
  baselineLineIndex: number | null;
  /** 1-based line number in the baseline text when paired, or null */
  baselineLineNumber: number | null;
  kind: Exclude<DiffLineKind, 'removed'>;
  text: string;
  originalText?: string;
  /** Word/character segments for draft text when kind === 'modified' */
  wordDiffDraft?: InlineDiffSegment[];
  /** Word/character segments for original text when kind === 'modified' */
  wordDiffOriginal?: InlineDiffSegment[];
  /** Pure deleted baseline lines anchored immediately before this draft line */
  deletedLinesBefore: string[];
  /** Number of pure deleted baseline lines anchored before this draft line */
  deletedBeforeCount: number;
  /** Index of the contiguous change group this line belongs to, or null */
  changeGroupId: number | null;
}

export interface DiffChangeGroup {
  id: number;
  kind: ChangeGroupKind;
  /** 0-based draft line index (clamped to valid range for navigation) */
  startDraftLine: number;
  /** 0-based draft line index */
  endDraftLine: number;
  /** Index in unifiedRows */
  startUnifiedIndex: number;
  /** Index in unifiedRows */
  endUnifiedIndex: number;
  addedLines: number;
  modifiedLines: number;
  deletedLines: number;
  /** Accessible description for screen readers and navigation controls */
  label: string;
}

export type UnifiedDiffRowKind =
  | 'unchanged'
  | 'added'
  | 'removed'
  | 'modified-old'
  | 'modified-new';

export interface UnifiedDiffRow {
  id: string;
  kind: UnifiedDiffRowKind;
  oldLineNumber: number | null;
  newLineNumber: number | null;
  text: string;
  segments?: InlineDiffSegment[];
  changeGroupId: number | null;
}

export interface SideBySideCell {
  lineNumber: number | null;
  text: string;
  kind: 'unchanged' | 'added' | 'removed' | 'modified' | 'empty';
  segments?: InlineDiffSegment[];
}

export interface SideBySideDiffRow {
  id: string;
  left: SideBySideCell;
  right: SideBySideCell;
  changeGroupId: number | null;
}

export interface DiffSummary {
  /** Number of newly added lines (beyond modified pairings) */
  addedLines: number;
  /** Number of modified lines (paired baseline -> draft line edits) */
  modifiedLines: number;
  /** Number of deleted lines (beyond modified pairings) */
  deletedLines: number;
  /** Total contiguous change groups (hunks) */
  totalChangeGroups: number;
  /** True when at least one addition, modification, or deletion exists */
  hasChanges: boolean;
}

export interface NeuralDiffResult {
  hasBaseline: boolean;
  isDirty: boolean;
  summary: DiffSummary;
  /** 1-to-1 annotations for every line in the draft */
  draftLines: DiffLineAnnotation[];
  /** Deleted baseline lines anchored after the final line of the draft */
  trailingDeletedLines: string[];
  /** Sequential unified diff rows */
  unifiedRows: UnifiedDiffRow[];
  /** Paired side-by-side diff rows */
  sideBySideRows: SideBySideDiffRow[];
  /** Contiguous change groups for Previous / Next navigation */
  changeGroups: DiffChangeGroup[];
  /** Fast O(1) lookup of change kind by 0-based draft line */
  lineKindByDraftLine: Array<Exclude<DiffLineKind, 'removed'>>;
}

export interface ComputeNeuralDiffOptions {
  /** Whether a saved baseline exists. When false (e.g. brand-new unsaved note), no changes are highlighted. */
  hasBaseline?: boolean;
  /** Optional normalizer used solely to compare lines for equality (e.g. stripping auto-generated roadmap numbers). */
  lineKeyNormalizer?: (line: string, lineIndex: number) => string;
}

export interface PreviewDiffContext {
  enabled: boolean;
  diff: NeuralDiffResult;
  /** Line index offset if rendered content was trimmed relative to draftLines */
  lineOffset?: number;
}
