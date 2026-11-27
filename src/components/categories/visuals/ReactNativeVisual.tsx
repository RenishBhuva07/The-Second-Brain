import { useState } from 'react';
import { motion } from 'framer-motion';
import { Smartphone, Cpu, ArrowLeftRight, Activity } from 'lucide-react';

export function ReactNativeVisual({ accent = '#20A779' }: { accent?: string }) {
  const [activeArch, setActiveArch] = useState<'new' | 'legacy'>('new');

  return (
    <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface/80 p-5 backdrop-blur-sm">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-line pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-2 w-2 rounded-full animate-pulse" style={{ backgroundColor: accent }} />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-muted">
            Runtime Architecture
          </span>
        </div>
        <div className="flex items-center gap-1 rounded bg-surface-2 p-0.5 font-mono text-[10px]">
          <button
            type="button"
            onClick={() => setActiveArch('new')}
            className={`rounded px-1.5 py-0.5 font-medium transition ${
              activeArch === 'new' ? 'bg-surface text-ink shadow-xs' : 'text-muted'
            }`}
          >
            New Arch (JSI)
          </button>
          <button
            type="button"
            onClick={() => setActiveArch('legacy')}
            className={`rounded px-1.5 py-0.5 font-medium transition ${
              activeArch === 'legacy' ? 'bg-surface text-ink shadow-xs' : 'text-muted'
            }`}
          >
            Bridge
          </button>
        </div>
      </div>

      {/* Main Architecture Flow */}
      <div className="my-auto py-2">
        <div className="grid grid-cols-3 items-center gap-2">
          {/* JS Realm */}
          <div className="flex flex-col items-center rounded-xl border border-line bg-surface p-2.5 text-center shadow-xs">
            <Cpu className="mb-1.5 h-4 w-4" style={{ color: accent }} />
            <span className="font-mono text-[11px] font-bold text-ink">JS Realm</span>
            <span className="font-mono text-[9px] text-muted">Hermes VM</span>
            <div className="mt-2 w-full rounded bg-surface-2 py-0.5 font-mono text-[9px] text-muted">
              JSX & State
            </div>
          </div>

          {/* Communication Layer */}
          <div className="flex flex-col items-center px-1 text-center">
            <ArrowLeftRight className="h-4 w-4 text-muted" />
            <motion.div
              layout
              className="mt-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold"
              style={{
                borderColor: activeArch === 'new' ? accent : 'var(--color-line)',
                color: activeArch === 'new' ? accent : 'var(--color-muted)',
                backgroundColor: activeArch === 'new' ? `${accent}15` : 'transparent',
              }}
            >
              {activeArch === 'new' ? 'JSI (C++ Direct)' : 'JSON Async'}
            </motion.div>
            <span className="mt-1 font-mono text-[8px] text-muted">
              {activeArch === 'new' ? 'Synchronous Call' : 'Serialized Queue'}
            </span>
          </div>

          {/* Native Realm */}
          <div className="flex flex-col items-center rounded-xl border border-line bg-surface p-2.5 text-center shadow-xs">
            <Smartphone className="mb-1.5 h-4 w-4 text-ink" />
            <span className="font-mono text-[11px] font-bold text-ink">Native Realm</span>
            <span className="font-mono text-[9px] text-muted">iOS / Android</span>
            <div className="mt-2 w-full rounded bg-surface-2 py-0.5 font-mono text-[9px] text-muted">
              {activeArch === 'new' ? 'Fabric Renderer' : 'Native Views'}
            </div>
          </div>
        </div>

        {/* Realtime metric */}
        <div className="mt-3 flex items-center justify-between rounded-lg border border-line bg-surface-2/60 px-3 py-1.5 font-mono text-[11px]">
          <span className="flex items-center gap-1.5 text-muted">
            <Activity className="h-3 w-3" style={{ color: accent }} />
            Render Budget
          </span>
          <span className="font-bold text-ink">
            {activeArch === 'new' ? '16.6ms • 60 FPS Locked' : '~32ms • Bridge Queued'}
          </span>
        </div>
      </div>

      {/* Footer info */}
      <div className="flex items-center justify-between border-t border-line pt-3 font-mono text-[11px] text-muted">
        <span>TurboModules: Enabled</span>
        <span className="font-medium" style={{ color: accent }}>Zero-Copy IPC</span>
      </div>
    </div>
  );
}
