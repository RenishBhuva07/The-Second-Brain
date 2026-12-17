import React, { useId, useRef } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { NeuralActionButton } from '@/components/ui/NeuralActionButton';
import { NeuralModal } from '@/components/ui/NeuralModal';

export interface NeuralConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  subtitle?: string;
  description: React.ReactNode;
  confirmLabel: string;
  confirmVariant?: 'danger' | 'primary';
  cancelLabel?: string;
  loading?: boolean;
  errorMessage?: string | null;
  icon?: React.ReactNode;
}

export function NeuralConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  subtitle,
  description,
  confirmLabel,
  confirmVariant = 'danger',
  cancelLabel = 'Cancel',
  loading = false,
  errorMessage = null,
  icon,
}: NeuralConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);

  return (
    <NeuralModal
      open={open}
      onClose={onClose}
      role="alertdialog"
      ariaLabelledBy={titleId}
      ariaDescribedBy={descId}
      maxWidthClassName="max-w-[460px]"
      initialFocusRef={cancelRef}
      preventClose={loading}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-rose-300/60 bg-rose-500/10 text-rose-600 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-400">
            {icon ?? <AlertTriangle className="h-5 w-5" aria-hidden="true" />}
          </div>
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-bold text-ink sm:text-lg">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 line-clamp-1 text-xs font-medium text-muted">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          aria-label="Close dialog"
          className="rounded-xl p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-50"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Body */}
      <div id={descId} className="space-y-3 px-4 py-4 text-sm leading-relaxed text-muted sm:px-6 sm:py-5">
        {description}

        {errorMessage && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-400">
            {errorMessage}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-surface-2/40 px-4 py-3.5 sm:px-6 sm:py-4">
        <NeuralActionButton
          ref={cancelRef}
          variant="neutral"
          presentation="full"
          disabled={loading}
          onClick={onClose}
        >
          {cancelLabel}
        </NeuralActionButton>

        <NeuralActionButton
          variant={confirmVariant}
          presentation="full"
          loading={loading}
          onClick={onConfirm}
        >
          {confirmLabel}
        </NeuralActionButton>
      </div>
    </NeuralModal>
  );
}
