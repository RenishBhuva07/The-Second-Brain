import { isValidElement, type ReactNode } from 'react';

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export const SUPPLEMENTAL_SECTION_IDS = {
  neuralChallenges: 'neural-challenges',
  neuralLinks: 'neural-links',
} as const;

const RESERVED_CONTENT_HEADING_IDS = new Set<string>([
  SUPPLEMENTAL_SECTION_IDS.neuralChallenges,
  SUPPLEMENTAL_SECTION_IDS.neuralLinks,
]);

/**
 * Ensures Markdown/JSONB-generated heading IDs never collide with reserved
 * supplemental section anchors (`#neural-challenges`, `#neural-links`).
 */
export function resolveContentHeadingId(id: string): string {
  return RESERVED_CONTENT_HEADING_IDS.has(id) ? `${id}-heading` : id;
}

/**
 * Generates deterministic, unique heading anchor IDs across an entire note (including all tabs).
 */
export function createHeadingIdGenerator(): (text: string) => string {
  const counts = new Map<string, number>();
  const used = new Set<string>(RESERVED_CONTENT_HEADING_IDS);
  return (text: string): string => {
    const rawBase = slugify(text) || 'section';
    const base = resolveContentHeadingId(rawBase);
    let count = (counts.get(base) ?? 0) + 1;
    let candidate = count === 1 ? base : `${base}-${count}`;
    while (used.has(candidate)) {
      count++;
      candidate = `${base}-${count}`;
    }
    counts.set(base, count);
    used.add(candidate);
    return candidate;
  };
}
