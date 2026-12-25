import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Plus, Sparkles } from 'lucide-react';

export interface AddQuestionButtonProps {
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Signature Add Question pill button matching the New Note FAB visual language
 * (ReagaVintage typography, theme-aware gradient, glass border, and ambient glow).
 */
export function AddQuestionButton({
  onClick,
  disabled = false,
  className = '',
}: AddQuestionButtonProps) {
  const [isHovered, setIsHovered] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={disabled}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      whileHover={prefersReducedMotion || disabled ? undefined : { scale: 1.03, y: -1 }}
      whileTap={prefersReducedMotion || disabled ? undefined : { scale: 0.96, y: 0.5 }}
      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
      className={`group relative inline-flex shrink-0 items-center gap-1.5 overflow-hidden rounded-full bg-gradient-to-r from-accent via-accent to-accent-2/90 px-3.5 py-2 text-white shadow-[0_6px_20px_-4px_rgba(var(--color-accent),0.45),0_2px_8px_rgba(0,0,0,0.14)] ring-1 ring-white/30 backdrop-blur-md transition-[box-shadow,opacity] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 sm:px-4 ${className}`}
    >
      {/* Specular Edge Glass Glaze */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.45),inset_0_-1.5px_1px_rgba(0,0,0,0.2)]"
      />

      {/* Subtle Sweeping Shimmer */}
      {!prefersReducedMotion && (
        <motion.span
          aria-hidden="true"
          animate={{
            x: isHovered ? ['-130%', '230%'] : ['-130%', '-130%'],
          }}
          transition={{
            duration: 1.0,
            ease: 'easeInOut',
          }}
          className="pointer-events-none absolute -inset-y-2 -inset-x-6 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/25 to-transparent blur-[1px]"
        />
      )}

      <Plus
        className="relative h-3.5 w-3.5 shrink-0 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.25)] transition-transform duration-200 group-hover:rotate-90 motion-reduce:transition-none motion-reduce:group-hover:rotate-0"
        aria-hidden="true"
      />

      <span className="relative font-brand text-xs font-semibold tracking-wide text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.2)] sm:text-[13px]">
        Add Question
      </span>

      <Sparkles
        className="relative h-3 w-3 shrink-0 text-white/85 drop-shadow-[0_1px_2px_rgba(0,0,0,0.2)]"
        aria-hidden="true"
      />
    </motion.button>
  );
}
