import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');
const require = createRequire(import.meta.url);

function bundleSettingsAndLogo(): Record<string, unknown> {
  const esbuildBin = path.join(ROOT, 'node_modules', '.bin', 'esbuild');
  const entrySource = `
    export {
      SettingsProvider,
      useSettings,
      DEFAULT_SETTINGS,
      COLOR_SCHEME_OPTIONS,
    } from '@/context/SettingsContext';
    export { BrandLogo } from '@/components/ui/BrandLogo';
  `;
  const compiled = execFileSync(
    esbuildBin,
    [
      '--bundle',
      '--loader=ts',
      '--platform=node',
      '--format=cjs',
      '--external:react',
      '--external:react-dom',
      '--jsx=automatic',
      '--alias:@=' + SRC_DIR,
    ],
    { input: entrySource, encoding: 'utf8' },
  );

  const mod = { exports: {} as Record<string, unknown> };
  const fn = vm.runInThisContext(`(function(exports, require, module) {\n${compiled}\n})`);
  fn(mod.exports, require, mod);
  return mod.exports;
}

function installMockStorage(rawSettings: string | null) {
  const store = new Map<string, string>();
  if (rawSettings !== null) {
    store.set('second-brain.settings', rawSettings);
  }

  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevLocalStorage = (globalThis as Record<string, unknown>).localStorage;

  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };

  (globalThis as Record<string, unknown>).localStorage = mockStorage;
  (globalThis as Record<string, unknown>).window = {
    localStorage: mockStorage,
    matchMedia: () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  };

  return () => {
    if (prevWindow === undefined) delete (globalThis as Record<string, unknown>).window;
    else (globalThis as Record<string, unknown>).window = prevWindow;

    if (prevLocalStorage === undefined) delete (globalThis as Record<string, unknown>).localStorage;
    else (globalThis as Record<string, unknown>).localStorage = prevLocalStorage;
  };
}

