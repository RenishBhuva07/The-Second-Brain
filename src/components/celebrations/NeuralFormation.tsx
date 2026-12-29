import { motion } from 'framer-motion';
import {
  CELEBRATION_EASING,
  CELEBRATION_SPRINGS,
  CELEBRATION_TIMINGS,
} from '@/lib/celebrations/celebrationConfig';

interface NeuralFormationProps {
  celebrationId: string;
  size: number;
  colors: {
    red: string;
    emerald: string;
    gold: string;
    silver: string;
    ink: string;
  };
}

/**
 * Dual-hemisphere brain-inspired neural network geometry,
 * harmonized with The Second Brain's neural-consciousness identity.
 */
const LEFT_HEMISPHERE_PATH =
  'M 57 22 C 57 14, 46 10, 38 14 C 31 17, 27 23, 25 29 C 19 28, 13 31, 10 38 C 7 44, 9 52, 13 56 C 8 62, 8 71, 14 77 C 20 83, 28 84, 34 83 C 38 90, 46 93, 55 90 C 57 89, 57 86, 57 82 Z';

const RIGHT_HEMISPHERE_PATH =
  'M 63 22 C 63 14, 74 10, 82 14 C 89 17, 93 23, 95 29 C 101 28, 107 31, 110 38 C 113 44, 111 52, 107 56 C 112 62, 112 71, 106 77 C 100 83, 92 84, 86 83 C 82 90, 74 93, 65 90 C 63 89, 63 86, 63 82 Z';

const SYNAPTIC_PATHS = [
  // Left hemisphere internal pathways
  { id: 'l1', d: 'M 42 22 L 28 34 L 22 50', delay: 0.04 },
  { id: 'l2', d: 'M 28 34 L 44 44 L 38 62', delay: 0.09 },
  { id: 'l3', d: 'M 22 50 L 26 70 L 44 74', delay: 0.14 },
  { id: 'l4', d: 'M 44 44 L 54 52', delay: 0.18 },
  // Corpus callosum cross-hemisphere bridges
  { id: 'c1', d: 'M 49 34 Q 60 30 71 34', delay: 0.2 },
  { id: 'c2', d: 'M 54 52 Q 60 50 66 52', delay: 0.24 },
  { id: 'c3', d: 'M 49 68 Q 60 72 71 68', delay: 0.28 },
  // Right hemisphere internal pathways
  { id: 'r1', d: 'M 78 22 L 92 34 L 98 50', delay: 0.06 },
  { id: 'r2', d: 'M 92 34 L 76 44 L 82 62', delay: 0.11 },
  { id: 'r3', d: 'M 98 50 L 94 70 L 76 74', delay: 0.16 },
  { id: 'r4', d: 'M 76 44 L 66 52', delay: 0.19 },
];

const NEURAL_NODES = [
  { id: 'n1', cx: 42, cy: 22, r: 2.3, delay: 0.05, tone: 'red' as const },
  { id: 'n2', cx: 28, cy: 34, r: 2.6, delay: 0.1, tone: 'silver' as const },
  { id: 'n3', cx: 22, cy: 50, r: 2.2, delay: 0.15, tone: 'emerald' as const },
  { id: 'n4', cx: 44, cy: 44, r: 2.7, delay: 0.14, tone: 'gold' as const },
  { id: 'n5', cx: 38, cy: 62, r: 2.2, delay: 0.2, tone: 'silver' as const },
  { id: 'n6', cx: 26, cy: 70, r: 2.1, delay: 0.22, tone: 'red' as const },
  { id: 'n7', cx: 44, cy: 74, r: 2.3, delay: 0.26, tone: 'emerald' as const },
  { id: 'n8', cx: 78, cy: 22, r: 2.3, delay: 0.07, tone: 'red' as const },
  { id: 'n9', cx: 92, cy: 34, r: 2.6, delay: 0.12, tone: 'silver' as const },
  { id: 'n10', cx: 98, cy: 50, r: 2.2, delay: 0.17, tone: 'emerald' as const },
  { id: 'n11', cx: 76, cy: 44, r: 2.7, delay: 0.16, tone: 'gold' as const },
  { id: 'n12', cx: 82, cy: 62, r: 2.2, delay: 0.21, tone: 'silver' as const },
  { id: 'n13', cx: 94, cy: 70, r: 2.1, delay: 0.24, tone: 'red' as const },
  { id: 'n14', cx: 76, cy: 74, r: 2.3, delay: 0.28, tone: 'emerald' as const },
];

/**
 * Stage 3: Signature dual-hemisphere neural formation with progressive
 * synaptic linework, illuminated nodes, and emerald knowledge transition.
 */
