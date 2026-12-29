/**
 * Centralized configuration and types for the Neural Celebration System (Neural Ignition).
 */

export interface NeuralCelebrationEvent {
  id: string;
  operationId: string;
  noteId?: string;
  slug?: string;
  noteTitle?: string;
}

export interface TriggerNeuralIgnitionInput {
  operationId: string;
  noteId?: string;
  slug?: string;
  noteTitle?: string;
  guardId?: string;
  isPreview?: boolean;
}

export interface NeuralCelebrationContextValue {
  isCelebrating: boolean;
  beginLearningPresentation: (noteKeys: string[]) => string;
  cancelLearningPresentation: (guardId: string) => void;
  triggerNeuralIgnition: (input: TriggerNeuralIgnitionInput) => boolean;
  isCelebratingNote: (noteIdOrSlug: string) => boolean;
  clearCelebrations: () => void;
}

export const CELEBRATION_TIMINGS = {
  /** Total lifecycle duration (3,400 ms) before unmounting temporary celebration DOM */
  totalDurationMs: 3400,
  /** Stage 1: Neural energy core activation (0–240 ms) */
  stage1DurationSec: 0.24,
  /** Stage 2: Synaptic ripple & particle emergence (110–590 ms) */
  stage2StartSec: 0.11,
  /** Stage 3: Neural hemisphere formation & pulse propagation (340–1,050 ms) */
  stage3StartSec: 0.34,
  /** Stage 4: Knowledge acquired message reveal (1,050–1,250 ms) */
  stage4StartSec: 1.05,
  stage4DurationSec: 0.2,
  /** Stage 5: Final coordinated dissolve after 1.8 s hold (3,050–3,400 ms) */
  stage5StartSec: 3.05,
  /** Reduced-motion static indicator duration */
  reducedMotionDurationMs: 1400,
  /** Safety fallback buffer beyond animation duration before force-completing */
  completionFallbackBufferMs: 140,
} as const;

export const CELEBRATION_REVEAL_TIMINGS = {
  /** Duration for each revealed Learned badge / revision control (250–350 ms) */
  controlRevealDurationSec: 0.28,
  /** Stagger delay between sequential revision controls (70–90 ms) */
  controlStaggerSec: 0.08,
  /** Subtle upward settling offset in px (6–8 px) */
  controlOffsetYPx: 7,
  /** Reduced-motion opacity-only transition duration */
  reducedMotionRevealDurationSec: 0.18,
} as const;

export const CELEBRATION_SPRINGS = {
  coreExpand: {
    type: 'spring' as const,
    stiffness: 320,
    damping: 24,
    mass: 0.75,
  },
  formationReveal: {
    type: 'spring' as const,
    stiffness: 260,
    damping: 22,
    mass: 0.85,
  },
} as const;

export const CELEBRATION_EASING = {
  organicOut: [0.16, 1, 0.3, 1] as const,
  synapticFlow: [0.22, 1, 0.36, 1] as const,
  gentleInOut: [0.4, 0, 0.2, 1] as const,
};

export const CELEBRATION_BUDGETS = {
  desktopParticles: 30,
  mobileParticles: 16,
  maxTrackedOperations: 120,
  mobileBreakpointPx: 640,
} as const;

export const CELEBRATION_DIMENSIONS = {
  /** Responsive viewport-centered formation size */
  formationSizeDesktopPx: 280,
  formationSizeMobilePx: 200,
  layerZIndexClass: 'z-[130]',
} as const;
