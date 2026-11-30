export * from './INoteRepository.ts';
export * from './BuiltinNoteRepository.ts';
export * from './LocalNoteRepository.ts';
export * from './SupabaseNoteRepository.ts';
export * from './CompositeNoteRepository.ts';

import { CompositeNoteRepository } from './CompositeNoteRepository.ts';

let defaultRepoInstance: CompositeNoteRepository | null = null;

export function getDefaultNoteRepository(): CompositeNoteRepository {
  if (!defaultRepoInstance) {
    defaultRepoInstance = new CompositeNoteRepository();
  }
  return defaultRepoInstance;
}
