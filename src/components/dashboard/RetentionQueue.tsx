import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Brain,
  CalendarCheck,
  Check,
  Clock,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { useNotes } from '@/context/NotesContext';
import { getCategory } from '@/data/categories';
import type { DueRevisionItem } from '@/types/revision';
import { RevisionBadge } from '@/components/ui/RevisionBadge';

interface RetentionQueueProps {
  dueItems: DueRevisionItem[];
  onMarkRevised: (slug: string) => Promise<unknown>;
}

export function RetentionQueue({ dueItems, onMarkRevised }: RetentionQueueProps) {
  const { getNoteBySlug } = useNotes();
  const [loadingSlug, setLoadingSlug] = useState<string | null>(null);
  const [successSlug, setSuccessSlug] = useState<string | null>(null);

  const handleRevise = async (slug: string, e: React.MouseEvent) => {
    e.preventDefault();
    if (loadingSlug) return;
    setLoadingSlug(slug);
    try {
      await onMarkRevised(slug);
      setSuccessSlug(slug);
      setTimeout(() => setSuccessSlug(null), 3000);
    } finally {
      setLoadingSlug(null);
    }
  };

  const actionableItems = dueItems.filter(
    (item) => item.urgency === 'overdue' || item.urgency === 'due_today'
  );
  const displayItems = actionableItems.length > 0 ? actionableItems : dueItems.slice(0, 4);

  return (
    <div className="rounded-3xl border border-line bg-surface p-6 shadow-soft sm:p-7">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <Brain className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="font-bold text-ink">Revision Queue</h3>
            <p className="text-xs text-muted">Revision prompts to solidify retention</p>
          </div>
        </div>

        {actionableItems.length > 0 && (
          <span className="inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-semibold leading-none tabular-nums text-amber-600 dark:text-amber-400">
            {actionableItems.length} due
          </span>
        )}
      </div>

      {displayItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface-2/40 px-5 py-8 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500">
            <Sparkles className="h-5 w-5" />
          </div>
          <p className="font-semibold text-ink text-sm">Retention in top shape!</p>
          <p className="mt-1 text-xs text-muted max-w-xs mx-auto">
            You have no pending revisions due today. Keep reading notes to build your revision queue.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayItems.map((item) => {
            const topic = getNoteBySlug(item.topicSlug);
            if (!topic) return null;
            const category = getCategory(topic.meta.category);
            const isRevising = loadingSlug === item.topicSlug;
            const isSuccess = successSlug === item.topicSlug;

            return (
              <div
                key={item.topicSlug}
                className="group relative flex flex-col justify-between gap-2.5 rounded-2xl border border-line bg-surface p-4 transition-all duration-200 hover:border-accent/40 hover:shadow-soft"
              >
                {/* Top Row: Category Identity & Revision Count Badge */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: category?.accent ?? '#8067F5' }}
                    />
                    <span className="text-xs font-medium text-muted truncate">
                      {category?.title}
                    </span>
                  </div>

                  {item.revisionCount > 0 && (
                    <RevisionBadge count={item.revisionCount} size="xs" />
                  )}
                </div>

                {/* Main Topic Title - Multi-line readability */}
                <Link
                  to={`/notes/${item.topicSlug}`}
                  className="font-semibold text-sm text-ink leading-snug transition-colors group-hover:text-accent line-clamp-2"
                >
                  {topic.meta.title}
                </Link>

                {/* Bottom Row: Urgency Status Badge & Quick Action */}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-line/40">
                  <div className="flex items-center gap-1.5">
                    {item.urgency === 'overdue' && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        <AlertCircle className="h-3 w-3" />
                        {item.daysOverdue}d overdue
                      </span>
                    )}
                    {item.urgency === 'due_today' && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        <CalendarCheck className="h-3 w-3" />
                        Due today
                      </span>
                    )}
                    {item.urgency === 'upcoming' && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        <Clock className="h-3 w-3" />
                        In {Math.abs(item.daysOverdue)}d
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={(e) => handleRevise(item.topicSlug, e)}
                    disabled={isRevising}
                    title="Mark as Revised"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink transition hover:border-accent hover:text-accent active:scale-95 disabled:opacity-50"
                  >
                    {isRevising ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
                    ) : isSuccess ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                    ) : (
                      <Brain className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                    )}
                    <span>{isSuccess ? 'Revised!' : 'Mark as Revised'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
