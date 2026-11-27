import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { highlightCode } from '@/lib/highlight';

export interface CodeBlockProps {
  code?: string;
  children?: string;
  language?: string;
  title?: string;
  showLineNumbers?: boolean;
  highlightLines?: number[];
  annotations?: Record<number, string>;
}

type CopyState = 'idle' | 'copied' | 'failed';

export function CodeBlock({
  code,
  children,
  language = 'text',
  title,
  showLineNumbers = true,
  highlightLines = [],
  annotations = {},
}: CodeBlockProps) {
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const source = (code ?? children ?? '').replace(/\n$/, '');
  const lines = highlightCode(source, language).split('\n');
  const highlighted = new Set(highlightLines);
  const annotationEntries = Object.entries(annotations)
    .map(([line, note]) => [Number(line), note] as const)
    .sort(([a], [b]) => a - b);

  useEffect(() => {
    if (copyState === 'idle') return;
    const timer = window.setTimeout(() => setCopyState('idle'), 1800);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(source);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  return (
    <figure className="my-8 overflow-hidden rounded-2xl border border-line bg-code shadow-soft">
      <figcaption className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex shrink-0 gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-danger/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-warning/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-success/80" />
          </div>
          <span className="truncate font-mono text-xs text-code-text/70">{title ?? language}</span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code to clipboard"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-code-text/80 transition hover:bg-white/10 hover:text-code-text"
        >
          {copyState === 'copied' ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
          {copyState === 'copied' ? 'Copied' : copyState === 'failed' ? 'Copy failed' : 'Copy'}
        </button>
      </figcaption>

      <div className="scrollbar-thin overflow-x-auto py-4">
        <div className="w-max min-w-full font-mono text-code-text" style={{ fontSize: 'var(--code-font-size, 0.875rem)' }}>
          {lines.map((html, index) => {
            const lineNumber = index + 1;
            const isHighlighted = highlighted.has(lineNumber);
            return (
              <div
                key={lineNumber}
                className={`flex leading-[1.75] ${isHighlighted ? 'bg-accent/20' : ''}`}
              >
                {showLineNumbers && (
                  <span
                    aria-hidden="true"
                    className={`w-12 shrink-0 select-none pr-4 text-right ${isHighlighted ? 'text-code-text' : 'text-code-text/35'}`}
                  >
                    {lineNumber}
                  </span>
                )}
                <span
                  className="flex-1 whitespace-pre pr-6"
                  dangerouslySetInnerHTML={{ __html: html || ' ' }}
                />
              </div>
            );
          })}
        </div>
      </div>

      {annotationEntries.length > 0 && (
        <ul className="space-y-1.5 border-t border-white/10 px-4 py-3 text-sm text-code-text/85">
          {annotationEntries.map(([line, note]) => (
            <li key={line} className="flex gap-3">
              <span className="shrink-0 font-mono text-xs text-accent-2 dark:text-accent">Line {line}</span>
              <span>{note}</span>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}
