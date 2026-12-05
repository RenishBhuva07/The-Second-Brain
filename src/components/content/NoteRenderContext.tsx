import { createContext } from 'react';
import type { PreviewDiffContext } from '../../lib/neuralDiff/diffTypes.ts';

export interface NoteRenderContextValue {
  currentNoteId?: string;
  isPreview: boolean;
  revealTabId?: string;
  previewDiff?: PreviewDiffContext;
}

export const NoteRenderContext = createContext<NoteRenderContextValue>({
  currentNoteId: undefined,
  isPreview: false,
  revealTabId: undefined,
  previewDiff: undefined,
});
