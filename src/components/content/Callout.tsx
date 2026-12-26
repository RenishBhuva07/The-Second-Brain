import type { ReactNode } from 'react';
import { AlertTriangle, Brain, CheckCircle2, Info, Lightbulb, Star, XCircle, type LucideIcon } from 'lucide-react';

export type CalloutType =
  | 'info'
  | 'success'
  | 'warning'
  | 'danger'
  | 'insight'
  | 'important'
  | 'remember'
  | 'tip';

interface CalloutStyle {
  label: string;
  icon: LucideIcon;
  container: string;
  iconTone: string;
}

const CALLOUT_STYLES: Record<CalloutType, CalloutStyle> = {
  info: {
    label: 'Note',
    icon: Info,
    container: 'border-accent/25 bg-accent/[0.06]',
    iconTone: 'bg-accent/15 text-accent',
  },
  success: {
    label: 'Good to know',
    icon: CheckCircle2,
    container: 'border-success/30 bg-success/[0.07]',
    iconTone: 'bg-success/15 text-success',
  },
  warning: {
    label: 'Watch out',
    icon: AlertTriangle,
    container: 'border-warning/35 bg-warning/[0.08]',
    iconTone: 'bg-warning/20 text-warning',
  },
  danger: {
    label: 'Common pitfall',
    icon: XCircle,
    container: 'border-danger/35 bg-danger/[0.07]',
    iconTone: 'bg-danger/15 text-danger',
  },
  insight: {
    label: 'Insight',
    icon: Lightbulb,
    container: 'border-[#3BA7D9]/30 bg-[#3BA7D9]/[0.07]',
    iconTone: 'bg-[#3BA7D9]/15 text-[#3BA7D9]',
  },
  important: {
    label: 'Important',
    icon: Star,
    container: 'border-accent/40 bg-accent/[0.1]',
    iconTone: 'bg-accent text-white',
  },
  remember: {
    label: 'Remember',
    icon: Brain,
    container: 'border-success/30 bg-surface',
    iconTone: 'bg-success/15 text-success',
  },
  tip: {
    label: 'Tip',
    icon: Lightbulb,
    container: 'border-amber-500/35 bg-amber-500/[0.08]',
    iconTone: 'bg-amber-500/20 text-amber-600 dark:text-amber-400',
  },
};

export interface CalloutProps {
  type?: CalloutType;
  title?: ReactNode;
  children: ReactNode;
}

export function Callout({ type = 'info', title, children }: CalloutProps) {
  const style = (type && CALLOUT_STYLES[type as CalloutType]) || CALLOUT_STYLES.info;
  const Icon = style.icon;
  return (
    <aside
      role="note"
      className={`my-8 flex gap-4 rounded-2xl border p-5 shadow-soft ${style.container}`}
    >
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${style.iconTone}`}>
        <Icon className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="mb-1 text-sm font-semibold text-ink">{title ?? style.label}</p>
        <div className="space-y-2.5 text-[0.95rem] leading-relaxed text-ink/90 [&>p]:my-0 [&>ul]:my-0 [&>ol]:my-0">{children}</div>
      </div>
    </aside>
  );
}
