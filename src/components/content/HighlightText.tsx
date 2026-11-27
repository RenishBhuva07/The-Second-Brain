import type { ReactNode } from 'react';

export type HighlightTone = 'accent' | 'success' | 'warning' | 'danger';

const TONE_CLASS: Record<HighlightTone, string> = {
  accent: 'bg-accent/15',
  success: 'bg-success/20',
  warning: 'bg-warning/25',
  danger: 'bg-danger/20',
};

export interface HighlightTextProps {
  tone?: HighlightTone;
  children: ReactNode;
}

export function HighlightText({ tone = 'accent', children }: HighlightTextProps) {
  return <mark className={`rounded-md px-1.5 py-0.5 text-ink [box-decoration-break:clone] ${TONE_CLASS[tone]}`}>{children}</mark>;
}
