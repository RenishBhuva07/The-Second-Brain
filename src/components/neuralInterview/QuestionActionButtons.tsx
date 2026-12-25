import { Pencil, Trash2 } from 'lucide-react';

export interface QuestionActionButtonsProps {
  questionLabel: string;
  onEdit: () => void;
  onDelete: () => void;
}

export function QuestionActionButtons({
  questionLabel,
  onEdit,
  onDelete,
}: QuestionActionButtonsProps) {
  return (
    <div
      className="flex shrink-0 items-center gap-1.5"
      data-testid="question-action-buttons"
    >
      <button
        type="button"
        title="Edit Question"
        aria-label={`Edit question: ${questionLabel}`}
        data-testid="question-action-edit"
        onClick={(e) => {
          e.stopPropagation();
          onEdit();
        }}
        className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-muted shadow-soft transition-all duration-150 hover:border-accent/45 hover:bg-accent/10 hover:text-accent active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <span aria-hidden="true" className="absolute -inset-1 rounded-lg" />
        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <button
        type="button"
        title="Delete Question"
        aria-label={`Delete question: ${questionLabel}`}
        data-testid="question-action-delete"
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-danger/25 bg-danger/[0.06] text-danger/85 shadow-soft transition-all duration-150 hover:border-danger/50 hover:bg-danger/15 hover:text-danger active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger/60"
      >
        <span aria-hidden="true" className="absolute -inset-1 rounded-lg" />
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
