export type ShortcutModifier = 'mod' | 'ctrl' | 'alt' | 'shift' | 'meta';
export type ShortcutToken = ShortcutModifier | (string & {});

export interface SingleKeyNavItem {
  key: 'D' | 'A' | 'B' | 'F' | 'R' | 'C' | 'G' | 'I' | 'S';
  path: string;
  label: string;
}

export const SINGLE_KEY_NAV_SHORTCUTS: readonly SingleKeyNavItem[] = [
  { key: 'D', path: '/', label: 'Dashboard' },
  { key: 'A', path: '/notes', label: 'All Notes' },
  { key: 'B', path: '/bookmarks', label: 'Bookmarks' },
  { key: 'F', path: '/favorites', label: 'Favorites' },
  { key: 'R', path: '/recent', label: 'Recently Viewed' },
  { key: 'G', path: '/neural-goals', label: 'Neural Goals' },
  { key: 'I', path: '/neural-interview', label: 'Neural Interview' },
  { key: 'C', path: '/categories', label: 'Categories' },
  { key: 'S', path: '/settings', label: 'Settings' },
] as const;

const NAV_PATH_BY_KEY = new Map<string, string>(
  SINGLE_KEY_NAV_SHORTCUTS.map((item) => [item.key, item.path])
);

const NAV_SHORTCUT_BY_PATH = new Map<string, SingleKeyNavItem>(
  SINGLE_KEY_NAV_SHORTCUTS.map((item) => [item.path, item])
);

export function getSingleKeyNavShortcutForPath(path: string): SingleKeyNavItem | undefined {
  return NAV_SHORTCUT_BY_PATH.get(path);
}

export function isMacPlatform(
  nav: { platform?: string; userAgent?: string } | undefined =
    typeof navigator !== 'undefined' ? navigator : undefined
): boolean {
  if (!nav) return false;
  const source = `${nav.platform ?? ''} ${nav.userAgent ?? ''}`;
  return /Mac|iPhone|iPad|iPod/i.test(source);
}

export function formatShortcutKeys(
  keys: readonly ShortcutToken[],
  mac: boolean = isMacPlatform()
): string {
  const parts: string[] = [];

  for (const token of keys) {
    switch (token) {
      case 'mod':
        parts.push(mac ? '⌘' : 'Ctrl');
        break;
      case 'meta':
        parts.push(mac ? '⌘' : 'Win');
        break;
      case 'alt':
        parts.push(mac ? '⌥' : 'Alt');
        break;
      case 'ctrl':
        parts.push(mac ? '⌃' : 'Ctrl');
        break;
      case 'shift':
        parts.push(mac ? '⇧' : 'Shift');
        break;
      default:
        parts.push(token);
        break;
    }
  }

  return mac ? parts.join('') : parts.join('+');
}

export interface KeyboardEventTargetLike {
  tagName?: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
}

export interface KeyboardEventLike {
  key: string;
  code?: string;
  keyCode?: number;
  defaultPrevented?: boolean;
  repeat?: boolean;
  isComposing?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  target?: unknown;
}

const EDITABLE_OR_BLOCKING_TARGET_SELECTOR = [
  'input',
  'textarea',
  'select',
  '[contenteditable="true"]',
  '[contenteditable=""]',
  '[contenteditable="plaintext-only"]',
  '.cm-editor',
  '.monaco-editor',
  '.ProseMirror',
  '[role="textbox"]',
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[aria-modal="true"]',
  '[role="listbox"]',
  '[role="menu"]',
  '[data-shortcut-block="true"]',
].join(', ');

const OPEN_OVERLAY_SELECTOR = [
  '[role="dialog"]',
  '[role="alertdialog"]',
  '[aria-modal="true"]',
  '[role="listbox"]',
  '[role="menu"]',
  '[data-shortcut-block="true"]',
].join(', ');

function isElementEditableOrBlocking(el: KeyboardEventTargetLike | null | undefined): boolean {
  if (!el) return false;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if (el.isContentEditable) {
    return true;
  }
  if (typeof el.closest === 'function' && el.closest(EDITABLE_OR_BLOCKING_TARGET_SELECTOR)) {
    return true;
  }
  return false;
}

export function shouldIgnoreSingleKeyShortcut(
  event: KeyboardEventLike,
  options?: {
    isSearchOpen?: boolean;
    rootDocument?: {
      activeElement?: unknown;
      querySelector?: (selector: string) => unknown;
    } | null;
  }
): boolean {
  if (event.defaultPrevented) return true;
  if (event.repeat) return true;
  if (event.isComposing || event.keyCode === 229) return true;
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return true;
  if (options?.isSearchOpen) return true;

  const target = event.target as KeyboardEventTargetLike | null | undefined;
  if (isElementEditableOrBlocking(target)) {
    return true;
  }

  const doc =
    options?.rootDocument !== undefined
      ? options.rootDocument
      : typeof document !== 'undefined'
        ? document
        : null;

  if (doc) {
    const activeEl = doc.activeElement as KeyboardEventTargetLike | null | undefined;
    if (isElementEditableOrBlocking(activeEl)) {
      return true;
    }
    if (typeof doc.querySelector === 'function' && doc.querySelector(OPEN_OVERLAY_SELECTOR)) {
      return true;
    }
  }

  return false;
}

export function resolveSingleKeyNavigationTarget(
  event: KeyboardEventLike,
  currentPathname: string,
  options?: {
    enabled?: boolean;
    isSearchOpen?: boolean;
    rootDocument?: {
      activeElement?: unknown;
      querySelector?: (selector: string) => unknown;
    } | null;
  }
): string | null {
  if (options?.enabled === false) return null;
  if (shouldIgnoreSingleKeyShortcut(event, options)) return null;
  if (!event.key || event.key.length !== 1) return null;

  const targetPath = NAV_PATH_BY_KEY.get(event.key.toUpperCase());
  if (!targetPath) return null;
  if (targetPath === currentPathname) return null;

  return targetPath;
}

const GLOBAL_SEARCH_BLOCKING_OWNER_SELECTOR =
  '[data-neural-find-owner="true"], [role="dialog"][aria-modal="true"]:not([data-global-search-dialog="true"]), [role="alertdialog"][aria-modal="true"]';

/**
 * Determines whether the global Cmd/Ctrl+F search dialog should handle a keydown event.
 * Yields to active modal/editor owners (such as NoteEditorModal's Neural Find) so global
 * search never activates behind an open editor or modal.
 */
export function shouldHandleGlobalSearchShortcut(
  event: KeyboardEventLike,
  rootDocument: {
    querySelector?: (selector: string) => unknown;
  } | null = typeof document !== 'undefined' ? document : null
): boolean {
  if (event.defaultPrevented) return false;
  if (event.isComposing || event.keyCode === 229) return false;
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return false;
  if (!event.key || event.key.toLowerCase() !== 'f') return false;

  if (
    rootDocument &&
    typeof rootDocument.querySelector === 'function' &&
    rootDocument.querySelector(GLOBAL_SEARCH_BLOCKING_OWNER_SELECTOR)
  ) {
    return false;
  }

  return true;
}
