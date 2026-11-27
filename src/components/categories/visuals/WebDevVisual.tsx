import { useState } from 'react';
import { motion } from 'framer-motion';
import { Globe, Play, CheckCircle2, Gauge } from 'lucide-react';

export function WebDevVisual({ accent = '#F08A4B' }: { accent?: string }) {
  const [animating, setAnimating] = useState(false);

  const waterfallStages = [
    { name: 'DNS Lookup', time: '14ms', width: '20%', color: '#3BA7D9' },
    { name: 'TLS Handshake', time: '22ms', width: '32%', color: '#8067F5' },
    { name: 'DOM & CSSOM', time: '38ms', width: '55%', color: '#E8A43A' },
    { name: 'Paint & Composite', time: '16ms', width: '85%', color: '#10B981' },
  ];

  const handleSimulate = () => {
    setAnimating(true);
    setTimeout(() => setAnimating(false), 800);
  };

  return (
    <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface/80 p-5 backdrop-blur-sm">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-line pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-2 w-2 rounded-full animate-pulse" style={{ backgroundColor: accent }} />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-muted">
            Critical Rendering Path
          </span>
        </div>
        <div className="flex items-center gap-1 font-mono text-[10px] text-muted">
          <Globe className="h-3 w-3" />
          <span>HTTP/3 QUIC</span>
        </div>
      </div>

      {/* Waterfall Stages */}
      <div className="my-auto space-y-2 py-2">
        {waterfallStages.map((stage, idx) => (
          <div key={stage.name} className="flex flex-col gap-0.5">
            <div className="flex justify-between font-mono text-[10px]">
              <span className="text-ink font-medium">{stage.name}</span>
              <span className="text-muted">{stage.time}</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
              <motion.div
                initial={{ width: stage.width }}
                animate={{ width: animating ? ['0%', stage.width] : stage.width }}
                transition={{ duration: 0.5, delay: idx * 0.1 }}
                className="h-full rounded-full"
                style={{ backgroundColor: stage.color }}
              />
            </div>
          </div>
        ))}

        {/* Core Web Vitals Badge */}
        <div className="mt-3 flex items-center justify-between rounded-lg border border-line bg-surface-2/60 px-3 py-1.5 font-mono text-[11px]">
          <span className="flex items-center gap-1.5 text-muted">
            <Gauge className="h-3.5 w-3.5 text-emerald-500" />
            LCP: 0.9s (Good)
          </span>
          <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
            <CheckCircle2 className="h-3 w-3" />
            100 Lighthouse
          </span>
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-line pt-3 font-mono text-[11px]">
        <span className="text-muted">Total TTI: ~90ms</span>
        <button
          type="button"
          onClick={handleSimulate}
          className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-white transition hover:opacity-90 active:scale-95"
          style={{ backgroundColor: accent }}
        >
          <Play className="h-3 w-3 fill-current" />
          <span>Profile Load</span>
        </button>
      </div>
    </div>
  );
}
