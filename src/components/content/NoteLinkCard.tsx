import { useContext } from 'react';
import { Link, useInRouterContext } from 'react-router-dom';
import { ArrowUpRight, Link2, Link2Off } from 'lucide-react';
import { NotesContext } from '../../context/NotesContext.tsx';
import { NoteRenderContext } from './NoteRenderContext.tsx';
import { getCategory } from '../../data/categories.ts';

export interface NoteLinkCardProps {
  targetNoteId: string;
  label?: string;
}

export function NoteLinkCard({ targetNoteId, label }: NoteLinkCardProps) {
  const notesCtx = useContext(NotesContext);
  const { currentNoteId, isPreview } = useContext(NoteRenderContext);
  const inRouter = useInRouterContext();

  const cleanTargetId = typeof targetNoteId === 'string' ? targetNoteId.trim() : '';
  const customLabel = typeof label === 'string' ? label.trim() : '';

  // Self-linking guard
  if (currentNoteId && cleanTargetId && cleanTargetId === currentNoteId) {
    return (
      <div
        role="note"
        className="my-5 flex items-center gap-3.5 rounded-2xl border border-dashed border-amber-500/35 bg-amber-500/[0.06] px-4 py-3.5 text-sm"
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
          <Link2Off className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-600 dark:text-amber-400">
            Neural Link · Self-reference ignored
          </p>
          <p className="mt-0.5 text-xs text-muted">
            A note cannot link to itself. Select a different target note.
          </p>
        </div>
      </div>
    );
  }

  const targetNote = cleanTargetId ? notesCtx?.getNoteById(cleanTargetId) : undefined;

  // Graceful fallback for deleted, hidden (tombstoned), or unavailable notes
  if (!targetNote) {
    return (
      <div
        role="note"
        className="my-5 flex items-center gap-3.5 rounded-2xl border border-dashed border-line bg-surface-2/40 px-4 py-3.5"
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted">
          <Link2Off className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
            Neural Link · Unavailable
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold text-ink/75">
            {customLabel || 'Connected note unavailable'}
          </p>
          <p className="mt-0.5 text-xs text-muted">
            This linked note was deleted, hidden, or is currently unavailable.
          </p>
        </div>
      </div>
    );
  }

  const category = getCategory(targetNote.meta.category);
  const displayTitle = customLabel || targetNote.meta.title;
  const displayDescription = targetNote.meta.description || 'Open connected note to explore in depth.';
  const targetPath = `/notes/${targetNote.meta.slug}`;

  const cardInner = (
    <>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/12 text-accent transition-colors duration-200 group-hover:bg-accent group-hover:text-white">
        <Link2 className="h-4 w-4" aria-hidden="true" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent">
            Neural Link · Explore in Depth
          </span>
          {category && (
            <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[10px] font-medium text-muted">
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: category.accent }}
                aria-hidden="true"
              />
              {category.title}
            </span>
          )}
        </div>

        <p className="mt-1 truncate text-sm font-semibold text-ink transition-colors duration-200 group-hover:text-accent sm:text-[15px]">
          {displayTitle}
        </p>

        <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted sm:text-[13px]">
          {displayDescription}
        </p>
      </div>

      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition-all duration-200 group-hover:bg-accent/10 group-hover:text-accent">
        <ArrowUpRight
          className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
          aria-hidden="true"
        />
      </div>
    </>
  );

  const cardClassName =
    'neural-link-card group my-5 flex items-center gap-3.5 rounded-2xl border border-accent/25 bg-gradient-to-br from-accent/[0.05] via-surface to-surface p-4 shadow-soft transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/55 hover:shadow-lift sm:gap-4 sm:px-5 sm:py-4';

  if (isPreview) {
    return (
      <div
        className={`${cardClassName} cursor-default`}
        title={`Links to "${targetNote.meta.title}" (save note to navigate)`}
      >
        {cardInner}
      </div>
    );
  }

  if (inRouter) {
    return (
      <Link to={targetPath} className={cardClassName} aria-label={`Open connected note: ${displayTitle}`}>
        {cardInner}
      </Link>
    );
  }

  return (
    <a href={targetPath} className={cardClassName} aria-label={`Open connected note: ${displayTitle}`}>
      {cardInner}
    </a>
  );
}
