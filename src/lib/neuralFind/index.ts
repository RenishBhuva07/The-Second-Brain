export type {
  NeuralFindMatch,
  NeuralFindMatchClassification,
  NeuralFindResult,
  SourceBlockAnchor,
} from './types.ts';

export {
  computeCaretLineColumn,
  computeLineStartOffsets,
  findBlockAnchorForLine,
  offsetToLineColumn,
  scanSourceBlockAnchors,
} from './sourceMapper.ts';

export {
  createDraftRevisionKey,
  searchMarkdownDraft,
  stripInlineMarkdownWithMap,
} from './searchEngine.ts';

export {
  applyPreviewHighlights,
  clearPreviewHighlights,
  findPreviewBlockElement,
  supportsCssCustomHighlights,
} from './previewHighlighter.ts';

export {
  isInteractivePreviewTarget,
  resolveJumpToSourceTarget,
  type JumpToSourceTarget,
} from './jumpToSource.ts';

export {
  clampSplitRatio,
  computePreviewScrollBoundaries,
  DEFAULT_SPLIT_RATIO,
  MAX_SPLIT_RATIO,
  MIN_SPLIT_RATIO,
  stepSplitRatio,
} from './splitResize.ts';
