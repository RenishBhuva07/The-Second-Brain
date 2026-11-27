import type { ReactNode } from 'react';

export interface AnnotationProps {
  note: string;
  children: ReactNode;
}

export function Annotation({ note, children }: AnnotationProps) {
  return (
    <span tabIndex={0} className="group relative cursor-help rounded-sm border-b border-dotted border-accent text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent">
      {children}
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-1/2 z-20 mb-2 w-64 -translate-x-1/2 rounded-xl bg-ink px-3.5 py-2.5 text-left text-xs font-normal leading-relaxed text-canvas opacity-0 shadow-lift transition duration-200 group-hover:visible group-hover:opacity-100 group-focus:visible group-focus:opacity-100"
      >
        {note}
      </span>
    </span>
  );
}
