import type { ComponentType } from 'react';
import { categories } from '@/data/categories';
import type { Topic, TopicMeta, TocHeading } from '@/types/content';
import { slugify } from '@/lib/text';

interface TopicModule {
  default: ComponentType;
  meta: TopicMeta;
}

const topicModules = import.meta.glob<TopicModule>('/src/content/**/*.mdx', { eager: true });
const topicSources = import.meta.glob<string | { default: string }>('/src/content/**/*.mdx', {
  eager: true,
  query: '?raw',
  import: 'default',
});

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

function toPlainText(source: string): string {
  return source
    .replace(/^export\s+const\s+meta[\s\S]*?^\};?/m, ' ')
    .replace(/^import\s.*$/gm, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_`>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function countCodeExamples(source: string): number {
  const fencedCode = source.match(/^```(?!mermaid)[\w-]+/gm)?.length ?? 0;
  const codeBlocks = source.match(/<CodeBlock\b/g)?.length ?? 0;
  return fencedCode + codeBlocks;
}

function extractHeadings(source: string): TocHeading[] {
  const headings: TocHeading[] = [];
  const regex = /^(#{2,3})\s+(.+)$/gm;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(source)) !== null) {
    const level = match[1].length as 2 | 3;
    const rawText = match[2].trim().replace(/`([^`]+)`/g, '$1');
    const id = slugify(rawText);
    headings.push({ id, text: rawText, level });
  }
  return headings;
}

function resolveSource(value: string | { default: string } | undefined): string {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && typeof value.default === 'string') return value.default;
  return '';
}

const loadedTopics: Topic[] = Object.entries(topicModules).flatMap(([path, module]) => {
  const meta: Partial<TopicMeta> | undefined = module.meta;
  if (!isTopicMeta(meta)) {
    console.warn(`The Second Brain: skipped ${path} because its meta export is incomplete or has an unknown category.`);
    return [];
  }
  const source = resolveSource(topicSources[path]);
  return [
    {
      meta,
      Content: module.default,
      plainText: toPlainText(source),
      codeExamples: countCodeExamples(source),
      toc: extractHeadings(source),
    },
  ];
});

export const libraryTopics: Topic[] = loadedTopics.sort(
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
