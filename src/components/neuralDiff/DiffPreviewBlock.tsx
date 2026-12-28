import type { ReactNode } from 'react';
import type { PreviewBlockDiffStatus } from '../../lib/neuralDiff/previewDiffMapper.tsx';

export interface DiffPreviewBlockProps {
  status: PreviewBlockDiffStatus;
  changeGroupId?: number | null;
  sourceBlockId?: string;
  sourceLineStart?: number;
  sourceLineEnd?: number;
  children: ReactNode;
  className?: string;
}

/**
 * Non-destructive wrapper for rendered Live Preview blocks when Neural Diff is active.
 * Renders children completely unwrapped when status === 'unchanged'.
 */
export function DiffPreviewBlock({
  status,
  changeGroupId = null,
  sourceBlockId,
  sourceLineStart,
  sourceLineEnd,
  children,
  className = '',
}: DiffPreviewBlockProps) {
  if (status === 'unchanged') {
    return <>{children}</>;
  }

  return (
    <div
      data-nd-status={status}
      data-nd-change-group={changeGroupId ?? undefined}
      data-nf-block-id={sourceBlockId}
      data-nf-line-start={sourceLineStart}
      data-nf-line-end={sourceLineEnd}
      aria-label={status === 'added' ? 'Added content' : 'Modified content'}
      className={`nd-preview-block ${className}`}
    >
      <span className="sr-only">
        {status === 'added' ? 'Added in draft: ' : 'Modified in draft: '}
      </span>
      {children}
    </div>
  );
}
