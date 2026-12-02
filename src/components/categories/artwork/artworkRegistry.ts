import { getCategory } from '@/data/categories';
import { DsaBlueprint } from './blueprints/DsaBlueprint';
import { FallbackBlueprint } from './blueprints/FallbackBlueprint';
import { JavaScriptBlueprint } from './blueprints/JavaScriptBlueprint';
import { NodeJsBlueprint } from './blueprints/NodeJsBlueprint';
import { ReactBlueprint } from './blueprints/ReactBlueprint';
import { ReactNativeBlueprint } from './blueprints/ReactNativeBlueprint';
import { SystemDesignBlueprint } from './blueprints/SystemDesignBlueprint';
import { TypeScriptBlueprint } from './blueprints/TypeScriptBlueprint';
import { WebDevBlueprint } from './blueprints/WebDevBlueprint';
import type { CategoryArtworkConfig, DomainBlueprintComponent } from './types';

export const CATEGORY_ARTWORK_REGISTRY: Readonly<Record<string, CategoryArtworkConfig>> = {
  javascript: {
    slug: 'javascript',
    title: 'JavaScript',
    component: JavaScriptBlueprint,
  },
  react: {
    slug: 'react',
    title: 'React.js',
    component: ReactBlueprint,
  },
  'react-native': {
    slug: 'react-native',
    title: 'React Native',
    component: ReactNativeBlueprint,
  },
  nodejs: {
    slug: 'nodejs',
    title: 'Node.js',
    component: NodeJsBlueprint,
  },
  dsa: {
    slug: 'dsa',
    title: 'Data Structures & Algorithms',
    component: DsaBlueprint,
  },
  'system-design': {
    slug: 'system-design',
    title: 'System Design',
    component: SystemDesignBlueprint,
  },
  typescript: {
    slug: 'typescript',
    title: 'TypeScript',
    component: TypeScriptBlueprint,
  },
  'web-development': {
    slug: 'web-development',
    title: 'Web Development',
    component: WebDevBlueprint,
  },
};

export interface ResolvedCategoryArtwork {
  slug: string;
  accent: string;
  isFallback: boolean;
  Component: DomainBlueprintComponent;
}

const DEFAULT_FALLBACK_ACCENT = 'rgb(var(--color-accent))';

/**
 * Resolves the registered Neural Blueprint artwork component and accent color
 * for any category slug, safely falling back for unknown categories.
 */
export function resolveCategoryArtwork(
  slug: string,
  accentOverride?: string
): ResolvedCategoryArtwork {
  const normalizedSlug = slug.trim().toLowerCase();
  const entry = CATEGORY_ARTWORK_REGISTRY[normalizedSlug];
  const categoryMeta = getCategory(normalizedSlug);

  return {
    slug: normalizedSlug || 'unknown',
    accent: accentOverride ?? categoryMeta?.accent ?? DEFAULT_FALLBACK_ACCENT,
    isFallback: !entry,
    Component: entry ? entry.component : FallbackBlueprint,
  };
}
