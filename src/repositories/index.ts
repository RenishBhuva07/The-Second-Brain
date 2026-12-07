export * from './INoteRepository.ts';
export * from './BuiltinNoteRepository.ts';
export * from './LocalNoteRepository.ts';
export * from './SupabaseNoteRepository.ts';
export * from './SupabasePersonalNoteRepository.ts';
export * from './CompositeNoteRepository.ts';

import { CompositeNoteRepository } from './CompositeNoteRepository.ts';
import { BuiltinNoteRepository } from './BuiltinNoteRepository.ts';
import { LocalNoteRepository } from './LocalNoteRepository.ts';
import { SupabasePersonalNoteRepository } from './SupabasePersonalNoteRepository.ts';

let defaultRepoInstance: CompositeNoteRepository | null = null;

export function getDefaultNoteRepository(): CompositeNoteRepository {
  if (!defaultRepoInstance) {
    const canonical = new BuiltinNoteRepository();
    const local = new LocalNoteRepository();
    const remotePersonal = new SupabasePersonalNoteRepository({ canonicalRepo: canonical, unifiedMode: true });
    defaultRepoInstance = new CompositeNoteRepository(canonical, local, remotePersonal);
  }
  return defaultRepoInstance;
}
