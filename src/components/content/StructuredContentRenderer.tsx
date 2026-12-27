import React, { useContext, type ComponentType, type ReactNode } from 'react';
import { SettingsContext, DEFAULT_SETTINGS } from '../../context/SettingsContext.tsx';
import { resolveContentHeadingId, slugify } from '../../lib/text.ts';
import { renderInline } from '../../lib/inlineRenderer.tsx';
import { parseStandaloneMarkdownImage } from '../../lib/themedIllustrationRegistry.ts';
import { DynamicMarkdown } from '../../lib/dynamicMarkdown.tsx';
import { parsePropsString, extractJsxElement, sanitizeUrl } from '../../lib/propParser.ts';
import { Callout, type CalloutType } from './Callout.tsx';
import { CodeBlock } from './CodeBlock.tsx';
import { DataTable } from './DataTable.tsx';
import { ComparisonTable } from './ComparisonTable.tsx';
import { FlowDiagram } from './FlowDiagram.tsx';
import { FormulaBlock } from './FormulaBlock.tsx';
import { KeyTakeaways, QuoteBlock } from './KeyTakeaways.tsx';
import { Annotation } from './Annotation.tsx';
import { BeforeAfter } from './BeforeAfter.tsx';
import { ConceptCard } from './ConceptCard.tsx';
import { NoteLinkCard } from './NoteLinkCard.tsx';
import { NeuralTabs, TabItem } from './NeuralTabs.tsx';
import { NeuralInterviewSection } from '../notes/NeuralInterviewSection.tsx';
import { StepList, type StepItem } from './StepList.tsx';
import { ImageBlock } from './ImageBlock.tsx';
import { mdxComponents } from './MdxComponents.tsx';
import type {
  ContentBlock,
  HeadingBlock,
  ParagraphBlock,
  ListBlock,
  BlockquoteBlock,
  CodeBlock as ICodeBlock,
  CalloutBlock,
  ComparisonTableBlock,
  DataTableBlock,
  MermaidBlock,
  FormulaBlock as IFormulaBlock,
  AnnotationBlock,
  BeforeAfterBlock,
  ConceptCardBlock,
  ImageBlock as IImageBlock,
  StepGuideBlock,
  KeyTakeawaysBlock,
  NoteLinkBlock,
  NeuralTabsBlock,
  NeuralInterviewBlock,
  CustomBlock,
} from '../../types/structuredContent.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ALLOWED_CUSTOM_COMPONENTS: Record<string, ComponentType<any>> = {
  Annotation: mdxComponents.Annotation,
  BeforeAfter: mdxComponents.BeforeAfter,
  Callout: mdxComponents.Callout,
  ChartBlock: mdxComponents.ChartBlock,
  CodeBlock: mdxComponents.CodeBlock,
  ComparisonTable: mdxComponents.ComparisonTable,
  ConceptCard: mdxComponents.ConceptCard,
  DataTable: mdxComponents.DataTable,
  FlowDiagram: mdxComponents.FlowDiagram,
  FormulaBlock: mdxComponents.FormulaBlock,
  HighlightText: mdxComponents.HighlightText,
  ImageBlock: mdxComponents.ImageBlock,
  KeyTakeaways: mdxComponents.KeyTakeaways,
  NeuralTabs,
  NoteLink: NoteLinkCard,
  QuoteBlock: mdxComponents.QuoteBlock,
  StepList: mdxComponents.StepList,
  TabItem,
};

export interface StructuredContentRendererProps {
  blocks: ContentBlock[];
}

export function StructuredContentRenderer({ blocks }: StructuredContentRendererProps) {
  const currentSettings = useContext(SettingsContext);

  if (!Array.isArray(blocks) || blocks.length === 0) {
    return null;
  }

  let interviewCounter = 0;

  const content = (
    <div className="brain-prose space-y-6">
      {blocks.map((block, index) => {
        let interviewAnchorId: string | undefined;
        let interviewBlockIndex: number | undefined;
        if (block.type === 'neuralInterview') {
          interviewBlockIndex = interviewCounter;
          interviewCounter++;
          interviewAnchorId =
            block.id && block.id.trim()
              ? block.id.trim()
              : interviewCounter === 1
                ? 'neural-interview'
                : `neural-interview-${interviewCounter}`;
        }
        return (
          <BlockRenderer
            key={index}
            block={block}
            interviewAnchorId={interviewAnchorId}
            interviewBlockIndex={interviewBlockIndex}
          />
        );
      })}
    </div>
  );

  if (!currentSettings) {
    return (
      <SettingsContext.Provider
        value={{ settings: DEFAULT_SETTINGS, resolvedTheme: 'light', updateSettings: () => {} }}
      >
        {content}
      </SettingsContext.Provider>
    );
  }

  return content;
}

