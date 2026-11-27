import type { ReactNode } from 'react';

export interface StepItem {
  title: string;
  description?: ReactNode;
}

export interface StepListProps {
  steps: StepItem[];
}

export function StepList({ steps }: StepListProps) {
  return (
    <ol className="my-8 space-y-0">
      {steps.map((step, index) => {
        const isLast = index === steps.length - 1;
        return (
          <li key={step.title} className="relative flex gap-5 pb-8 last:pb-0">
            {!isLast && <span aria-hidden="true" className="absolute left-[1.1rem] top-9 bottom-0 w-px bg-line" />}
            <span className="relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-white shadow-soft">
              {index + 1}
            </span>
            <div className="min-w-0 pt-1">
              <p className="font-semibold text-ink">{step.title}</p>
              {step.description && <div className="mt-1 leading-relaxed text-muted">{step.description}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
