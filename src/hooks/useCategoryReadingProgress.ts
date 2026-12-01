import { useMemo } from 'react';
import { categories } from '@/data/categories';
import { useNotes } from '@/context/NotesContext';
import { useUserData } from '@/context/UserDataContext';
import {
  getCategoryReadingProgress,
  type CategoryReadingProgress,
} from '@/lib/readingProgress';

/**
 * Shared hook computing category-wise reading progress from live notes and user reading progress.
 * Used by both Dashboard Category Mastery and Browse Categories to guarantee identical values.
 */
export function useCategoryReadingProgress(): CategoryReadingProgress[] {
  const { notes } = useNotes();
  const { readingProgress } = useUserData();

  return useMemo(
    () => categories.map((category) => getCategoryReadingProgress(category, notes, readingProgress)),
    [notes, readingProgress]
  );
}
