import { useState } from 'react';
import { motion } from 'framer-motion';
import { Server, ArrowRight, Play, Cpu, Layers } from 'lucide-react';

export function NodeJsVisual({ accent = '#6DB36B' }: { accent?: string }) {
  const [streamActive, setStreamActive] = useState(false);
  const [chunkId, setChunkId] = useState(1);

  const pushChunk = () => {
    setStreamActive(true);
    setChunkId((prev) => prev + 1);
    setTimeout(() => setStreamActive(false), 600);
  };

  return (
    <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface/80 p-5 backdrop-blur-sm">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-line pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-2 w-2 rounded-full animate-pulse" style={{ backgroundColor: accent }} />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-muted">
            Libuv Non-Blocking I/O
          </span>
        </div>
        <div className="flex items-center gap-1 font-mono text-[10px] text-muted">
          <Server className="h-3 w-3" />
          <span>Event-Driven</span>
        </div>
      </div>

      {/* Stream Pipeline Visualization */}
      <div className="my-auto py-2">
        <div className="flex items-center justify-between gap-1.5">
          {/* Readable Stream Source */}
          <div className="flex flex-col items-center rounded-lg border border-line bg-surface p-2 text-center">
            <span className="font-mono text-[10px] text-muted">Source</span>
            <span className="font-mono text-xs font-bold text-ink">fs.readStream</span>
          </div>

          <ArrowRight className="h-3.5 w-3.5 text-muted shrink-0" />

          {/* Stream Pipeline Buffer */}
          <div className="relative flex-1 rounded-lg border border-line bg-surface-2/70 p-2 text-center">
            <span className="font-mono text-[10px] text-muted">Transform / Pipe</span>
            <div className="mt-1 flex items-center justify-center gap-1">
              <motion.div
                animate={{
                  x: streamActive ? [0, 8, 0] : 0,
                  opacity: streamActive ? [0.6, 1, 0.6] : 1,
                }}
                className="rounded px-2 py-0.5 font-mono text-[10px] font-semibold text-white"
                style={{ backgroundColor: accent }}
              >
                Chunk #{chunkId} (64KB)
              </motion.div>
            </div>
          </div>

          <ArrowRight className="h-3.5 w-3.5 text-muted shrink-0" />

          {/* Client Destination */}
          <div className="flex flex-col items-center rounded-lg border border-line bg-surface p-2 text-center">
            <span className="font-mono text-[10px] text-muted">Socket</span>
            <span className="font-mono text-xs font-bold text-ink">res.write</span>
          </div>
        </div>

        {/* Libuv Threadpool Status */}
        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {[1, 2, 3, 4].map((t) => (
            <div
              key={t}
              className="flex items-center justify-center gap-1 rounded border border-line bg-surface py-1 font-mono text-[9px]"
            >
              <Cpu className="h-2.5 w-2.5" style={{ color: t === 1 && streamActive ? accent : 'var(--color-muted)' }} />
              <span className={t === 1 && streamActive ? 'font-bold text-ink' : 'text-muted'}>Pool #{t}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-line pt-3 font-mono text-[11px]">
        <span className="text-muted flex items-center gap-1">
          <Layers className="h-3 w-3" />
          Backpressure: Healthy
        </span>
        <button
          type="button"
          onClick={pushChunk}
          className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-white transition hover:opacity-90 active:scale-95"
          style={{ backgroundColor: accent }}
        >
          <Play className="h-3 w-3 fill-current" />
          <span>Stream Chunk</span>
        </button>
      </div>
    </div>
  );
}
