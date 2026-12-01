import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Sparkles } from "lucide-react";

interface Particle {
  id: number;
  angle: number;
  distance: number;
  size: number;
  color: string;
}

interface NewNoteFabProps {
  onClick: () => void;
  className?: string;
}

/**
 * Play a faint, ultra-satisfying organic chime/bubble pop via Web Audio API.
 * Uses zero external assets, strictly client-side, zero latency.
 */
function playSparkleSound() {
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    const now = ctx.currentTime;

    // Upward pentatonic sparkle tone: D5 (587.33Hz) -> A5 (880Hz)
    osc.frequency.setValueAtTime(587.33, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.08);

    // Ultra soft gain envelope (4% volume) to never be intrusive
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.14);
  } catch {
    // Fail silently without disrupting user interaction
  }
}

export function NewNoteFab({ onClick, className = "" }: NewNoteFabProps) {
  const [particles, setParticles] = useState<Particle[]>([]);
  const [showTooltip, setShowTooltip] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isRippling, setIsRippling] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Platform detection for keyboard shortcut display
  const isMac =
    typeof navigator !== "undefined" &&
    /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const shortcutDisplay = isMac ? "⌥N" : "Alt N";

  // Trigger celebration micro-particles and haptic sound
  const triggerBurst = useCallback(() => {
    playSparkleSound();
    setIsRippling(true);
    setTimeout(() => setIsRippling(false), 600);

    const colors = ["#ffffff", "#ffd166", "#a78bfa", "#93c5fd", "#f43f5e"];
    const newParticles: Particle[] = Array.from({ length: 8 }).map((_, i) => ({
      id: Date.now() + i,
      angle: (i * (360 / 8) + (Math.random() * 20 - 10)) * (Math.PI / 180),
      distance: 30 + Math.random() * 24,
      size: 3 + Math.random() * 3,
      color: colors[i % colors.length],
    }));

    setParticles(newParticles);
    setTimeout(() => setParticles([]), 700);
  }, []);

  const handleClick = useCallback(() => {
    triggerBurst();
    onClick();
  }, [onClick, triggerBurst]);

  // Global keyboard shortcut: Option+N / Alt+N or 'n' when not editing
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable ||
          target.closest('[role="dialog"]'));

      // Option+N / Alt+N from anywhere (even when inside other containers if not actively typing)
      if (e.altKey && (e.key.toLowerCase() === "n" || e.code === "KeyN")) {
        e.preventDefault();
        handleClick();
        return;
      }

      // Single 'n' shortcut when resting outside any input field
      if (
        !isInput &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === "n"
      ) {
        e.preventDefault();
        handleClick();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleClick]);

  return (
    <div
      className={`fixed z-40 select-none ${className}`}
      style={{
        bottom: "max(1.5rem, calc(1.5rem + env(safe-area-inset-bottom, 0px)))",
        right: "max(1.5rem, calc(1.5rem + env(safe-area-inset-right, 0px)))",
      }}
    >
      {/* Floating Hover Tooltip */}
      <AnimatePresence>
        {showTooltip && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 450, damping: 26 }}
            role="tooltip"
            className="pointer-events-none absolute bottom-full right-0 mb-3 hidden whitespace-nowrap rounded-xl border border-line/60 bg-surface/90 px-3 py-1.5 text-xs font-medium text-ink shadow-lift backdrop-blur-md sm:flex sm:items-center sm:gap-1.5"
          >
            <span>Create new note</span>
            <kbd className="rounded border border-line bg-surface-2 px-1.5 py-0.5 text-[10px] font-mono text-muted shadow-xs">
              {shortcutDisplay}
            </kbd>
            <div className="absolute -bottom-1 right-6 h-2 w-2 rotate-45 border-b border-r border-line/60 bg-surface/90" />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Radiant Ambient Breathing Glow */}
      <div
        className="pointer-events-none absolute -inset-1.5 -z-10 rounded-full bg-gradient-to-r from-accent via-accent-2 to-accent opacity-40 blur-lg transition-all duration-500 group-hover:opacity-75 group-hover:blur-xl dark:opacity-35"
        style={{
          transform: isHovered ? "scale(1.14)" : "scale(1)",
          filter: isHovered ? "blur(16px)" : "blur(10px)",
        }}
      />

      {/* Main Interactive Magnetic Pill Button */}
      <motion.button
        ref={buttonRef}
        type="button"
        onClick={handleClick}
        onMouseEnter={() => {
          setIsHovered(true);
          setShowTooltip(true);
        }}
        onMouseLeave={() => {
          setIsHovered(false);
          setShowTooltip(false);
        }}
        onFocus={() => setShowTooltip(true)}
        onBlur={() => setShowTooltip(false)}
        aria-label={`Create new note (${shortcutDisplay})`}
        whileHover={{ scale: 1.05, y: -2 }}
        whileTap={{ scale: 0.94, y: 1 }}
        transition={{ type: "spring", stiffness: 420, damping: 22 }}
        className="group relative flex items-center gap-2.5 overflow-hidden rounded-full bg-gradient-to-r from-accent via-accent to-accent-2/90 px-4 py-3 text-white shadow-[0_8px_28px_-4px_rgba(var(--color-accent),0.45),0_3px_10px_rgba(0,0,0,0.14)] ring-1 ring-white/30 backdrop-blur-md transition-[box-shadow,background-position] duration-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-accent/40 active:shadow-[0_4px_14px_-2px_rgba(var(--color-accent),0.4)] sm:px-5 sm:py-3.5"
      >
        {/* Specular Edge Glass Glaze */}
        <div className="pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.45),inset_0_-1.5px_1px_rgba(0,0,0,0.22)]" />

        {/* Dynamic Sweeping Shimmer Beam */}
        <motion.div
          aria-hidden="true"
          animate={{
            x: isHovered ? ["-120%", "220%"] : ["-120%", "-120%"],
          }}
          transition={{
            repeat: isHovered ? Infinity : 0,
            repeatDelay: 0.8,
            duration: 1.2,
            ease: "easeInOut",
          }}
          className="pointer-events-none absolute -inset-y-2 -inset-x-6 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/30 to-transparent blur-[1px]"
        />

        {/* Rotating Plus Icon with Spring Physics */}
        <motion.div
          animate={{ rotate: isHovered ? 90 : 0 }}
          transition={{ type: "spring", stiffness: 360, damping: 20 }}
          className="relative flex h-5 w-5 shrink-0 items-center justify-center"
        >
          <Plus className="h-5 w-5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.25)]" />
        </motion.div>

        {/* Label & Micro-twinkle */}
        <div className="flex items-center gap-1.5">
          <span className="font-brand text-sm font-semibold tracking-wide text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.2)]">
            New Note
          </span>
          <motion.div
            animate={{
              scale: isHovered ? [1, 1.3, 1] : 1,
              rotate: isHovered ? [0, 15, -15, 0] : 0,
            }}
            transition={{
              duration: 0.6,
              repeat: isHovered ? Infinity : 0,
              repeatDelay: 1,
            }}
          >
            <Sparkles className="h-3.5 w-3.5 text-white/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.2)]" />
          </motion.div>
        </div>

        {/* Frosted Glass Keyboard Shortcut Chip */}
        <span
          className="hidden rounded-full border border-white/25 bg-black/15 px-2 py-0.5 text-[10px] font-mono font-medium tracking-wide text-white/90 shadow-[inset_0_1px_1px_rgba(255,255,255,0.15)] backdrop-blur-xs transition group-hover:bg-black/25 sm:inline-block"
          aria-hidden="true"
        >
          {shortcutDisplay}
        </span>

        {/* Click Shockwave Expansion Ring */}
        <AnimatePresence>
          {isRippling && (
            <motion.span
              initial={{ scale: 0.8, opacity: 0.8 }}
              animate={{ scale: 2.2, opacity: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.5, ease: "easeOut" }}
              className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/60 bg-white/20"
            />
          )}
        </AnimatePresence>
      </motion.button>

      {/* Particle Explosions Radiating on Click */}
      <AnimatePresence>
        {particles.map((p) => {
          const targetX = Math.cos(p.angle) * p.distance;
          const targetY = Math.sin(p.angle) * p.distance;

          return (
            <motion.span
              key={p.id}
              initial={{
                x: 0,
                y: 0,
                scale: 1,
                opacity: 1,
              }}
              animate={{
                x: targetX,
                y: targetY,
                scale: 0.1,
                opacity: 0,
              }}
              exit={{ opacity: 0 }}
              transition={{
                duration: 0.55,
                ease: [0.16, 1, 0.3, 1],
              }}
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full shadow-[0_0_8px_currentColor]"
              style={{
                width: p.size,
                height: p.size,
                backgroundColor: p.color,
                color: p.color,
              }}
            />
          );
        })}
      </AnimatePresence>
    </div>
  );
}
