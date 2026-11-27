import { useState } from 'react';
import { motion } from 'framer-motion';
import { RefreshCw, GitCommit, Zap } from 'lucide-react';

export function ReactVisual({ accent = '#3BA7D9' }: { accent?: string }) {
  const [count, setCount] = useState(0);
  const [reconciling, setReconciling] = useState(false);

  const triggerRender = () => {
    setReconciling(true);
    setCount((prev) => prev + 1);
    setTimeout(() => setReconciling(false), 500);
  };

  return (
    <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface/80 p-5 backdrop-blur-sm">
      {/* Top Header */}
      <div className="flex items-center justify-between border-b border-line pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-2 w-2 rounded-full animate-pulse" style={{ backgroundColor: accent }} />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-muted">
            Fiber Reconciliation
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="rounded bg-surface-2 px-2 py-0.5 font-mono text-[11px] font-medium text-ink">
            Fiber Work: {reconciling ? 'Commit Phase' : 'Idle'}
          </span>
        </div>
      </div>

      {/* Component Tree Tree Visual */}
      <div className="my-auto py-2">
        <div className="flex flex-col items-center gap-2">
          {/* Root Component */}
          <div className="rounded-lg border border-line bg-surface px-3 py-1 font-mono text-xs font-semibold text-ink shadow-sm">
            &lt;App /&gt;
          </div>

          <div className="h-3 w-px bg-line" />

          {/* Child Components Split */}
          <div className="relative flex w-full justify-around">
            <div className="absolute top-0 left-1/4 right-1/4 h-px bg-line" />
            
            {/* Header Node */}
            <div className="flex flex-col items-center">
              <div className="h-2 w-px bg-line" />
              <div className="rounded-md border border-line bg-surface-2/60 px-2.5 py-1 font-mono text-[11px] text-muted">
                &lt;NavBar /&gt;
              </div>
              <span className="mt-1 font-mono text-[9px] text-muted">memo: true</span>
            </div>

            {/* Reactive State Container Node */}
            <div className="flex flex-col items-center">
              <div className="h-2 w-px bg-line" />
              <motion.div
                animate={{
                  scale: reconciling ? [1, 1.05, 1] : 1,
                  borderColor: reconciling ? accent : 'var(--color-line)',
                }}
                className="relative rounded-md border bg-surface px-3 py-1 font-mono text-[11px] font-semibold shadow-sm transition-colors"
                style={{ color: reconciling ? accent : undefined }}
              >
                &lt;Counter state={count} /&gt;
                {reconciling && (
                  <span
                    className="absolute -top-1 -right-1 flex h-2 w-2 rounded-full"
                    style={{ backgroundColor: accent }}
                  />
                )}
              </motion.div>
              <div className="mt-1 flex items-center gap-1 font-mono text-[9px]" style={{ color: accent }}>
                <Zap className="h-2.5 w-2.5" />
                <span>diff detected</span>
              </div>
            </div>
          </div>
        </div>

        {/* Telemetry info */}
        <div className="mt-4 flex items-center justify-between rounded-lg border border-line bg-surface-2/50 px-3 py-1.5 font-mono text-[11px]">
          <span className="text-muted flex items-center gap-1.5">
            <GitCommit className="h-3.5 w-3.5" style={{ color: accent }} />
            Render pass: #{count}
          </span>
          <span className="text-ink font-semibold">Virtual DOM: Synced</span>
        </div>
      </div>

      {/* Footer action */}
      <div className="flex items-center justify-between border-t border-line pt-3">
        <span className="font-mono text-[11px] text-muted">Trigger State Transition</span>
        <button
          type="button"
          onClick={triggerRender}
          className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-white transition hover:opacity-90 active:scale-95"
          style={{ backgroundColor: accent }}
        >
          <RefreshCw className={`h-3 w-3 ${reconciling ? 'animate-spin' : ''}`} />
          <span>setCount({count + 1})</span>
        </button>
      </div>
    </div>
  );
}
