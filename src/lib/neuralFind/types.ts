export type NeuralFindMatchClassification =
  | 'rendered'
  | 'inline-formatted'
  | 'source-only';

export interface SourceBlockAnchor {
  blockId: string;
  blockType:
    | 'heading'
    | 'paragraph'
    | 'list'
    | 'table'
    | 'code'
    | 'blockquote'
    | 'hr'
    | 'image'
    | 'component'
    | 'meta';
  startLine: number;
  endLine: number;
  startOffset: number;
  endOffset: number;
  componentName?: string;
}

export interface NeuralFindMatch {
  id: string;
  index: number;
  startOffset: number;
  endOffset: number;
  lineIndex: number;
  lineEndIndex: number;
  column: number;
  matchedText: string;
  blockId: string | null;
  classification: NeuralFindMatchClassification;
}

export interface NeuralFindResult {
  query: string;
  matches: NeuralFindMatch[];
  total: number;
  revisionKey: string;
}
