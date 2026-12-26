import type { ComponentType } from 'react';
import { categories } from '../data/categories.ts';
import type { Topic, TopicMeta, NoteMeta } from '../types/content.ts';
import { countCodeExamples, extractHeadings, toPlainText } from './noteUtils.ts';
import { slugToUUID } from './uuid.ts';
import { logDiagnostic } from './diagnosticLogger.ts';

interface TopicModule {
  default: ComponentType;
  meta: TopicMeta;
}

let topicModules: Record<string, TopicModule> = {};
let topicSources: Record<string, string | { default: string }> = {};

// Production exclusion: in production, raw MDX notes are not bundled into public static JS chunks.
// Canonical notes are securely fetched from Supabase post-authentication.
// All original MDX files in src/content/ are preserved for local development, scripts, and tests.
const isProd = typeof import.meta !== 'undefined' && import.meta.env?.PROD;

if (!isProd) {
  try {
    topicModules = import.meta.glob<TopicModule>('/src/content/**/*.mdx', { eager: true });
    topicSources = import.meta.glob<string | { default: string }>('/src/content/**/*.mdx', {
      eager: true,
      query: '?raw',
      import: 'default',
    });
  } catch {
    // Non-Vite / Node test environment fallback
  }
}

const categoryOrder = new Map(categories.map((category, index) => [category.slug, index]));

function isTopicMeta(meta: Partial<TopicMeta> | undefined): meta is TopicMeta {
  return (
    !!meta &&
    typeof meta.slug === 'string' &&
    typeof meta.title === 'string' &&
    typeof meta.description === 'string' &&
    typeof meta.category === 'string' &&
    categoryOrder.has(meta.category) &&
    Array.isArray(meta.tags) &&
    typeof meta.readingTime === 'number' &&
    typeof meta.createdAt === 'string' &&
    typeof meta.updatedAt === 'string'
  );
}

function resolveSource(value: string | { default: string } | undefined): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && typeof value.default === 'string') return value.default;
  return '';
}

const loadedTopics: Topic[] = Object.entries(topicModules).flatMap(([path, module]) => {
  const meta: Partial<TopicMeta> | undefined = module.meta;
  if (!isTopicMeta(meta)) {
    logDiagnostic('warn', 'CONTENT_META_INCOMPLETE', 'Skipped local content module with incomplete metadata.', {
      meta: { resourceType: 'content_registry', operation: 'hydrate' },
      devOnly: true,
    });
    return [];
  }
  const source = resolveSource(topicSources[path]);
  const id = slugToUUID(meta.slug);
  const noteMeta: NoteMeta = {
    ...meta,
    id,
    source: 'builtin',
  };
  return [
    {
      id,
      meta: noteMeta,
      Content: module.default,
      content: source,
      plainText: toPlainText(source),
      codeExamples: countCodeExamples(source),
      toc: extractHeadings(source),
    },
  ];
});

function loadNodeMdxTopics(): Topic[] {
  try {
    const proc = (globalThis as unknown as { process?: { getBuiltinModule?: (name: string) => unknown } }).process;
    if (typeof proc?.getBuiltinModule !== 'function') return [];
    const fs = proc.getBuiltinModule('node:fs') as {
      readdirSync: (dir: string, opts: { recursive: boolean }) => string[];
      readFileSync: (path: string, enc: string) => string;
    };
    const path = proc.getBuiltinModule('node:path') as {
      resolve: (...args: string[]) => string;
      join: (...args: string[]) => string;
    };
    if (!fs?.readdirSync || !path?.resolve) return [];

    const contentDir = path.resolve('src/content');
    const files = fs.readdirSync(contentDir, { recursive: true }).filter((f) => f.endsWith('.mdx'));
    const topics: Topic[] = [];

    for (const relPath of files) {
      const fullPath = path.join(contentDir, relPath);
      const raw = fs.readFileSync(fullPath, 'utf8');
      const metaMatch = raw.match(/export\s+const\s+meta\s*=\s*(\{[\s\S]*?\n\};)/);
      if (!metaMatch) continue;

      const metaObj = new Function('return ' + metaMatch[1].replace(/;$/, ''))() as Partial<TopicMeta>;
      if (!isTopicMeta(metaObj)) continue;

      const id = slugToUUID(metaObj.slug);
      const noteMeta: NoteMeta = {
        ...metaObj,
        id,
        source: 'builtin',
      };

      topics.push({
        id,
        meta: noteMeta,
        Content: undefined as unknown as ComponentType,
        content: raw,
        plainText: toPlainText(raw),
        codeExamples: countCodeExamples(raw),
        toc: extractHeadings(raw),
      });
    }

    return topics;
  } catch {
    return [];
  }
}

const topicsSource = loadedTopics.length > 0 ? loadedTopics : loadNodeMdxTopics();

export const libraryTopics: Topic[] = topicsSource.sort(
  (a, b) =>
    (categoryOrder.get(a.meta.category) ?? 0) - (categoryOrder.get(b.meta.category) ?? 0) ||
    (a.meta.order ?? 0) - (b.meta.order ?? 0) ||
    a.meta.title.localeCompare(b.meta.title),
);

export function getTopic(slug: string): Topic | undefined {
  return libraryTopics.find((topic) => topic.meta.slug === slug);
}

export function getTopicsForCategory(categorySlug: string): Topic[] {
  return libraryTopics.filter((topic) => topic.meta.category === categorySlug);
}

export function getCategoryStats(categorySlug: string) {
  const topics = getTopicsForCategory(categorySlug);
  return {
    topicsCount: topics.length,
    totalReadingTime: topics.reduce((acc, t) => acc + (t.meta.readingTime || 0), 0),
    codeExamples: topics.reduce((acc, t) => acc + (t.codeExamples || 0), 0),
  };
}

export function getAdjacentTopics(slug: string): { previous?: Topic; next?: Topic } {
  const index = libraryTopics.findIndex((topic) => topic.meta.slug === slug);
  return {
    previous: index > 0 ? libraryTopics[index - 1] : undefined,
    next: index >= 0 && index < libraryTopics.length - 1 ? libraryTopics[index + 1] : undefined,
  };
}

export function getRecentlyAddedTopics(limit: number): Topic[] {
  return [...libraryTopics]
    .sort((a, b) => b.meta.createdAt.localeCompare(a.meta.createdAt))
    .slice(0, limit);
}

export const libraryStats = {
  topics: libraryTopics.length,
  categories: categories.length,
  codeExamples: libraryTopics.reduce((total, topic) => total + topic.codeExamples, 0),
};
