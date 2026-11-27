import { useState } from 'react';
import { motion } from 'framer-motion';
import { ShieldCheck, Check, Sparkles } from 'lucide-react';

export function TypeScriptVisual({ accent = '#3B7DDD' }: { accent?: string }) {
  const [activeType, setActiveType] = useState<'success' | 'error'>('success');

  return (
    <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface/80 p-5 backdrop-blur-sm">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-line pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-2 w-2 rounded-full animate-pulse" style={{ backgroundColor: accent }} />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-muted">
            Static Type Inference
          </span>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[10px] text-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
          <span>strict: true</span>
        </div>
      </div>

      {/* Code Type Definition Visual */}
      <div className="my-auto py-2">
        <div className="rounded-xl border border-line bg-surface p-3 font-mono text-xs shadow-xs">
          <div className="text-muted text-[11px] mb-1.5">// Generic Conditional Type:</div>
          <div className="text-ink font-semibold">
            <span className="text-purple-500">type</span> <span style={{ color: accent }}>ApiResponse</span>
            &lt;<span className="text-amber-500">T</span>&gt; = <span className="text-amber-500">T</span>{' '}
            <span className="text-purple-500">extends</span> <span className="text-emerald-500">Error</span>
          </div>
          <div className="pl-4 text-ink">
            ? &#123; <span className="text-muted">status</span>: <span className="text-emerald-500">'error'</span>,{' '}
            <span className="text-muted">message</span>: <span className="text-cyan-500">string</span> &#125;
          </div>
          <div className="pl-4 text-ink">
            : &#123; <span className="text-muted">status</span>: <span className="text-emerald-500">'success'</span>,{' '}
            <span className="text-muted">data</span>: <span className="text-amber-500">T</span> &#125;;
          </div>
        </div>

        {/* Resolved Inferred Type Box */}
        <div className="mt-3 flex items-center justify-between rounded-lg border border-line bg-surface-2/60 px-3 py-1.5 font-mono text-[11px]">
          <span className="text-muted flex items-center gap-1">
            <Sparkles className="h-3 w-3" style={{ color: accent }} />
            Inferred Result:
          </span>
          <motion.span
            key={activeType}
            initial={{ opacity: 0, y: -2 }}
            animate={{ opacity: 1, y: 0 }}
            className="font-bold"
            style={{ color: activeType === 'success' ? '#10B981' : '#EF4444' }}
          >
            {activeType === 'success' ? '{ status: "success", data: User }' : '{ status: "error", message: string }'}
          </motion.span>
        </div>
      </div>

      {/* Footer Type Toggle */}
      <div className="flex items-center justify-between border-t border-line pt-3 font-mono text-[11px]">
        <span className="text-muted">Type: T extends {activeType === 'success' ? 'User' : 'Error'}</span>
        <div className="flex items-center gap-1 rounded bg-surface-2 p-0.5 font-mono text-[10px]">
          <button
            type="button"
            onClick={() => setActiveType('success')}
            className={`flex items-center gap-1 rounded px-2 py-0.5 font-medium transition ${
              activeType === 'success' ? 'bg-surface text-ink shadow-xs' : 'text-muted'
            }`}
          >
            {activeType === 'success' && <Check className="h-2.5 w-2.5 text-emerald-500" />}
            <span>T = User</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveType('error')}
            className={`flex items-center gap-1 rounded px-2 py-0.5 font-medium transition ${
              activeType === 'error' ? 'bg-surface text-ink shadow-xs' : 'text-muted'
            }`}
          >
            {activeType === 'error' && <Check className="h-2.5 w-2.5 text-red-500" />}
            <span>T = Error</span>
          </button>
        </div>
      </div>
    </div>
  );
}
