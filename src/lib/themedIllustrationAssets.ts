import {
  createIllustrationRegistry,
  normalizeIllustrationPath,
} from './themedIllustrationRegistry.ts';

// Restricted build-time registration of static project-owned SVG illustrations.
// Vite transforms import.meta.glob(...) at build/dev time into an eager static map.
// The try/catch fallback allows non-Vite test runners (esbuild/Node) to load the module
// without throwing when import.meta.glob is not transformed.
let rawIllustrationModules: Record<string, string> = {};
try {
  rawIllustrationModules = import.meta.glob('../assets/illustrations/**/*.svg', {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>;
} catch {
  rawIllustrationModules = {};
}

export const bundledIllustrations = createIllustrationRegistry(rawIllustrationModules);

export function lookupIllustration(
  src: string,
  registry: ReadonlyMap<string, string> = bundledIllustrations
): string | undefined {
  const normalized = normalizeIllustrationPath(src);
  if (!normalized) return undefined;
  return registry.get(normalized);
}

export function getRegisteredIllustrationPaths(
  registry: ReadonlyMap<string, string> = bundledIllustrations
): string[] {
  return Array.from(registry.keys());
}

export function isThemedIllustration(
  src: string,
  registry: ReadonlyMap<string, string> = bundledIllustrations
): boolean {
  return lookupIllustration(src, registry) !== undefined;
}
