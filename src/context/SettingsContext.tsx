import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { readStorage, writeStorage } from '@/lib/storage';

const STORAGE_KEY = 'second-brain.settings';
const LEGACY_STORAGE_KEY = 'notely.settings';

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
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'light',
  colorScheme: 'classic',
  fontSize: 'medium',
  readingWidth: 'comfortable',
  codeSize: 'medium',
  sidebarCollapsed: false,
};

export const FONT_SCALE: Record<FontSize, string> = { small: '0.9375', medium: '1', large: '1.125' };
export const READING_WIDTH: Record<ReadingWidth, string> = { narrow: '38rem', comfortable: '46rem', wide: '54rem' };
export const CODE_FONT_SIZE: Record<CodeSize, string> = { small: '0.8125rem', medium: '0.875rem', large: '0.975rem' };

interface SettingsContextValue {
  settings: Settings;
  resolvedTheme: 'light' | 'dark';
  updateSettings: (patch: Partial<Settings>) => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

function pickOption<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

function loadSettings(): Settings {
  const stored =
    readStorage<Partial<Settings> | null>(STORAGE_KEY, null) ??
    readStorage<Partial<Settings>>(LEGACY_STORAGE_KEY, {});
  return {
    theme: pickOption(stored.theme, THEME_OPTIONS, DEFAULT_SETTINGS.theme),
    colorScheme: pickOption(stored.colorScheme, COLOR_SCHEME_OPTIONS, DEFAULT_SETTINGS.colorScheme),
    fontSize: pickOption(stored.fontSize, FONT_SIZE_OPTIONS, DEFAULT_SETTINGS.fontSize),
    readingWidth: pickOption(stored.readingWidth, READING_WIDTH_OPTIONS, DEFAULT_SETTINGS.readingWidth),
    codeSize: pickOption(stored.codeSize, CODE_SIZE_OPTIONS, DEFAULT_SETTINGS.codeSize),
    sidebarCollapsed: typeof stored.sidebarCollapsed === 'boolean' ? stored.sidebarCollapsed : DEFAULT_SETTINGS.sidebarCollapsed,
  };
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  );

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    settings.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.theme;

  useEffect(() => {
    writeStorage(STORAGE_KEY, settings);
  }, [settings]);

  useEffect(() => {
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

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((previous) => ({ ...previous, ...patch }));
  }, []);

  const value = useMemo(
    () => ({ settings, resolvedTheme, updateSettings }),
    [settings, resolvedTheme, updateSettings],
  );

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const context = useContext(SettingsContext);
  if (!context) throw new Error('useSettings must be used inside SettingsProvider');
  return context;
}
