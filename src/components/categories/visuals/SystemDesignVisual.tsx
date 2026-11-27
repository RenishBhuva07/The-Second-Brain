import { useState } from 'react';
import { motion } from 'framer-motion';
import { Network, Database, Zap, RefreshCw } from 'lucide-react';

export function SystemDesignVisual({ accent = '#E0708C' }: { accent?: string }) {
  const [cacheHit, setCacheHit] = useState(true);
  const [pinging, setPinging] = useState(false);

  const simulateTraffic = () => {
    setPinging(true);
    setCacheHit((prev) => !prev);
    setTimeout(() => setPinging(false), 500);
  };

  return (
    <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface/80 p-5 backdrop-blur-sm">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-line pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-2 w-2 rounded-full animate-pulse" style={{ backgroundColor: accent }} />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-muted">
            Distributed Topologies
          </span>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[10px] text-muted">
          <Network className="h-3 w-3" />
          <span>High-Availability</span>
        </div>
      </div>

      {/* Network Nodes Graph */}
      <div className="my-auto py-2">
        <div className="flex items-center justify-between gap-1.5">
          {/* Client / Ingress */}
          <div className="flex flex-col items-center rounded-lg border border-line bg-surface p-2 text-center">
            <span className="font-mono text-[9px] text-muted">Edge Ingress</span>
            <span className="font-mono text-[11px] font-bold text-ink">Client Traffic</span>
          </div>

          <div className="h-px flex-1 bg-line relative">
            {pinging && (
              <motion.div
                initial={{ left: '0%' }}
                animate={{ left: '100%' }}
                transition={{ duration: 0.4 }}
                className="absolute -top-1 h-2 w-2 rounded-full"
                style={{ backgroundColor: accent }}
              />
            )}
          </div>

          {/* Load Balancer */}
          <div className="flex flex-col items-center rounded-lg border border-line bg-surface p-2 text-center shadow-xs">
            <span className="font-mono text-[9px] text-muted">Layer 7</span>
            <span className="font-mono text-[11px] font-bold text-ink">Load Balancer</span>
          </div>

          <div className="h-px flex-1 bg-line" />

          {/* Service Cluster */}
          <div className="flex flex-col gap-1.5">
            {/* Redis Cache */}
            <div
              className={`flex items-center gap-1.5 rounded border px-2 py-1 font-mono text-[10px] font-semibold transition-colors ${
                cacheHit
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : 'border-line bg-surface-2 text-muted'
              }`}
            >
              <Zap className="h-3 w-3" />
              <span>Redis Cache ({cacheHit ? 'HIT 0.8ms' : 'MISS'})</span>
            </div>

            {/* DB Cluster */}
            <div className="flex items-center gap-1.5 rounded border border-line bg-surface px-2 py-1 font-mono text-[10px] text-ink">
              <Database className="h-3 w-3" style={{ color: accent }} />
              <span>PostgreSQL Cluster</span>
            </div>
          </div>
        </div>

        {/* Telemetry bar */}
        <div className="mt-3 flex items-center justify-between rounded-lg border border-line bg-surface-2/60 px-3 py-1.5 font-mono text-[11px]">
          <span className="text-muted">SLO Availability</span>
          <span className="font-bold text-ink">99.99% • Multi-Region</span>
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-line pt-3 font-mono text-[11px]">
        <span className="text-muted">Simulate Request: {cacheHit ? 'Cache Hit' : 'DB Fallback'}</span>
        <button
          type="button"
          onClick={simulateTraffic}
          className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-white transition hover:opacity-90 active:scale-95"
          style={{ backgroundColor: accent }}
        >
          <RefreshCw className={`h-3 w-3 ${pinging ? 'animate-spin' : ''}`} />
          <span>Send Traffic</span>
        </button>
      </div>
    </div>
  );
}
