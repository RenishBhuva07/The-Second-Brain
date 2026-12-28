import { Component, type ReactNode } from 'react';
import { MDXProvider } from '@mdx-js/react';
import { mdxComponents } from './MdxComponents.tsx';
import { DynamicMarkdown } from '../../lib/dynamicMarkdown.tsx';
import { StructuredContentRenderer } from './StructuredContentRenderer.tsx';
import { NoteRenderContext } from './NoteRenderContext.tsx';
import type { PreviewDiffContext } from '../../lib/neuralDiff/diffTypes.ts';
import type { Note } from '../../types/content.ts';

interface NoteBodyProps {
  note: Note;
  isPreview?: boolean;
  revealTabId?: string;
  previewDiff?: PreviewDiffContext;
  enableSourceAnchors?: boolean;
}

interface NoteBodyErrorBoundaryProps {
  children: ReactNode;
  noteTitle: string;
}

interface NoteBodyErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class NoteBodyErrorBoundary extends Component<
  NoteBodyErrorBoundaryProps,
  NoteBodyErrorBoundaryState
> {
  constructor(props: NoteBodyErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): NoteBodyErrorBoundaryState {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="my-8 rounded-2xl border border-red-500/30 bg-red-500/10 p-6 text-ink">
          <h3 className="text-base font-bold text-red-600 dark:text-red-400">
            Error rendering content for &quot;{this.props.noteTitle}&quot;
          </h3>
          <p className="mt-2 text-sm text-muted">
            {this.state.error?.message || 'An unexpected rendering error occurred.'}
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Renders note content:
 * - Structured content: if structured JSON contentBlocks exist, renders them via StructuredContentRenderer.
 * - Built-in notes fallback: executes precompiled MDX component with mdxComponents.
 * - User notes: dynamically parses and renders Markdown + allowlisted MDX components.
 */
export function NoteBody({ note, isPreview = false, revealTabId, previewDiff, enableSourceAnchors = false }: NoteBodyProps) {
  let renderedBody: ReactNode;

  if (note.contentBlocks && note.contentBlocks.length > 0) {
    renderedBody = <StructuredContentRenderer blocks={note.contentBlocks} />;
  } else if (note.meta.source === 'builtin' && note.Content) {
    const BuiltinContent = note.Content;
    renderedBody = (
      <MDXProvider components={mdxComponents}>
        <BuiltinContent />
      </MDXProvider>
    );
  } else {
    renderedBody = (
      <DynamicMarkdown
        content={note.content ?? ''}
        previewDiff={previewDiff}
        enableSourceAnchors={enableSourceAnchors}
      />
    );
  }

  return (
    <NoteRenderContext.Provider value={{ currentNoteId: note.id, isPreview, revealTabId, previewDiff }}>
      <NoteBodyErrorBoundary noteTitle={note.meta.title}>
        <div className="brain-prose">{renderedBody}</div>
      </NoteBodyErrorBoundary>
    </NoteRenderContext.Provider>
  );
}
