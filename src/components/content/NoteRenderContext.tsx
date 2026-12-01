import { createContext } from 'react';

export interface NoteRenderContextValue {
  currentNoteId?: string;
  isPreview: boolean;
  revealTabId?: string;
}

export const NoteRenderContext = createContext<NoteRenderContextValue>({
  currentNoteId: undefined,
  isPreview: false,
  revealTabId: undefined,
});
