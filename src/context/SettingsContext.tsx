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
import { readStorage, writeStorage } from '@/lib/storage';
import { AuthContext } from './AuthContext';
import { logDiagnostic } from '@/lib/diagnosticLogger';
import {
  fetchRemoteUserSettings,
  isPersonalDataSyncEnabled,
  isPhase5MigrationCompleted,
  queueDebouncedUserSettings,
} from '@/lib/supabase/personalDataService';

const STORAGE_KEY = 'second-brain.settings';
const STORAGE_EXPANDED_CATEGORIES_KEY = 'second-brain.sidebar-expanded-categories';

export const THEME_OPTIONS = ['light', 'dark', 'system'] as const;
export const FONT_SIZE_OPTIONS = ['small', 'medium', 'large'] as const;
export const READING_WIDTH_OPTIONS = ['narrow', 'comfortable', 'wide'] as const;
export const CODE_SIZE_OPTIONS = ['small', 'medium', 'large'] as const;
export const COLOR_SCHEME_OPTIONS = ['classic', 'arctic'] as const;

export type ThemeMode = (typeof THEME_OPTIONS)[number];
export type FontSize = (typeof FONT_SIZE_OPTIONS)[number];
export type ReadingWidth = (typeof READING_WIDTH_OPTIONS)[number];
export type CodeSize = (typeof CODE_SIZE_OPTIONS)[number];
export type ColorScheme = (typeof COLOR_SCHEME_OPTIONS)[number];

export interface Settings {
  theme: ThemeMode;
  colorScheme: ColorScheme;
  fontSize: FontSize;
  readingWidth: ReadingWidth;
  codeSize: CodeSize;
  sidebarCollapsed: boolean;
  sidebarExpandedCategories?: string[];
  singleKeyNavigation: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'light',
  colorScheme: 'arctic',
  fontSize: 'medium',
  readingWidth: 'comfortable',
  codeSize: 'medium',
  sidebarCollapsed: false,
  sidebarExpandedCategories: [],
  singleKeyNavigation: true,
};

export const FONT_SCALE: Record<FontSize, string> = { small: '0.9375', medium: '1', large: '1.125' };
export const READING_WIDTH: Record<ReadingWidth, string> = { narrow: '38rem', comfortable: '46rem', wide: '54rem' };
export const CODE_FONT_SIZE: Record<CodeSize, string> = { small: '0.8125rem', medium: '0.875rem', large: '0.975rem' };

export interface SettingsContextValue {
  settings: Settings;
  resolvedTheme: 'light' | 'dark';
  updateSettings: (patch: Partial<Settings>) => void;
  isSyncing?: boolean;
}

export const SettingsContext = createContext<SettingsContextValue | null>(null);

function pickOption<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

