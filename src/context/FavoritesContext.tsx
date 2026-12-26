import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  FAVORITES_STORAGE_KEY,
  loadStoredFavorites,
  toggleFavoriteSlug,
  addFavoriteSlug,
  removeFavoriteSlug,
} from '@/lib/favorites';
import { AuthContext } from './AuthContext';
import { logDiagnostic } from '@/lib/diagnosticLogger';
import {
  clearAllRemoteFavorites,
  deleteRemoteFavorite,
  fetchRemoteFavorites,
  upsertRemoteFavorite,
} from '@/lib/supabase/personalDataService';

export interface FavoritesContextValue {
  favorites: string[];
  isFavorited: (slug: string) => boolean;
  toggleFavorite: (slug: string, noteId?: string | null) => void;
  addFavorite: (slug: string, noteId?: string | null) => void;
  removeFavorite: (slug: string) => void;
  clearFavorites: () => void;
  isHydrated: boolean;
  isSyncing?: boolean;
}

const FavoritesContext = createContext<FavoritesContextValue | null>(null);

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const auth = useContext(AuthContext);
  const hasAuthProvider = auth !== null;
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const userId = auth?.user?.id ?? null;

  const [favorites, setFavorites] = useState<string[]>(loadStoredFavorites);
  const [isHydrated, setIsHydrated] = useState<boolean>(() => !hasAuthProvider);
  const [isSyncing, setIsSyncing] = useState(false);
  const hydratedSessionKeyRef = useRef<string | null>(null);
  const activeRequestIdRef = useRef(0);
  const deletedSlugsRef = useRef<Set<string>>(new Set());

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
                    (slug): slug is string => typeof slug === 'string' && slug.trim().length > 0
                  )
                )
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

  // Hydrate from Supabase when workspace authentication is established
  useEffect(() => {
    if (!hasAuthProvider) {
      setIsHydrated(true);
      setIsSyncing(false);
      return;
    }

    if (!isAuthenticated || !userId) {
      hydratedSessionKeyRef.current = null;
      activeRequestIdRef.current += 1;
      setIsHydrated(false);
      setIsSyncing(false);
      return;
    }

    if (hydratedSessionKeyRef.current === userId) return;
    hydratedSessionKeyRef.current = userId;
    const requestId = ++activeRequestIdRef.current;

    let isMounted = true;
    setIsHydrated(false);
    setIsSyncing(true);

    fetchRemoteFavorites(userId)
      .then((remoteSlugs) => {
        if (!isMounted || activeRequestIdRef.current !== requestId) return;
        // Authoritative source: Supabase is the single source of truth
        setFavorites(remoteSlugs);
        setIsHydrated(true);
      })
      .catch((err) => {
        logDiagnostic('warn', 'FAVORITES_HYDRATION_SKIPPED', 'Remote favorites hydration skipped; using local cache.', {
          err,
          meta: { resourceType: 'favorites', operation: 'hydrate', fallbackUsed: true },
        });
        if (isMounted && activeRequestIdRef.current === requestId) {
          setIsHydrated(true);
        }
      })
      .finally(() => {
        if (isMounted && activeRequestIdRef.current === requestId) {
          setIsSyncing(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [hasAuthProvider, isAuthenticated, userId]);

  const isFavorited = useCallback(
    (slug: string) => favorites.includes(slug),
    [favorites]
  );

  const toggleFavorite = useCallback(
    (slug: string, noteId?: string | null) => {
      const willBeFavorited = !favorites.includes(slug);
      const previousFavorites = [...favorites];

      if (willBeFavorited) {
        deletedSlugsRef.current.delete(slug);
      } else {
        deletedSlugsRef.current.add(slug);
      }

      setFavorites((prev) => toggleFavoriteSlug(prev, slug));

      // Optimistic remote write with rollback tracking
      if (isAuthenticated && userId) {
        const action = willBeFavorited
          ? upsertRemoteFavorite(userId, slug, noteId)
          : deleteRemoteFavorite(userId, slug);

        action.then((success) => {
          if (!success) {
            logDiagnostic('warn', 'FAVORITES_WRITE_DEFERRED', 'Remote favorite write deferred to offline retry queue.', {
              meta: { resourceType: 'favorites', operation: 'upsert', retryQueued: true },
              devOnly: true,
            });
          }
        }).catch((err) => {
          logDiagnostic('error', 'FAVORITES_REMOTE_WRITE_FAILED', 'Failed to update remote favorite.', {
            err,
            meta: { resourceType: 'favorites', operation: 'upsert' },
          });
          setFavorites(previousFavorites);
        });
      }
    },
    [favorites, isAuthenticated, userId]
  );

  const addFavorite = useCallback(
    (slug: string, noteId?: string | null) => {
      if (!favorites.includes(slug)) {
        deletedSlugsRef.current.delete(slug);
        const previousFavorites = [...favorites];
        setFavorites((prev) => addFavoriteSlug(prev, slug));

        if (isAuthenticated && userId) {
          upsertRemoteFavorite(userId, slug, noteId).then((success) => {
            if (!success) {
              logDiagnostic('warn', 'FAVORITES_ADD_QUEUED', 'Remote add favorite queued for retry.', {
                meta: { resourceType: 'favorites', operation: 'upsert', retryQueued: true },
                devOnly: true,
              });
            }
          }).catch(() => {
            setFavorites(previousFavorites);
          });
        }
      }
    },
    [favorites, isAuthenticated, userId]
  );

  const removeFavorite = useCallback(
    (slug: string) => {
      if (favorites.includes(slug)) {
        deletedSlugsRef.current.add(slug);
        const previousFavorites = [...favorites];
        setFavorites((prev) => removeFavoriteSlug(prev, slug));

        if (isAuthenticated && userId) {
          deleteRemoteFavorite(userId, slug).then((success) => {
            if (!success) {
              logDiagnostic('warn', 'FAVORITES_REMOVE_QUEUED', 'Remote remove favorite queued for retry.', {
                meta: { resourceType: 'favorites', operation: 'delete', retryQueued: true },
                devOnly: true,
              });
            }
          }).catch(() => {
            setFavorites(previousFavorites);
          });
        }
      }
    },
    [favorites, isAuthenticated, userId]
  );

  const clearFavorites = useCallback(() => {
    for (const slug of favorites) {
      deletedSlugsRef.current.add(slug);
    }
    const previousFavorites = [...favorites];
    setFavorites([]);

    if (isAuthenticated && userId) {
      clearAllRemoteFavorites(userId).catch(() => {
        setFavorites(previousFavorites);
      });
    }
  }, [favorites, isAuthenticated, userId]);

  const value = useMemo<FavoritesContextValue>(
    () => ({
      favorites,
      isFavorited,
      toggleFavorite,
      addFavorite,
      removeFavorite,
      clearFavorites,
      isHydrated,
      isSyncing,
    }),
    [favorites, isFavorited, toggleFavorite, addFavorite, removeFavorite, clearFavorites, isHydrated, isSyncing]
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
