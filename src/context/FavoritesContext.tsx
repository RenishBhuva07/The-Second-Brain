import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  FAVORITES_STORAGE_KEY,
  loadStoredFavorites,
  saveStoredFavorites,
  toggleFavoriteSlug,
  addFavoriteSlug,
  removeFavoriteSlug,
} from '@/lib/favorites';

export interface FavoritesContextValue {
  favorites: string[];
  isFavorited: (slug: string) => boolean;
  toggleFavorite: (slug: string) => void;
  addFavorite: (slug: string) => void;
  removeFavorite: (slug: string) => void;
  clearFavorites: () => void;
}

const FavoritesContext = createContext<FavoritesContextValue | null>(null);

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const [favorites, setFavorites] = useState<string[]>(loadStoredFavorites);

  // Persist to local storage whenever favorites state changes
  useEffect(() => {
    saveStoredFavorites(favorites);
  }, [favorites]);

  // Synchronize across browser tabs
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === FAVORITES_STORAGE_KEY) {
        if (!event.newValue) {
          setFavorites([]);
        } else {
          try {
            const parsed = JSON.parse(event.newValue);
            if (Array.isArray(parsed)) {
              const unique = Array.from(
                new Set(
                  parsed.filter(
                    (slug): slug is string => typeof slug === 'string' && slug.trim().length > 0,
                  ),
                ),
              );
              setFavorites(unique);
            }
          } catch {
            // Ignore malformed JSON from other sources
          }
        }
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const isFavorited = useCallback(
    (slug: string) => favorites.includes(slug),
    [favorites],
  );

  const toggleFavorite = useCallback((slug: string) => {
    setFavorites((prev) => toggleFavoriteSlug(prev, slug));
  }, []);

  const addFavorite = useCallback((slug: string) => {
    setFavorites((prev) => addFavoriteSlug(prev, slug));
  }, []);

  const removeFavorite = useCallback((slug: string) => {
    setFavorites((prev) => removeFavoriteSlug(prev, slug));
  }, []);

  const clearFavorites = useCallback(() => {
    setFavorites([]);
  }, []);

  const value = useMemo<FavoritesContextValue>(
    () => ({
      favorites,
      isFavorited,
      toggleFavorite,
      addFavorite,
      removeFavorite,
      clearFavorites,
    }),
    [favorites, isFavorited, toggleFavorite, addFavorite, removeFavorite, clearFavorites],
  );

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

export function useFavorites(): FavoritesContextValue {
  const context = useContext(FavoritesContext);
  if (!context) {
    throw new Error('useFavorites must be used inside FavoritesProvider');
  }
  return context;
}