function loadSettings(): Settings {
  const stored = readStorage<Partial<Settings>>(STORAGE_KEY, {});
  const storedExpanded = readStorage<string[] | string | null>(STORAGE_EXPANDED_CATEGORIES_KEY, []);
  const initialExpanded = Array.isArray(storedExpanded)
    ? storedExpanded
    : typeof storedExpanded === 'string'
      ? [storedExpanded]
      : [];

  return {
    theme: pickOption(stored.theme, THEME_OPTIONS, DEFAULT_SETTINGS.theme),
    colorScheme: pickOption(stored.colorScheme, COLOR_SCHEME_OPTIONS, DEFAULT_SETTINGS.colorScheme),
    fontSize: pickOption(stored.fontSize, FONT_SIZE_OPTIONS, DEFAULT_SETTINGS.fontSize),
    readingWidth: pickOption(stored.readingWidth, READING_WIDTH_OPTIONS, DEFAULT_SETTINGS.readingWidth),
    codeSize: pickOption(stored.codeSize, CODE_SIZE_OPTIONS, DEFAULT_SETTINGS.codeSize),
    sidebarCollapsed:
      typeof stored.sidebarCollapsed === 'boolean'
        ? stored.sidebarCollapsed
        : DEFAULT_SETTINGS.sidebarCollapsed,
    sidebarExpandedCategories:
      Array.isArray(stored.sidebarExpandedCategories) && stored.sidebarExpandedCategories.length > 0
        ? stored.sidebarExpandedCategories
        : initialExpanded,
    singleKeyNavigation:
      typeof stored.singleKeyNavigation === 'boolean'
        ? stored.singleKeyNavigation
        : DEFAULT_SETTINGS.singleKeyNavigation,
  };
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [isSyncing, setIsSyncing] = useState(false);
  const hasHydratedRef = useRef(false);

  const auth = useContext(AuthContext);
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const userId = auth?.user?.id;

  const [systemDark, setSystemDark] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    settings.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.theme;

  // Apply DOM side-effects (CSS variables, root classes, favicon theme colors)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.classList.toggle('dark', resolvedTheme === 'dark');
    root.setAttribute('data-scheme', settings.colorScheme);
    root.style.setProperty('--font-scale', FONT_SCALE[settings.fontSize]);
    root.style.setProperty('--reading-width', READING_WIDTH[settings.readingWidth]);
    root.style.setProperty('--code-font-size', CODE_FONT_SIZE[settings.codeSize]);

    // Dynamically update browser tab favicons to match the active color scheme
    const scheme = settings.colorScheme;
    const svgFavicon = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]');
    const pngFavicon32 = document.querySelector<HTMLLinkElement>('link[rel="icon"][sizes="32x32"]');
    const pngFavicon16 = document.querySelector<HTMLLinkElement>('link[rel="icon"][sizes="16x16"]');
    const appleTouchIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');

    if (svgFavicon) svgFavicon.href = `/favicon-${scheme}.svg`;
    if (pngFavicon32) pngFavicon32.href = `/favicon-${scheme}-32x32.png`;
    if (pngFavicon16) pngFavicon16.href = `/favicon-${scheme}-16x16.png`;
    if (appleTouchIcon) appleTouchIcon.href = `/apple-touch-icon-${scheme}.png`;

    const themeColorMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.content = scheme === 'arctic' ? '#E4002B' : '#8067F5';
    }
  }, [resolvedTheme, settings.colorScheme, settings.fontSize, settings.readingWidth, settings.codeSize]);

  // Hydrate settings from Supabase when authenticated
  useEffect(() => {
    if (!isAuthenticated || !userId) {
      if (!isAuthenticated) {
        hasHydratedRef.current = false;
      }
      return;
    }

    if (hasHydratedRef.current) return;
    hasHydratedRef.current = true;

    let isMounted = true;
    setIsSyncing(true);

    fetchRemoteUserSettings(userId)
      .then((remoteData) => {
        if (!isMounted || !remoteData) return;

        setSettings((previous) => {
          const next: Settings = {
            theme: pickOption(remoteData.settings.theme, THEME_OPTIONS, DEFAULT_SETTINGS.theme),
            colorScheme: pickOption(remoteData.settings.colorScheme, COLOR_SCHEME_OPTIONS, DEFAULT_SETTINGS.colorScheme),
            fontSize: remoteData.settings.fontSize ?? DEFAULT_SETTINGS.fontSize,
            readingWidth: remoteData.settings.readingWidth ?? DEFAULT_SETTINGS.readingWidth,
            codeSize: remoteData.settings.codeSize ?? DEFAULT_SETTINGS.codeSize,
            sidebarCollapsed: remoteData.settings.sidebarCollapsed ?? DEFAULT_SETTINGS.sidebarCollapsed,
            sidebarExpandedCategories: remoteData.sidebarExpandedCategories,
            singleKeyNavigation: previous.singleKeyNavigation,
          };

          // Transient device cache for instant styling on cold reload before auth
          writeStorage(STORAGE_KEY, {
            theme: next.theme,
            colorScheme: next.colorScheme,
            fontSize: next.fontSize,
            readingWidth: next.readingWidth,
            codeSize: next.codeSize,
            sidebarCollapsed: next.sidebarCollapsed,
            singleKeyNavigation: next.singleKeyNavigation,
          });

          return next;
        });
      })
      .catch((err) => {
        logDiagnostic('warn', 'SETTINGS_HYDRATION_FAILED', 'Remote settings hydration failed; retaining local settings.', {
          err,
          meta: { resourceType: 'settings', operation: 'hydrate', fallbackUsed: true },
        });
      })
      .finally(() => {
        if (isMounted) setIsSyncing(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated, userId]);

  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      setSettings((previous) => {
        const next = { ...previous, ...patch };

        // Transient device cache for styling before auth
        writeStorage(STORAGE_KEY, {
          theme: next.theme,
          colorScheme: next.colorScheme,
          fontSize: next.fontSize,
          readingWidth: next.readingWidth,
          codeSize: next.codeSize,
          sidebarCollapsed: next.sidebarCollapsed,
          singleKeyNavigation: next.singleKeyNavigation,
        });

        // Authoritative remote write when authenticated
        if (isAuthenticated && userId) {
          queueDebouncedUserSettings(
            userId,
            next,
            next.sidebarExpandedCategories
          );
        }

        return next;
      });
    },
    [isAuthenticated, userId]
  );

  const value = useMemo(
    () => ({ settings, resolvedTheme, updateSettings, isSyncing }),
    [settings, resolvedTheme, updateSettings, isSyncing]
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used inside SettingsProvider');
  return context;
}
