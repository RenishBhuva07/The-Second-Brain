import { useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Pencil } from 'lucide-react';

interface FloatingEditNoteButtonProps {
  onClick: () => void;
  className?: string;
}

/**
 * Desktop-only circular floating edit button anchored at the top-right of the
 * viewport, matching NewNoteFab's fixed positioning, theme-aware gradient,
 * ambient glow, specular glaze, and spring interactions.
 */
export function FloatingEditNoteButton({
  onClick,
  className = '',
}: FloatingEditNoteButtonProps) {
  const [isHovered, setIsHovered] = useState(false);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`fixed z-40 hidden select-none lg:block ${className}`}
      style={{
        top: 'max(0.75rem, calc(0.75rem + env(safe-area-inset-top, 0px)))',
        right: 'max(1.5rem, calc(1.5rem + env(safe-area-inset-right, 0px)))',
      }}
    >
      {/* Radiant Ambient Breathing Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-1.5 -z-10 rounded-full bg-gradient-to-r from-accent via-accent-2 to-accent opacity-40 blur-lg transition-all duration-500 dark:opacity-35"
        style={{
          transform: isHovered ? 'scale(1.14)' : 'scale(1)',
          filter: isHovered ? 'blur(16px)' : 'blur(10px)',
        }}
      />

      {/* Interactive Circular Button */}
      <motion.button
        type="button"
        onClick={onClick}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        aria-label="Edit note"
        title="Edit note"
        whileHover={{ scale: 1.05, y: -2 }}
        whileTap={{ scale: 0.94, y: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 22 }}
        className="group relative flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-r from-accent via-accent to-accent-2/90 text-white shadow-[0_8px_28px_-4px_rgba(var(--color-accent),0.45),0_3px_10px_rgba(0,0,0,0.14)] ring-1 ring-white/30 backdrop-blur-md transition-[box-shadow,background-position] duration-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-accent/40 active:shadow-[0_4px_14px_-2px_rgba(var(--color-accent),0.4)]"
      >
        {/* Expand interactive hit target to >=44px while keeping button visually compact */}
        <span aria-hidden="true" className="absolute -inset-1 rounded-full" />

        {/* Specular Edge Glass Glaze */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.45),inset_0_-1.5px_1px_rgba(0,0,0,0.22)]"
        />

        {/* Dynamic Sweeping Shimmer Beam (clipped to circle without clipping hit target) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
        >
          <motion.div
            animate={{
              x: isHovered ? ['-120%', '220%'] : ['-120%', '-120%'],
            }}
            transition={{
              repeat: isHovered ? Infinity : 0,
              repeatDelay: 0.8,
              duration: 1.2,
              ease: 'easeInOut',
            }}
            className="pointer-events-none absolute -inset-y-2 -inset-x-6 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/30 to-transparent blur-[1px]"
          />
        </div>

        <Pencil
          className="relative h-4 w-4 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.25)]"
          aria-hidden="true"
        />
      </motion.button>
    </div>,
    document.body
  );
}
