import { useState } from 'react';
import { motion } from 'framer-motion';
import { Play, RotateCcw, Clock } from 'lucide-react';

export function JavaScriptVisual({ accent = '#E8A43A' }: { accent?: string }) {
  const [phase, setPhase] = useState(0);

  const loopPhases = [
    {
      callStack: ['main()', 'fetchData()'],
      microtasks: ['Promise.then()'],
      macrotasks: ['setTimeout(cb)'],
      message: 'Synchronous execution in Call Stack',
    },
    {
      callStack: ['Promise.then()'],
      microtasks: [],
      macrotasks: ['setTimeout(cb)'],
      message: 'Draining Microtask Queue before next tick',
    },
    {
      callStack: ['setTimeout callback()'],
      microtasks: [],
      macrotasks: [],
      message: 'Event loop dequeues timer Macrotask',
    },
  ];

  const current = loopPhases[phase];

  const handleNext = () => {
    setPhase((prev) => (prev + 1) % loopPhases.length);
  };

  return (
    <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface/80 p-5 backdrop-blur-sm">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-line pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-2 w-2 rounded-full animate-pulse" style={{ backgroundColor: accent }} />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-muted">
            Event Loop Architecture
          </span>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[10px] text-muted">
          <Clock className="h-3 w-3" />
          <span>V8 Runtime</span>
        </div>
      </div>

      {/* Visual columns: Call Stack & Queues */}
      <div className="my-auto grid grid-cols-3 gap-2 py-2">
        {/* Call Stack */}
        <div className="flex flex-col rounded-lg border border-line bg-surface p-2">
          <span className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
            Call Stack
          </span>
          <div className="flex flex-1 flex-col-reverse justify-start gap-1">
            {current.callStack.map((fn, idx) => (
              <motion.div
                key={fn + idx}
                layout
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded border border-line bg-surface-2 px-1.5 py-1 font-mono text-[10px] font-semibold text-ink"
                style={{ borderColor: idx === current.callStack.length - 1 ? accent : undefined }}
              >
                {fn}
              </motion.div>
            ))}
          </div>
        </div>

        {/* Microtask Queue */}
        <div className="flex flex-col rounded-lg border border-line bg-surface p-2">
          <span className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
            Microtasks
          </span>
          <div className="flex flex-1 flex-col justify-start gap-1">
            {current.microtasks.length > 0 ? (
              current.microtasks.map((task) => (
                <div
                  key={task}
                  className="rounded border border-line bg-amber-500/10 px-1.5 py-1 font-mono text-[10px] text-amber-600 dark:text-amber-400"
                >
                  {task}
                </div>
              ))
            ) : (
              <span className="font-mono text-[10px] text-muted italic">empty</span>
            )}
          </div>
        </div>

        {/* Macrotask Queue */}
        <div className="flex flex-col rounded-lg border border-line bg-surface p-2">
          <span className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
            Task Queue
          </span>
          <div className="flex flex-1 flex-col justify-start gap-1">
            {current.macrotasks.length > 0 ? (
              current.macrotasks.map((task) => (
                <div
                  key={task}
                  className="rounded border border-line bg-surface-2 px-1.5 py-1 font-mono text-[10px] text-muted"
                >
                  {task}
                </div>
              ))
            ) : (
              <span className="font-mono text-[10px] text-muted italic">empty</span>
            )}
          </div>
        </div>
      </div>

      {/* Status Bar */}
      <div className="rounded border border-line bg-surface-2/60 px-2.5 py-1.5 font-mono text-[11px] text-ink">
        <span style={{ color: accent }}>&gt;&gt;</span> {current.message}
      </div>

      {/* Footer Controls */}
      <div className="flex items-center justify-between border-t border-line pt-3">
        <span className="font-mono text-[11px] text-muted">Tick {phase + 1} / 3</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPhase(0)}
            className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface text-muted transition hover:text-ink hover:bg-surface-2"
            title="Reset"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={handleNext}
            className="flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-white transition hover:opacity-90 active:scale-95"
            style={{ backgroundColor: accent }}
          >
            <Play className="h-3 w-3 fill-current" />
            <span>Next Tick</span>
          </button>
        </div>
      </div>
    </div>
  );
}
