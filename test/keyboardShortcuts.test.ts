import test from 'node:test';
import assert from 'node:assert/strict';

import {
  SINGLE_KEY_NAV_SHORTCUTS,
  formatShortcutKeys,
  getSingleKeyNavShortcutForPath,
  isMacPlatform,
  resolveSingleKeyNavigationTarget,
  shouldIgnoreSingleKeyShortcut,
} from '../src/lib/keyboardShortcuts.ts';

test('isMacPlatform and formatShortcutKeys format macOS and Windows/Linux shortcuts accurately', () => {
  assert.equal(isMacPlatform({ platform: 'MacIntel', userAgent: '' }), true);
  assert.equal(isMacPlatform({ platform: 'Win32', userAgent: 'Windows' }), false);
  assert.equal(isMacPlatform({ platform: 'Linux x86_64', userAgent: 'X11' }), false);

  assert.equal(formatShortcutKeys(['mod', 'F'], true), '⌘F');
  assert.equal(formatShortcutKeys(['mod', 'F'], false), 'Ctrl+F');
  assert.equal(formatShortcutKeys(['mod', 'B'], true), '⌘B');
  assert.equal(formatShortcutKeys(['mod', 'B'], false), 'Ctrl+B');
  assert.equal(formatShortcutKeys(['alt', 'N'], true), '⌥N');
  assert.equal(formatShortcutKeys(['alt', 'N'], false), 'Alt+N');
  assert.equal(formatShortcutKeys(['D'], true), 'D');
  assert.equal(formatShortcutKeys(['D'], false), 'D');
});

test('SINGLE_KEY_NAV_SHORTCUTS maps all nine navigation keys to expected routes', () => {
  const expected: Array<[string, string]> = [
    ['D', '/'],
    ['A', '/notes'],
    ['B', '/bookmarks'],
    ['F', '/favorites'],
    ['R', '/recent'],
    ['G', '/neural-goals'],
    ['I', '/neural-interview'],
    ['C', '/categories'],
    ['S', '/settings'],
  ];

  assert.equal(SINGLE_KEY_NAV_SHORTCUTS.length, expected.length);
  for (const [key, path] of expected) {
    assert.equal(
      resolveSingleKeyNavigationTarget({ key: key.toLowerCase() }, '/notes/closures', {
        rootDocument: null,
      }),
      path
    );
    assert.equal(
      resolveSingleKeyNavigationTarget({ key }, '/notes/closures', {
        rootDocument: null,
      }),
      path
    );
    assert.equal(getSingleKeyNavShortcutForPath(path)?.key, key);
  }
});

test('Skips navigation when already on the target route or when disabled in settings', () => {
  assert.equal(
    resolveSingleKeyNavigationTarget({ key: 'd' }, '/', { rootDocument: null }),
    null
  );
  assert.equal(
    resolveSingleKeyNavigationTarget({ key: 's' }, '/settings', { rootDocument: null }),
    null
  );
  assert.equal(
    resolveSingleKeyNavigationTarget({ key: 'a' }, '/', { enabled: false, rootDocument: null }),
    null
  );
});

test('Disables single-letter shortcuts during typing, editing, IME composition, modifiers, repeat, or open overlays', () => {
  // Inputs, textareas, selects
  assert.equal(
    shouldIgnoreSingleKeyShortcut(
      { key: 'd', target: { tagName: 'INPUT' } },
      { rootDocument: null }
    ),
    true
  );
  assert.equal(
    shouldIgnoreSingleKeyShortcut(
      { key: 'a', target: { tagName: 'TEXTAREA' } },
      { rootDocument: null }
    ),
    true
  );
  assert.equal(
    shouldIgnoreSingleKeyShortcut(
      { key: 's', target: { tagName: 'SELECT' } },
      { rootDocument: null }
    ),
    true
  );

  // Contenteditable & code/rich-text editors
  assert.equal(
    shouldIgnoreSingleKeyShortcut(
      { key: 'b', target: { tagName: 'DIV', isContentEditable: true } },
      { rootDocument: null }
    ),
    true
  );
  assert.equal(
    shouldIgnoreSingleKeyShortcut(
      {
        key: 'f',
        target: {
          tagName: 'DIV',
          closest: (sel: string) => sel.includes('.cm-editor'),
        },
      },
      { rootDocument: null }
    ),
    true
  );

  // Search open or modal/dropdown open
  assert.equal(
    shouldIgnoreSingleKeyShortcut({ key: 'r' }, { isSearchOpen: true, rootDocument: null }),
    true
  );
  assert.equal(
    shouldIgnoreSingleKeyShortcut(
      { key: 'c' },
      {
        rootDocument: {
          activeElement: null,
          querySelector: (sel: string) => (sel.includes('[role="dialog"]') ? {} : null),
        },
      }
    ),
    true
  );

  // IME composition, repeat, defaultPrevented, modifiers
  assert.equal(
    shouldIgnoreSingleKeyShortcut({ key: 'd', isComposing: true }, { rootDocument: null }),
    true
  );
  assert.equal(
    shouldIgnoreSingleKeyShortcut({ key: 'd', keyCode: 229 }, { rootDocument: null }),
    true
  );
  assert.equal(
    shouldIgnoreSingleKeyShortcut({ key: 'd', repeat: true }, { rootDocument: null }),
    true
  );
  assert.equal(
    shouldIgnoreSingleKeyShortcut({ key: 'd', defaultPrevented: true }, { rootDocument: null }),
    true
  );
  assert.equal(
    shouldIgnoreSingleKeyShortcut({ key: 'f', metaKey: true }, { rootDocument: null }),
    true
  );
  assert.equal(
    shouldIgnoreSingleKeyShortcut({ key: 'b', ctrlKey: true }, { rootDocument: null }),
    true
  );
  assert.equal(
    shouldIgnoreSingleKeyShortcut({ key: 'n', altKey: true }, { rootDocument: null }),
    true
  );
  assert.equal(
    shouldIgnoreSingleKeyShortcut({ key: 'd', shiftKey: true }, { rootDocument: null }),
    true
  );
});
