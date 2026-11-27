import type { ReactNode } from 'react';
import { Sparkles } from 'lucide-react';

export interface ConceptCardProps {
  term: string;
  children: ReactNode;
  example?: string;
}

export function ConceptCard({ term, children, example }: ConceptCardProps) {
  return (
    <article className="my-8 rounded-2xl border border-line bg-surface p-6 shadow-soft transition duration-300 hover:-translate-y-0.5 hover:shadow-lift">
      <div className="flex items-start gap-4">
        <div className="shrink-0 rounded-xl bg-accent/12 p-2.5 text-accent">
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent">Concept</p>
          <p className="mt-1 text-lg font-semibold text-ink">{term}</p>
          <div className="mt-2 leading-relaxed text-muted [&>p]:m-0">{children}</div>
          {example && (
            <p className="mt-4 overflow-x-auto rounded-xl bg-surface-2 px-4 py-3 font-mono text-sm text-ink/90">{example}</p>
          )}
        </div>
      </div>
    </article>
  );
}
