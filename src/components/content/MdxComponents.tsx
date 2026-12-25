import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { isValidElement } from 'react';
import { Hash } from 'lucide-react';
import { resolveContentHeadingId, slugify, textOf } from '@/lib/text';
import { Annotation } from '@/components/content/Annotation';
import { BeforeAfter } from '@/components/content/BeforeAfter';
import { Callout } from '@/components/content/Callout';
import { ChartBlock } from '@/components/content/ChartBlock';
import { CodeBlock } from '@/components/content/CodeBlock';
import { ComparisonTable } from '@/components/content/ComparisonTable';
import { ConceptCard } from '@/components/content/ConceptCard';
import { DataTable } from '@/components/content/DataTable';
import { FlowDiagram } from '@/components/content/FlowDiagram';
import { FormulaBlock } from '@/components/content/FormulaBlock';
import { HighlightText } from '@/components/content/HighlightText';
import { ImageBlock } from '@/components/content/ImageBlock';
import { KeyTakeaways, QuoteBlock } from '@/components/content/KeyTakeaways';
import { NeuralTabs, TabItem } from '@/components/content/NeuralTabs';
import { NeuralInterviewSection } from '@/components/notes/NeuralInterviewSection';
import { NoteLinkCard } from '@/components/content/NoteLinkCard';
import { StepList } from '@/components/content/StepList';

function SectionHeading({ level, id, children }: { level: 2 | 3; id?: string; children?: ReactNode }) {
  const resolvedId = resolveContentHeadingId(id || slugify(textOf(children)));
  const Tag = level === 2 ? 'h2' : 'h3';
  return (
    <Tag id={resolvedId} className="group">
      {children}
      <a
        href={`#${resolvedId}`}
        aria-label="Link to this section"
        className="ml-2 inline-flex align-middle text-accent opacity-0 transition group-hover:opacity-60 focus-visible:opacity-100 hover:!opacity-100"
      >
        <Hash className="h-4 w-4" aria-hidden="true" />
      </a>
    </Tag>
  );
}

function Pre({ children }: { children?: ReactNode }) {
  if (!isValidElement<{ className?: string; children?: ReactNode }>(children)) {
    return <pre>{children}</pre>;
  }
  const language = /language-([\w-]+)/.exec(children.props.className ?? '')?.[1] ?? 'text';
  const code = textOf(children.props.children).replace(/\n$/, '');
  if (language === 'mermaid') return <FlowDiagram chart={code} />;
  return <CodeBlock code={code} language={language} />;
}

function MarkdownTable({ children }: { children?: ReactNode }) {
  return (
    <div className="scrollbar-thin my-8 overflow-x-auto rounded-2xl border border-line bg-surface shadow-soft">
      <table className="w-full min-w-[28rem] border-collapse text-sm">{children}</table>
    </div>
  );
}

function MarkdownLink({ href, children }: ComponentPropsWithoutRef<'a'>) {
  const isExternal = !!href && /^https?:\/\//.test(href);
  const safeHref =
    // eslint-disable-next-line no-control-regex -- explicitly strip ASCII control characters used in protocol obfuscation attacks
    typeof href === 'string' && /^(javascript|data|vbscript):/i.test(href.trim().replace(/[\x00-\x1f\x7f-\x9f\s]+/g, ''))
      ? '#'
      : href;
  return (
    <a href={safeHref} target={isExternal ? '_blank' : undefined} rel={isExternal ? 'noopener noreferrer' : undefined}>
      {children}
    </a>
  );
}

function MarkdownImage({ src, alt }: ComponentPropsWithoutRef<'img'>) {
  if (!src) return null;
  return <ImageBlock src={src} alt={alt} />;
}

export const mdxComponents = {
  h2: (props: { id?: string; children?: ReactNode }) => <SectionHeading level={2} {...props} />,
  h3: (props: { id?: string; children?: ReactNode }) => <SectionHeading level={3} {...props} />,
  pre: Pre,
  table: MarkdownTable,
  a: MarkdownLink,
  img: MarkdownImage,
  Annotation,
  BeforeAfter,
  Callout,
  ChartBlock,
  CodeBlock,
  ComparisonTable,
  ConceptCard,
  DataTable,
  FlowDiagram,
  FormulaBlock,
  HighlightText,
  ImageBlock,
  KeyTakeaways,
  NeuralTabs,
  NeuralInterview: NeuralInterviewSection,
  NoteLink: NoteLinkCard,
  QuoteBlock,
  StepList,
  TabItem,
};
