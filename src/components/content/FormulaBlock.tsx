import katex from 'katex';
import 'katex/dist/katex.min.css';

export interface FormulaBlockProps {
  tex: string;
  inline?: boolean;
  caption?: string;
}

export function FormulaBlock({ tex, inline = false, caption }: FormulaBlockProps) {
  const html = katex.renderToString(tex, { displayMode: !inline, throwOnError: false });

  if (inline) {
    return <span className="brain-formula whitespace-nowrap" dangerouslySetInnerHTML={{ __html: html }} />;
  }

  return (
    <figure className="my-8 rounded-2xl border border-line bg-surface px-5 py-6 shadow-soft">
      <div className="scrollbar-thin overflow-x-auto text-center text-ink" dangerouslySetInnerHTML={{ __html: html }} />
      {caption && <figcaption className="mt-4 border-t border-line pt-4 text-center text-sm text-muted">{caption}</figcaption>}
    </figure>
  );
}