function BlockRenderer({
  block,
  interviewAnchorId,
  interviewBlockIndex,
}: {
  block: ContentBlock;
  interviewAnchorId?: string;
  interviewBlockIndex?: number;
}) {
  switch (block.type) {
    case 'heading': {
      const b = block as HeadingBlock;
      const id = resolveContentHeadingId(b.id || slugify(b.text));
      if (b.level === 1) {
        return (
          <h1 id={id} className="group scroll-mt-24 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {renderInline(b.text)}
          </h1>
        );
      }
      if (b.level === 2) {
        return (
          <h2 id={id} className="group scroll-mt-24 text-xl font-bold tracking-tight text-ink sm:text-2xl">
            {renderInline(b.text)}
          </h2>
        );
      }
      if (b.level === 4) {
        return (
          <h4 id={id} className="group scroll-mt-24 text-base font-semibold tracking-tight text-ink">
            {renderInline(b.text)}
          </h4>
        );
      }
      return (
        <h3 id={id} className="group scroll-mt-24 text-lg font-semibold tracking-tight text-ink sm:text-xl">
          {renderInline(b.text)}
        </h3>
      );
    }

    case 'paragraph': {
      const b = block as ParagraphBlock;
      const standaloneImg = parseStandaloneMarkdownImage(b.text);
      if (standaloneImg) {
        const safeSrc = sanitizeUrl(standaloneImg.url);
        if (!safeSrc || safeSrc === '#') return null;
        return (
          <ImageBlock
            src={safeSrc}
            alt={standaloneImg.alt}
            caption={standaloneImg.title}
            title={standaloneImg.title}
          />
        );
      }
      return <p className="leading-relaxed text-ink/90">{renderInline(b.text)}</p>;
    }

    case 'image': {
      const b = block as IImageBlock;
      const safeSrc = sanitizeUrl(b.src);
      if (!safeSrc || safeSrc === '#') return null;
      return <ImageBlock src={safeSrc} alt={b.alt} caption={b.caption} />;
    }

    case 'code_block': {
      const b = block as ICodeBlock;
      return (
        <CodeBlock
          code={b.code}
          language={b.language || 'text'}
          title={b.filename}
          highlightLines={b.highlightLines}
          annotations={b.annotations}
        />
      );
    }

    case 'callout': {
      const b = block as CalloutBlock;
      return (
        <Callout type={b.variant as CalloutType} title={b.title ? renderInline(b.title) : undefined}>
          <DynamicMarkdown
            content={b.content}
            variant="callout"
            allowComponents={false}
            allowNeuralTabs={false}
          />
        </Callout>
      );
    }

    case 'data_table': {
      const b = block as DataTableBlock;
      const formattedHeaders = b.headers.map(String);
      const formattedRows: ReactNode[][] = b.rows.map((row) =>
        Array.isArray(row)
          ? row.map((cell) => renderInline(String(cell)))
          : typeof row === 'object' && row !== null
          ? Object.values(row).map((cell) => renderInline(String(cell)))
          : [renderInline(String(row))]
      );
      return <DataTable headers={formattedHeaders} rows={formattedRows} caption={b.caption} />;
    }

    case 'comparison_table': {
      const b = block as ComparisonTableBlock;
      const headers = b.headers ?? [];
      const rawRows = b.rows ?? [];

      // Case 1: rows are already ComparisonRow objects ({ label: string, values: string[] })
      if (
        rawRows.length > 0 &&
        typeof rawRows[0] === 'object' &&
        rawRows[0] !== null &&
        !Array.isArray(rawRows[0]) &&
        'label' in rawRows[0]
      ) {
        const rows = rawRows as unknown as { label: string; values: string[] }[];
        const firstValueCount = Array.isArray(rows[0]?.values) ? rows[0].values.length : 0;
        const hasLabelHeader = headers.length === firstValueCount + 1 && headers.length >= 2;
        return (
          <ComparisonTable
            title={b.caption}
            labelHeader={hasLabelHeader ? headers[0] : undefined}
            columns={hasLabelHeader ? headers.slice(1) : headers}
            rows={rows}
          />
        );
      }

      // Case 2: rows are string[][] (e.g. from Markdown table conversion)
      if (headers.length >= 2) {
        const labelHeader = headers[0];
        const columns = headers.slice(1);
        const rows = (rawRows as unknown as (string | number)[][]).map((r) => ({
          label: Array.isArray(r) ? String(r[0] ?? '') : '',
          values: Array.isArray(r) ? r.slice(1).map(String) : [],
        }));
        return <ComparisonTable title={b.caption} labelHeader={labelHeader} columns={columns} rows={rows} />;
      }

      // Fallback: standard table
      const formattedRows: ReactNode[][] = (rawRows as unknown as (string | number)[][]).map((row) =>
        Array.isArray(row) ? row.map((cell) => renderInline(String(cell))) : []
      );
      return <DataTable headers={headers} rows={formattedRows} caption={b.caption} />;
    }

    case 'mermaid': {
      const b = block as MermaidBlock;
      return <FlowDiagram chart={b.diagram} caption={b.caption} />;
    }

    case 'formula': {
      const b = block as IFormulaBlock;
      return <FormulaBlock tex={b.formula} inline={b.displayMode === 'inline'} />;
    }

    case 'key_takeaways': {
      const b = block as KeyTakeawaysBlock;
      return <KeyTakeaways items={b.items} />;
    }

    case 'blockquote': {
      const b = block as BlockquoteBlock;
      return <QuoteBlock author={b.author}>{renderInline(b.text)}</QuoteBlock>;
    }

    case 'annotation_block': {
      const b = block as AnnotationBlock;
      const rawTerm = b.term || '';
      const note = b.note || b.explanation || '';

      // Check if term contains a nested CodeBlock using robust quote/brace tracking
      const extracted = extractJsxElement(rawTerm, 'CodeBlock');
      if (extracted) {
        const textPart = (rawTerm.slice(0, extracted.startIndex) + rawTerm.slice(extracted.endIndex)).trim();
        const codeBlockProps = parsePropsString(extracted.propsString);
        const nestedCode = (codeBlockProps.code as string) || extracted.children.trim();
        return (
          <div className="my-6 space-y-4">
            {textPart && (
              <p className="leading-relaxed text-ink/90">
                <Annotation note={note}>{renderInline(textPart)}</Annotation>
              </p>
            )}
            <CodeBlock
              code={nestedCode}
              language={(codeBlockProps.language as string) || 'text'}
              title={codeBlockProps.title as string | undefined}
              showLineNumbers={codeBlockProps.showLineNumbers !== false}
              highlightLines={Array.isArray(codeBlockProps.highlightLines) ? (codeBlockProps.highlightLines as number[]) : undefined}
              annotations={codeBlockProps.annotations as Record<number, string> | undefined}
            />
          </div>
        );
      }

      return (
        <p className="leading-relaxed text-ink/90">
          <Annotation note={note}>{renderInline(rawTerm)}</Annotation>
        </p>
      );
    }

    case 'before_after': {
      const b = block as BeforeAfterBlock & { beforeLabel?: string; afterLabel?: string; language?: string };
      const beforeCode = typeof b.before === 'string' ? b.before : (b.before?.code || b.before?.text || '');
      const afterCode = typeof b.after === 'string' ? b.after : (b.after?.code || b.after?.text || '');
      const beforeLabel = (typeof b.before === 'object' ? b.before?.label : undefined) || b.beforeLabel;
      const afterLabel = (typeof b.after === 'object' ? b.after?.label : undefined) || b.afterLabel;
      const lang = (typeof b.before === 'object' ? b.before?.language : undefined) || b.language;
      return (
        <BeforeAfter
          before={beforeCode}
          after={afterCode}
          beforeLabel={beforeLabel}
          afterLabel={afterLabel}
          language={lang}
        />
      );
    }

    case 'concept_card': {
      const b = block as ConceptCardBlock;
      return (
        <ConceptCard term={b.title}>
          {renderInline(b.content)}
        </ConceptCard>
      );
    }

    case 'step_guide': {
      const b = block as StepGuideBlock;
      const formattedSteps: StepItem[] = b.steps.map((s) => ({
        title: typeof s.title === 'string' ? renderInline(s.title) : s.title,
        description: s.description ? (typeof s.description === 'string' ? renderInline(s.description) : s.description) : undefined,
      }));
      return <StepList steps={formattedSteps} />;
    }

    case 'list': {
      const b = block as ListBlock;
      const Tag = b.ordered ? 'ol' : 'ul';
      return (
        <Tag className={`my-4 ml-6 space-y-2 text-ink/90 ${b.ordered ? 'list-decimal' : 'list-disc'}`}>
          {b.items.map((item, itemIdx) => (
            <li key={itemIdx}>{renderInline(item.text)}</li>
          ))}
        </Tag>
      );
    }

    case 'noteLink': {
      const b = block as NoteLinkBlock;
      return <NoteLinkCard targetNoteId={b.targetNoteId} label={b.label} />;
    }

    case 'neuralTabs': {
      const b = block as NeuralTabsBlock;
      return (
        <NeuralTabs
          items={Array.isArray(b.items) ? b.items : []}
          renderBlocks={(childBlocks) => (
            <StructuredContentRenderer blocks={childBlocks} />
          )}
        />
      );
    }

    case 'neuralChallenges': {
      // Rendered independently outside NoteBody and NeuralTabs via NeuralChallengesSection
      return null;
    }

    case 'neuralInterview': {
      const b = block as NeuralInterviewBlock;
      return (
        <NeuralInterviewSection
          questions={b.questions}
          anchorId={interviewAnchorId}
          blockIndex={interviewBlockIndex}
          blockId={b.id}
        />
      );
    }

    case 'custom': {
      const b = block as CustomBlock;
      if (b.componentName === 'Hr') {
        return <hr className="my-8 border-line" />;
      }
      const CustomComp = ALLOWED_CUSTOM_COMPONENTS[b.componentName];
      if (CustomComp) {
        return <CustomComp {...b.props}>{b.rawContent ? renderInline(b.rawContent) : null}</CustomComp>;
      }
      return (
        <div className="my-4 rounded-xl border border-line bg-surface p-4 text-sm text-muted">
          &lt;{b.componentName}&gt; (Custom component)
        </div>
      );
    }

    default:
      return null;
  }
}
