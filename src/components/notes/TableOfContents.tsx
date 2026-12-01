import { useEffect, useMemo, useState } from 'react';
import { ListTree } from 'lucide-react';
import { textOf, slugify } from '@/lib/text';
import type { ReactNode } from 'react';

export interface TocItem {
  id: string;
  text: string;
  level: 2 | 3;
}

export function useTableOfContents(content: ReactNode): TocItem[] {
  return useMemo(() => {
    const items: TocItem[] = [];

    function walk(node: ReactNode) {
      if (node === null || node === undefined || typeof node === 'boolean') return;
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (typeof node === 'object' && 'props' in (node as object)) {
        const element = node as { type: unknown; props?: { children?: ReactNode } };
        if (element.type === 'h2' || element.type === 'h3') {
          const text = textOf(element.props?.children);
          if (text) items.push({ id: slugify(text), text, level: element.type === 'h2' ? 2 : 3 });
        }
        walk(element.props?.children);
      }
    }

    walk(content);
    return items;
  }, [content]);
}

export function useActiveHeading(ids: string[]): string {
  const [activeId, setActiveId] = useState('');
  const idsKey = ids.join('|');

  useEffect(() => {
    if (!idsKey) return;
    const currentIds = idsKey.split('|').filter(Boolean);
    const headings = currentIds
      .map((id) => document.getElementById(id))
      .filter((element): element is HTMLElement => element !== null);
    if (headings.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActiveId(visible[0].target.id);
      },
      { rootMargin: '-20% 0% -70% 0%' },
    );

    headings.forEach((heading) => observer.observe(heading));
    return () => observer.disconnect();
  }, [idsKey]);

  return activeId;
}

export function TableOfContents({ items, activeId }: { items: TocItem[]; activeId: string }) {
  if (items.length === 0) return null;
  return (
    <nav aria-label="Table of contents">
      <p className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted">
        <ListTree className="h-4 w-4" aria-hidden="true" />
        On this page
      </p>
      <ul className="space-y-1 border-l border-line">
        {items.map((item) => {
          const isActive = item.id === activeId;
          return (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    window.dispatchEvent(
                      new CustomEvent('second-brain:reveal-heading', { detail: { id: item.id } })
                    );
                  }
                }}
                aria-current={isActive ? 'location' : undefined}
                className={`-ml-px block border-l-2 py-1.5 text-sm leading-snug transition-colors ${
                  item.level === 3 ? 'pl-8' : 'pl-4'
                } ${
                  isActive
                    ? 'border-accent font-medium text-accent'
                    : 'border-transparent text-muted hover:border-line hover:text-ink'
                }`}
              >
                {item.text}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
