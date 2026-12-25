/**
 * Strongly typed Structured Content Model for The Second Brain.
 *
 * This format replaces MDX for long-term persistence in PostgreSQL JSONB (`canonical_notes.content_blocks`,
 * `user_notes.content_blocks`, and `user_note_overrides.content_blocks`).
 *
 * Designed to be:
 * 1. Normalized and fully serializable to JSON/JSONB.
 * 2. Fully expressive of existing custom components and Markdown formatting.
 * 3. Extensible for future custom block types without schema migrations.
 */

export type InlineFormat = 'bold' | 'italic' | 'code' | 'strikethrough' | 'underline';

export type InlineNode =
  | { type: 'text'; text: string; marks?: InlineFormat[] }
  | { type: 'link'; text: string; url: string; marks?: InlineFormat[] }
  | { type: 'math'; formula: string }
  | { type: 'annotation'; term: string; explanation: string }
  | { type: 'highlight'; text: string; variant?: 'amber' | 'emerald' | 'cyan' | 'purple' };

export interface ListItem {
  id?: string;
  text: string;
  children?: InlineNode[];
  subItems?: ListItem[];
}

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export interface HeadingBlock {
  type: 'heading';
  id?: string;
  level: HeadingLevel;
  text: string;
  children?: InlineNode[];
}

export interface ParagraphBlock {
  type: 'paragraph';
  text: string;
  children?: InlineNode[];
}

export interface ListBlock {
  type: 'list';
  ordered: boolean;
  start?: number;
  items: ListItem[];
}

export interface BlockquoteBlock {
  type: 'blockquote';
  text: string;
  author?: string;
  children?: InlineNode[];
}

export interface CodeBlock {
  type: 'code_block';
  code: string;
  language?: string;
  filename?: string;
  highlightLines?: number[];
  annotations?: Record<number, string>;
}

export type CalloutVariant =
  | 'info'
  | 'tip'
  | 'warning'
  | 'danger'
  | 'insight'
  | 'important'
  | 'remember'
  | 'success'
  | 'note'
  | 'caution';

export interface CalloutBlock {
  type: 'callout';
  variant: CalloutVariant;
  title?: string;
  content: string;
  children?: InlineNode[];
}

export interface ComparisonTableBlock {
  type: 'comparison_table';
  headers: string[];
  rows: string[][];
  caption?: string;
}

export interface DataTableColumn {
  key: string;
  label: string;
  align?: 'left' | 'center' | 'right';
}

export interface DataTableBlock {
  type: 'data_table';
  headers: string[];
  rows: (string | number | boolean | null)[][];
  align?: ('left' | 'center' | 'right')[];
  highlightRows?: number[];
  columns?: DataTableColumn[];
  data?: Record<string, unknown>[];
  caption?: string;
}

export interface AnnotationBlock {
  type: 'annotation_block';
  term: string;
  note: string;
  explanation?: string;
}

export interface KeyTakeawaysBlock {
  type: 'key_takeaways';
  items: string[];
}

export interface FormulaBlock {
  type: 'formula';
  formula: string;
  displayMode: 'block' | 'inline';
}

export interface MermaidBlock {
  type: 'mermaid';
  diagram: string;
  caption?: string;
}

export interface NeuralTabItem {
  id: string;
  label: string;
  contentBlocks: ContentBlock[];
}

export interface NeuralTabsBlock {
  type: 'neuralTabs';
  items: NeuralTabItem[];
}

export interface TabItem {
  id: string;
  label: string;
  blocks: ContentBlock[];
}

export interface TabGroupBlock {
  type: 'tab_group';
  tabs: TabItem[];
}

export interface StepItem {
  step: number;
  title: string;
  description: string;
  code?: string;
  language?: string;
}

export interface StepGuideBlock {
  type: 'step_guide';
  steps: StepItem[];
}

export interface TimelineEvent {
  date?: string;
  title: string;
  description: string;
  tag?: string;
}

export interface TimelineBlock {
  type: 'timeline';
  events: TimelineEvent[];
}

export interface StatItem {
  label: string;
  value: string | number;
  change?: string;
  trend?: 'up' | 'down' | 'neutral';
  description?: string;
}

export interface StatGridBlock {
  type: 'stat_grid';
  stats: StatItem[];
}

export interface BeforeAfterBlock {
  type: 'before_after';
  before: {
    label?: string;
    code?: string;
    text?: string;
    language?: string;
  };
  after: {
    label?: string;
    code?: string;
    text?: string;
    language?: string;
  };
}

export interface ConceptCardBlock {
  type: 'concept_card';
  title: string;
  subtitle?: string;
  content: string;
  badge?: string;
}

export interface ImageBlock {
  type: 'image';
  src: string;
  alt?: string;
  caption?: string;
  width?: number;
  height?: number;
}

export interface NoteLinkBlock {
  type: 'noteLink';
  targetNoteId: string;
  label?: string;
}

export type NeuralChallengeDifficulty = 'easy' | 'medium' | 'hard';

export interface NeuralChallenge {
  problemNumber: number;
  title: string;
  difficulty: NeuralChallengeDifficulty;
  url: string;
  neuralIQ?: string;
}

export interface NeuralChallengesBlock {
  type: 'neuralChallenges';
  practiceProblems: NeuralChallenge[];
}

export type InterviewDifficulty = 'basic' | 'intermediate' | 'advanced';

export interface NeuralInterviewFollowUp {
  id: string;
  question: string;
  answer: string;
}

export interface NeuralInterviewCodeExample {
  language: string;
  code: string;
}

export interface NeuralInterviewQuestion {
  id: string;
  question: string;
  answer: string;
  difficulty?: InterviewDifficulty;
  explanation?: string;
  codeExample?: NeuralInterviewCodeExample;
  followUps?: NeuralInterviewFollowUp[];
}

export interface NeuralInterviewBlock {
  type: 'neuralInterview';
  id?: string;
  questions: NeuralInterviewQuestion[];
}

export interface CustomBlock {
  type: 'custom';
  componentName: string;
  props: Record<string, unknown>;
  rawContent?: string;
}

export interface RawFallbackBlock {
  type: 'raw_fallback';
  contentType: 'markdown' | 'jsx' | 'html';
  content: string;
  reason?: string;
}

/**
 * Discriminated union of all supported content blocks.
 */
export type ContentBlock =
  | HeadingBlock
  | ParagraphBlock
  | ListBlock
  | BlockquoteBlock
  | CodeBlock
  | CalloutBlock
  | ComparisonTableBlock
  | DataTableBlock
  | AnnotationBlock
  | KeyTakeawaysBlock
  | FormulaBlock
  | MermaidBlock
  | NeuralTabsBlock
  | TabGroupBlock
  | StepGuideBlock
  | TimelineBlock
  | StatGridBlock
  | BeforeAfterBlock
  | ConceptCardBlock
  | ImageBlock
  | NoteLinkBlock
  | NeuralChallengesBlock
  | NeuralInterviewBlock
  | CustomBlock
  | RawFallbackBlock;

/**
 * Top-level structured content document envelope stored in JSONB.
 */
export interface StructuredDocument {
  version: 1;
  schemaVersion: '1.0';
  metadata?: {
    wordCount?: number;
    readingTime?: number;
    generatedAt?: string;
  };
  blocks: ContentBlock[];
}