export function NeuralFormation({
  celebrationId,
  size,
  colors,
}: NeuralFormationProps) {
  const s3 = CELEBRATION_TIMINGS.stage3StartSec;
  const s4 = CELEBRATION_TIMINGS.stage4StartSec;
  const gradId = `neural-grad-${celebrationId}`;
  const coreGlowId = `neural-core-${celebrationId}`;

  return (
    <motion.div
      aria-hidden="true"
      className="relative flex items-center justify-center"
      style={{ width: size, height: size }}
      initial={{ opacity: 0, scale: 0.72 }}
      animate={{
        opacity: [0, 1, 1],
        scale: [0.72, 1.03, 1],
      }}
      transition={{
        opacity: { duration: 0.26, delay: s3, ease: CELEBRATION_EASING.organicOut },
        scale: { ...CELEBRATION_SPRINGS.formationReveal, delay: s3 },
      }}
    >
      <svg
        viewBox="0 0 120 108"
        className="h-full w-full overflow-visible"
        fill="none"
      >
        <defs>
          <linearGradient id={gradId} x1="12" y1="14" x2="108" y2="92" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={colors.red} />
            <stop offset="52%" stopColor={colors.silver} />
            <stop offset="100%" stopColor={colors.emerald} />
          </linearGradient>
          <radialGradient id={coreGlowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={colors.emerald} stopOpacity="0.26" />
            <stop offset="55%" stopColor={colors.red} stopOpacity="0.1" />
            <stop offset="100%" stopColor={colors.emerald} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Subtle dimensional ambient aura inside SVG (no CSS blur filter) */}
        <motion.circle
          cx="60"
          cy="52"
          r="46"
          fill={`url(#${coreGlowId})`}
          initial={{ opacity: 0, scale: 0.7 }}
          animate={{ opacity: [0, 0.9, 0.65], scale: [0.7, 1.06, 1] }}
          transition={{ duration: 0.7, delay: s3 + 0.08, ease: CELEBRATION_EASING.organicOut }}
        />

        {/* Subtle 3D depth offset silhouette */}
        <g transform="translate(0, 1.5)" opacity="0.18">
          <path d={LEFT_HEMISPHERE_PATH} stroke={colors.ink} strokeWidth="2.2" strokeLinecap="round" />
          <path d={RIGHT_HEMISPHERE_PATH} stroke={colors.ink} strokeWidth="2.2" strokeLinecap="round" />
        </g>

        {/* Left & Right Hemispheres */}
        <motion.path
          d={LEFT_HEMISPHERE_PATH}
          stroke={`url(#${gradId})`}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0, opacity: 0.25 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.48, delay: s3, ease: CELEBRATION_EASING.organicOut }}
        />
        <motion.path
          d={RIGHT_HEMISPHERE_PATH}
          stroke={`url(#${gradId})`}
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0, opacity: 0.25 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.48, delay: s3 + 0.04, ease: CELEBRATION_EASING.organicOut }}
        />

        {/* Central fissure pulse */}
        <motion.line
          x1="60"
          y1="20"
          x2="60"
          y2="84"
          stroke={colors.silver}
          strokeWidth="1.15"
          strokeDasharray="3 4"
          strokeLinecap="round"
          initial={{ opacity: 0, pathLength: 0 }}
          animate={{ opacity: [0, 0.85, 0.55], pathLength: 1 }}
          transition={{ duration: 0.45, delay: s3 + 0.12, ease: CELEBRATION_EASING.synapticFlow }}
        />

        {/* Synaptic connections drawing sequentially */}
        {SYNAPTIC_PATHS.map((synapse) => (
          <motion.path
            key={synapse.id}
            d={synapse.d}
            stroke={colors.silver}
            strokeWidth="1.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: [0, 0.9, 0.72] }}
            transition={{
              duration: 0.38,
              delay: s3 + synapse.delay,
              ease: CELEBRATION_EASING.synapticFlow,
            }}
          />
        ))}

        {/* Controlled emerald energy pulse sweeping across bridges into Stage 4 */}
        {SYNAPTIC_PATHS.filter((p) => p.id.startsWith('c')).map((bridge) => (
          <motion.path
            key={`pulse-${bridge.id}`}
            d={bridge.d}
            stroke={colors.emerald}
            strokeWidth="1.8"
            strokeLinecap="round"
            initial={{ pathLength: 0.25, pathOffset: 0, opacity: 0 }}
            animate={{
              pathOffset: [0, 0.75],
              opacity: [0, 0.95, 0],
            }}
            transition={{
              duration: 0.44,
              delay: s4 - 0.18,
              ease: CELEBRATION_EASING.synapticFlow,
            }}
          />
        ))}

        {/* Illuminated neural nodes */}
        {NEURAL_NODES.map((node) => (
          <motion.circle
            key={node.id}
            cx={node.cx}
            cy={node.cy}
            r={node.r}
            fill={colors[node.tone]}
            initial={{ scale: 0, opacity: 0 }}
            animate={{
              scale: [0, 1.35, 1],
              opacity: [0, 1, 0.92],
            }}
            transition={{
              duration: 0.32,
              delay: s3 + node.delay,
              ease: CELEBRATION_EASING.organicOut,
            }}
          />
        ))}
      </svg>
    </motion.div>
  );
}
