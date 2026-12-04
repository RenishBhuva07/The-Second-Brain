import { useEffect, useId, useState } from 'react';
import { useSettings } from '@/context/SettingsContext';
import { AlertTriangle } from 'lucide-react';

export interface FlowDiagramProps {
  chart: string;
  title?: string;
  caption?: string;
}

type RenderState = { status: 'loading' } | { status: 'ready'; svg: string } | { status: 'error'; message: string };

// Serialize Mermaid renders globally and assign unique per-attempt IDs so React StrictMode
// double-mounts and multi-diagram pages never collide on Mermaid's shared DOM temp nodes.
let mermaidRenderQueue: Promise<void> = Promise.resolve();
let renderCounter = 0;

export function FlowDiagram({ chart, title, caption }: FlowDiagramProps) {
  const { resolvedTheme } = useSettings();
  const diagramId = `brain-diagram-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [state, setState] = useState<RenderState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    setState({ status: 'loading' });

    const runRender = async () => {
      if (cancelled) return;
      const renderId = `${diagramId}-${++renderCounter}`;
      try {
        const { default: mermaid } = await import('mermaid');
        if (cancelled) return;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: resolvedTheme === 'dark' ? 'dark' : 'neutral',
          fontFamily: 'Inter, system-ui, sans-serif',
        });
        const { svg } = await mermaid.render(renderId, chart.trim());
        if (!cancelled) setState({ status: 'ready', svg });
      } catch (error) {
        if (typeof document !== 'undefined') {
          document.getElementById(`d${renderId}`)?.remove();
          document.getElementById(renderId)?.remove();
        }
        if (!cancelled) {
          setState({
            status: 'error',
            message: error instanceof Error ? error.message : 'Unknown diagram error',
          });
        }
      }
    };

    mermaidRenderQueue = mermaidRenderQueue.then(runRender, runRender);
    return () => {
      cancelled = true;
    };
  }, [chart, diagramId, resolvedTheme]);

  return (
    <figure className="my-8 rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-6">
      {title && <p className="mb-4 text-base font-semibold text-ink">{title}</p>}

      {state.status === 'loading' && (
        <div className="flex h-40 items-center justify-center rounded-xl bg-surface-2">
          <div className="h-2 w-40 animate-pulse rounded-full bg-accent/30" aria-label="Drawing diagram" />
        </div>
      )}

      {state.status === 'ready' && (
        <div
          className="scrollbar-thin flex justify-center overflow-x-auto [&_svg]:h-auto [&_svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: state.svg }}
        />
      )}

      {state.status === 'error' && (
        <div role="alert" className="rounded-xl border border-danger/30 bg-danger/[0.06] p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-danger">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            This diagram could not be drawn. Check its syntax.
          </div>
          <p className="mt-2 font-mono text-xs text-muted">{state.message}</p>
        </div>
      )}

      {caption && <figcaption className="mt-4 border-t border-line pt-4 text-sm leading-relaxed text-muted">{caption}</figcaption>}
    </figure>
  );
}
