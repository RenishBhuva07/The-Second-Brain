import { Link } from 'react-router-dom';
import { ArrowUpRight, Link2 } from 'lucide-react';
import { getCategory } from '@/data/categories';
import { SUPPLEMENTAL_SECTION_IDS } from '@/lib/text';
import type { Note } from '@/types/content';

export interface LinkedFromSectionProps {
  backlinks: Note[];
  showDivider?: boolean;
}

export function LinkedFromSection({ backlinks, showDivider = false }: LinkedFromSectionProps) {
  if (!backlinks || backlinks.length === 0) {
    return null;
  }

  return (
    <section
      id={SUPPLEMENTAL_SECTION_IDS.neuralLinks}
      aria-label="Neural Links"
      data-testid="linked-from-section"
      className={`scroll-mt-24 ${showDivider ? 'mt-4 border-t border-line pt-4' : 'mt-8'}`}
    >
      <div className="mb-4 flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-accent/12 text-accent">
          <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
        <h2 className="text-base font-bold tracking-tight text-ink sm:text-lg">
          Neural Links
        </h2>
        <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted">
          {backlinks.length}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
        {backlinks.map((sourceNote) => {
          const category = getCategory(sourceNote.meta.category);
          return (
            <Link
              key={sourceNote.id}
              to={`/notes/${sourceNote.meta.slug}`}
              className="group flex min-w-0 w-full items-start justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 shadow-soft transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/45 hover:shadow-lift"
            >
              <div className="min-w-0 flex-1">
                {category && (
                  <span className="inline-flex max-w-full flex-wrap items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: category.accent }}
                      aria-hidden="true"
                    />
                    <span className="break-words">{category.title}</span>
                  </span>
                )}
                <p className="mt-0.5 break-words text-sm font-semibold leading-snug text-ink transition-colors group-hover:text-accent sm:truncate">
                  {sourceNote.meta.title}
                </p>
                {sourceNote.meta.description && (
                  <p className="mt-0.5 break-words text-xs leading-relaxed text-muted sm:truncate">
                    {sourceNote.meta.description}
                  </p>
                )}
              </div>
              <ArrowUpRight
                className="mt-1 h-4 w-4 shrink-0 text-muted transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent"
                aria-hidden="true"
              />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