function runPreReactScript(rawSettings: string | null, prefersDark = false) {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const scriptMatch = html.match(/<script>\s*([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, 'index.html must contain the synchronous pre-React initialization script');

  const classes = new Set<string>();
  const attrs = new Map<string, string>();

  const sandbox = {
    localStorage: {
      getItem: (key: string) => (key === 'second-brain.settings' ? rawSettings : null),
    },
    window: {
      matchMedia: () => ({ matches: prefersDark }),
    },
    document: {
      documentElement: {
        classList: {
          add: (cls: string) => classes.add(cls),
        },
        setAttribute: (name: string, val: string) => attrs.set(name, val),
      },
    },
  };

  vm.runInNewContext(scriptMatch[1], sandbox);
  return {
    scheme: attrs.get('data-scheme'),
    isDark: classes.has('dark'),
  };
}

test('DEFAULT_SETTINGS uses arctic colorScheme while preserving appearance mode and Classic option', () => {
  const settingsMod = bundleSettingsAndLogo();
  const defaults = settingsMod.DEFAULT_SETTINGS as {
    theme: string;
    colorScheme: string;
    fontSize: string;
    readingWidth: string;
    codeSize: string;
  };
  const options = settingsMod.COLOR_SCHEME_OPTIONS as readonly string[];

  assert.equal(defaults.colorScheme, 'arctic');
  assert.equal(defaults.theme, 'light');
  assert.deepEqual([...options], ['classic', 'arctic']);
});

test('SettingsProvider & BrandLogo default to Arctic Rebel and preserve persisted Classic/Arctic preferences', () => {
  const settingsMod = bundleSettingsAndLogo();
  const SettingsProvider = settingsMod.SettingsProvider as React.ComponentType<{ children: React.ReactNode }>;
  const useSettings = settingsMod.useSettings as () => { settings: { colorScheme: string; theme: string } };
  const BrandLogo = settingsMod.BrandLogo as React.ComponentType<{ transparent?: boolean }>;

  function Probe() {
    const { settings } = useSettings();
    return React.createElement(
      'div',
      { 'data-scheme': settings.colorScheme, 'data-theme': settings.theme },
      React.createElement(BrandLogo, null),
      React.createElement(BrandLogo, { transparent: true }),
    );
  }

  // 1. Fresh context (no persisted settings) -> Arctic Rebel
  let restore = installMockStorage(null);
  try {
    const html = renderToStaticMarkup(React.createElement(SettingsProvider, null, React.createElement(Probe)));
    assert.match(html, /data-scheme="arctic"/);
    assert.match(html, /src="\/logo-arctic\.png"/);
    assert.match(html, /src="\/logo-arctic-transparent\.png"/);
  } finally {
    restore();
  }

  // 2. Missing colorScheme property -> Arctic Rebel
  restore = installMockStorage(JSON.stringify({ theme: 'dark' }));
  try {
    const html = renderToStaticMarkup(React.createElement(SettingsProvider, null, React.createElement(Probe)));
    assert.match(html, /data-scheme="arctic"/);
    assert.match(html, /data-theme="dark"/);
    assert.match(html, /src="\/logo-arctic\.png"/);
  } finally {
    restore();
  }

  // 3. Invalid colorScheme value -> Arctic Rebel fallback
  restore = installMockStorage(JSON.stringify({ colorScheme: 'unknown-scheme' }));
  try {
    const html = renderToStaticMarkup(React.createElement(SettingsProvider, null, React.createElement(Probe)));
    assert.match(html, /data-scheme="arctic"/);
    assert.match(html, /src="\/logo-arctic\.png"/);
  } finally {
    restore();
  }

  // 4. Existing persisted Classic preference -> Preserved as Classic
  restore = installMockStorage(JSON.stringify({ colorScheme: 'classic', theme: 'light' }));
  try {
    const html = renderToStaticMarkup(React.createElement(SettingsProvider, null, React.createElement(Probe)));
    assert.match(html, /data-scheme="classic"/);
    assert.match(html, /src="\/logo-classic\.png"/);
    assert.match(html, /src="\/logo-classic-transparent\.png"/);
  } finally {
    restore();
  }

  // 5. Existing persisted Arctic preference -> Preserved as Arctic Rebel
  restore = installMockStorage(JSON.stringify({ colorScheme: 'arctic', theme: 'dark' }));
  try {
    const html = renderToStaticMarkup(React.createElement(SettingsProvider, null, React.createElement(Probe)));
    assert.match(html, /data-scheme="arctic"/);
    assert.match(html, /data-theme="dark"/);
    assert.match(html, /src="\/logo-arctic\.png"/);
  } finally {
    restore();
  }
});

test('index.html pre-React initialization agrees with SettingsContext across all storage states', () => {
  assert.deepEqual(runPreReactScript(null, false), { scheme: 'arctic', isDark: false });
  assert.deepEqual(runPreReactScript(JSON.stringify({ theme: 'dark' }), false), { scheme: 'arctic', isDark: true });
  assert.deepEqual(runPreReactScript(JSON.stringify({ colorScheme: 'invalid', theme: 'system' }), true), {
    scheme: 'arctic',
    isDark: true,
  });
  assert.deepEqual(runPreReactScript('{malformed-json', false), { scheme: 'arctic', isDark: false });
  assert.deepEqual(runPreReactScript(JSON.stringify({ colorScheme: 'classic', theme: 'light' }), false), {
    scheme: 'classic',
    isDark: false,
  });
  assert.deepEqual(runPreReactScript(JSON.stringify({ colorScheme: 'classic', theme: 'dark' }), false), {
    scheme: 'classic',
    isDark: true,
  });
  assert.deepEqual(runPreReactScript(JSON.stringify({ colorScheme: 'arctic', theme: 'system' }), true), {
    scheme: 'arctic',
    isDark: true,
  });
});

test('src/index.css preserves all four theme definitions (Classic Light/Dark and Arctic Light/Dark)', () => {
  const css = fs.readFileSync(path.join(SRC_DIR, 'index.css'), 'utf8');
  assert.match(css, /:root\s*\{[\s\S]*?--color-accent:\s*128 103 245;/);
  assert.match(css, /\.dark\s*\{[\s\S]*?--color-accent:\s*161 138 255;/);
  assert.match(css, /\[data-scheme="arctic"\]\s*\{[\s\S]*?--color-accent:\s*228 0 43;/);
  assert.match(css, /\[data-scheme="arctic"\]\.dark\s*\{[\s\S]*?--color-accent:\s*244 63 88;/);
});
