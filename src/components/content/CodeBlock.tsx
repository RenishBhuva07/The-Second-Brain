import { useEffect, useState, isValidElement, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { highlightCode } from '@/lib/highlight';

export interface CodeBlockProps {
  code?: string;
  children?: ReactNode;
  language?: string;
  title?: string;
  showLineNumbers?: boolean;
  highlightLines?: number[];
  annotations?: Record<number, string>;
  diffLineStatuses?: Array<'unchanged' | 'added' | 'modified'>;
}

type CopyState = 'idle' | 'copied' | 'failed';

/**
 * Safely extracts plain text from React children without blindly stringifying arbitrary React elements.
 * Supports string children, number children, and nested React child arrays.
 */
function normalizeCodeChildren(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return '';
  }
  if (typeof node === 'string') {
    return node;
  }
  if (typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(normalizeCodeChildren).join('');
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    // Only traverse children if present; do not blindly call String(element) or element.toString()
    if (node.props && 'children' in node.props) {
      return normalizeCodeChildren(node.props.children);
    }
    return '';
  }
  return '';
}

export function CodeBlock({
  code,
  children,
  language = 'text',
  title,
  showLineNumbers = true,
  highlightLines = [],
  annotations = {},
  diffLineStatuses,
}: CodeBlockProps) {
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const rawSource =
    typeof code === 'string'
      ? code
      : code != null
        ? String(code)
        : normalizeCodeChildren(children);
  const source = rawSource.replace(/\n$/, '');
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
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(source);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = source;
        textarea.style.position = 'fixed';
        textarea.style.left = '-999999px';
        textarea.style.top = '-999999px';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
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

      <div className="scrollbar-thin scrollbar-dark overflow-x-auto py-3.5 sm:py-4">
        <div className="w-max min-w-full font-mono text-code-text" style={{ fontSize: 'var(--code-font-size, 0.875rem)' }}>
          {lines.map((html, index) => {
            const lineNumber = index + 1;
            const isHighlighted = highlighted.has(lineNumber);
            const diffStatus = diffLineStatuses?.[index];
            const diffRowStyle =
              diffStatus === 'added'
                ? {
                    backgroundColor: 'rgba(16, 185, 129, 0.16)',
                    boxShadow: 'inset 3px 0 0 rgb(52, 211, 153)',
                  }
                : diffStatus === 'modified'
                  ? {
                      backgroundColor: 'rgba(59, 130, 246, 0.18)',
                      boxShadow: 'inset 3px 0 0 rgb(96, 165, 250)',
                    }
                  : undefined;
            return (
              <div
                key={lineNumber}
                data-nd-code-line={diffStatus && diffStatus !== 'unchanged' ? diffStatus : undefined}
                style={diffRowStyle}
                className={`flex leading-[1.75] ${isHighlighted && !diffRowStyle ? 'bg-accent/20' : ''}`}
              >
                {showLineNumbers ? (
                  <>
                    <span
                      aria-hidden="true"
                      className={`w-12 shrink-0 select-none pl-3.5 pr-3 text-right ${isHighlighted ? 'text-code-text font-medium' : 'text-code-text/35'}`}
                    >
                      {lineNumber}
                    </span>
                    <span
                      className="flex-1 whitespace-pre pr-6 pl-1"
                      dangerouslySetInnerHTML={{ __html: html || ' ' }}
                    />
                  </>
                ) : (
                  <span
                    className="flex-1 whitespace-pre px-4 sm:px-5"
                    dangerouslySetInnerHTML={{ __html: html || ' ' }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {annotationEntries.length > 0 && (
        <div className="border-t border-white/10 bg-white/[0.02] px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-code-text/50">
            Annotations
          </div>
          <ul className="m-0 list-none space-y-2.5 p-0 text-sm">
            {annotationEntries.map(([line, note]) => (
              <li key={line} className="flex items-start gap-3 leading-relaxed text-code-text/90">
                <span className="inline-flex shrink-0 items-center justify-center rounded bg-accent/20 px-2 py-0.5 font-mono text-xs font-semibold text-accent-2 dark:text-accent">
                  Line {line}
                </span>
                <span className="flex-1 break-words text-code-text/90">
                  {note}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </figure>
  );
}
