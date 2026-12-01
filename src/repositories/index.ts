export * from './INoteRepository.ts';
export * from './BuiltinNoteRepository.ts';
export * from './LocalNoteRepository.ts';
export * from './SupabaseNoteRepository.ts';
export * from './SupabasePersonalNoteRepository.ts';
export * from './CompositeNoteRepository.ts';

import { CompositeNoteRepository } from './CompositeNoteRepository.ts';
import { SupabaseNoteRepository } from './SupabaseNoteRepository.ts';
import { LocalNoteRepository } from './LocalNoteRepository.ts';
import { SupabasePersonalNoteRepository } from './SupabasePersonalNoteRepository.ts';

let defaultRepoInstance: CompositeNoteRepository | null = null;

export function getDefaultNoteRepository(): CompositeNoteRepository {
  if (!defaultRepoInstance) {
    const canonical = new SupabaseNoteRepository();
    const local = new LocalNoteRepository();
    const remotePersonal = new SupabasePersonalNoteRepository({ canonicalRepo: canonical });
    defaultRepoInstance = new CompositeNoteRepository(canonical, local, remotePersonal);
  }
  return defaultRepoInstance;
}
