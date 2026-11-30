import type { ReactNode } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { renderInline } from '@/lib/inlineRenderer';

export interface KeyTakeawaysProps {
  items: string[];
  title?: string;
}

export function KeyTakeaways({ items, title = 'Key takeaways' }: KeyTakeawaysProps) {
  return (
    <section className="my-10 rounded-3xl border border-accent/20 bg-accent/[0.05] p-6 shadow-soft sm:p-7">
      <p className="mb-4 text-xs font-semibold uppercase tracking-[0.14em] text-accent">{title}</p>
      <ul className="space-y-3.5">
        {items.map((item, index) => (
          <li key={index} className="flex gap-3 leading-relaxed text-ink/90">
            <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
            <span>{typeof item === 'string' ? renderInline(item) : item}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export interface QuoteBlockProps {
  children: ReactNode;
  author?: string;
  source?: string;
}

export function QuoteBlock({ children, author, source }: QuoteBlockProps) {
  return (
    <figure className="my-10 rounded-2xl bg-surface-2 px-6 py-6 sm:px-8">
      <div className="text-lg font-medium leading-relaxed text-ink [&>p]:m-0">{children}</div>
      {(author || source) && (
        <figcaption className="mt-4 text-sm text-muted">
          {author && <span className="font-semibold text-ink/80">{author}</span>}
          {author && source && <span aria-hidden="true"> · </span>}
          {source && <span>{source}</span>}
        </figcaption>
      )}
    </figure>
  );
}
