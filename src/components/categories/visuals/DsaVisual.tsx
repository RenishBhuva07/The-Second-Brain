import { useState } from 'react';
import { motion } from 'framer-motion';
import { Play, RotateCcw, Activity } from 'lucide-react';

const INITIAL_ARRAY = [4, 9, 15, 23, 42, 67, 88, 95];
const TARGET = 42;

export function DsaVisual({ accent = '#8067F5' }: { accent?: string }) {
  const [step, setStep] = useState(0);

  // Binary search steps for 42:
  // Step 0: L=0, R=7, Mid=3 (val: 23). 23 < 42 -> go right
  // Step 1: L=4, R=7, Mid=5 (val: 67). 67 > 42 -> go left
  // Step 2: L=4, R=4, Mid=4 (val: 42). Found!
  const searchSteps = [
    { low: 0, high: 7, mid: 3, label: 'L=0, R=7 • Mid=3 (val: 23 < 42) → Search Right', found: false },
    { low: 4, high: 7, mid: 5, label: 'L=4, R=7 • Mid=5 (val: 67 > 42) → Search Left', found: false },
    { low: 4, high: 4, mid: 4, label: 'L=4, R=4 • Mid=4 (val: 42 == 42) → Match Found!', found: true },
  ];

  const current = searchSteps[step];

  const handleNext = () => {
    setStep((prev) => (prev + 1) % searchSteps.length);
  };

  const handleReset = () => {
    setStep(0);
  };

  return (
    <div className="relative flex h-full min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface/80 p-4 backdrop-blur-sm sm:p-5">
      {/* Top Bar: Metaphor Badge & Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-2 w-2 shrink-0 rounded-full animate-pulse" style={{ backgroundColor: accent }} />
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-muted">
            Algorithm Step Trace
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="rounded bg-surface-2 px-2 py-0.5 font-mono text-[11px] font-medium text-ink">
            Target: <span style={{ color: accent }}>{TARGET}</span>
          </span>
          <span className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-muted">
            O(log n)
          </span>
        </div>
      </div>

      {/* Visual Array Grid */}
      <div className="my-auto min-w-0 py-3">
        <div className="scrollbar-thin overflow-x-auto pb-1">
          <div className="grid min-w-[260px] grid-cols-8 gap-1.5 sm:min-w-0">
            {INITIAL_ARRAY.map((num, idx) => {
              const isMid = idx === current.mid;
              const inRange = idx >= current.low && idx <= current.high;
              const isTarget = current.found && idx === current.mid;

              return (
                <div key={idx} className="flex flex-col items-center gap-1.5">
                  <span className="font-mono text-[10px] text-muted">{idx}</span>
                  <motion.div
                    layout
                    animate={{
                      scale: isMid ? 1.08 : 1,
                      borderColor: isTarget ? '#10B981' : isMid ? accent : 'var(--color-line)',
                    }}
                    className={`flex h-11 w-full items-center justify-center rounded-lg border font-mono text-xs font-bold transition-colors ${
                      isTarget
                        ? 'bg-emerald-500/15 text-emerald-500 font-extrabold shadow-sm'
                        : isMid
                          ? 'bg-surface-2 shadow-sm font-extrabold'
                          : inRange
                            ? 'bg-surface text-ink'
                            : 'bg-surface-2/40 text-muted opacity-40'
                    }`}
                    style={{
                      color: isTarget ? '#10B981' : isMid ? accent : undefined,
                    }}
                  >
                    {num}
                  </motion.div>
                  <div className="h-4 flex items-center justify-center">
                    {idx === current.low && idx === current.high ? (
                      <span className="font-mono text-[10px] font-bold" style={{ color: accent }}>L,R</span>
                    ) : idx === current.low ? (
                      <span className="font-mono text-[10px] font-bold text-muted">L</span>
                    ) : idx === current.high ? (
                      <span className="font-mono text-[10px] font-bold text-muted">R</span>
                    ) : idx === current.mid ? (
                      <span className="font-mono text-[10px] font-bold" style={{ color: accent }}>M</span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Step telemetry readout */}
        <div className="mt-3 rounded-lg border border-line bg-surface-2/60 px-3 py-2">
          <p className="flex items-start gap-2 font-mono text-xs leading-relaxed text-ink">
            <Activity className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: accent }} />
            <span className="min-w-0 break-words">{current.label}</span>
          </p>
        </div>
      </div>

      {/* Footer Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
        <span className="font-mono text-[11px] text-muted">
          Step {step + 1} of {searchSteps.length}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleReset}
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
            <span>Next Step</span>
          </button>
        </div>
      </div>
    </div>
  );
}
