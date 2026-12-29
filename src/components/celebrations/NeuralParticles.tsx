import { useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  CELEBRATION_BUDGETS,
  CELEBRATION_EASING,
  CELEBRATION_TIMINGS,
} from '@/lib/celebrations/celebrationConfig';

interface NeuralParticlesProps {
  celebrationId: string;
  size: number;
  isMobile: boolean;
  colors: {
    red: string;
    emerald: string;
    gold: string;
    silver: string;
  };
}

interface ParticleSpec {
  id: number;
  startX: number;
  startY: number;
  midX: number;
  midY: number;
  endX: number;
  endY: number;
  size: number;
  delay: number;
  duration: number;
  peakOpacity: number;
  colorKey: 'red' | 'emerald' | 'gold' | 'silver';
}

function createSeededRandom(seedInput: string): () => number {
  let hash = 2166136261;
  for (let i = 0; i < seedInput.length; i += 1) {
    hash ^= seedInput.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return () => {
    hash += 0x6d2b79f5;
    let t = Math.imul(hash ^ (hash >>> 15), 1 | hash);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Coherent neural particles emerging from the centered activation core
 * and organizing into the dual-hemisphere formation.
 */
export function NeuralParticles({
  celebrationId,
  size,
  isMobile,
  colors,
}: NeuralParticlesProps) {
  const particles = useMemo<ParticleSpec[]>(() => {
    const count = isMobile
      ? CELEBRATION_BUDGETS.mobileParticles
      : CELEBRATION_BUDGETS.desktopParticles;
    const rand = createSeededRandom(celebrationId);
    const scale = size / 280;
    const colorKeys: Array<ParticleSpec['colorKey']> = ['red', 'silver', 'emerald', 'gold'];

    return Array.from({ length: count }, (_, index) => {
      const angle = (index / count) * Math.PI * 2 + (rand() - 0.5) * 0.4;
      const startRadius = (6 + rand() * 12) * scale;
      const spreadRadius = (62 + rand() * 44) * scale;
      const hemisphereSign = index % 2 === 0 ? -1 : 1;

      return {
        id: index,
        startX: Math.cos(angle) * startRadius,
        startY: Math.sin(angle) * startRadius,
        midX: Math.cos(angle) * spreadRadius,
        midY: Math.sin(angle) * spreadRadius * 0.85,
        endX: hemisphereSign * (18 + rand() * 46) * scale,
        endY: (rand() - 0.5) * 58 * scale,
        size: (2.6 + rand() * 2.8) * Math.max(0.85, scale),
        delay: CELEBRATION_TIMINGS.stage2StartSec + rand() * 0.14,
        duration: 0.56 + rand() * 0.24,
        peakOpacity: 0.62 + rand() * 0.34,
        colorKey: colorKeys[index % colorKeys.length],
      };
    });
  }, [celebrationId, isMobile, size]);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
      {particles.map((p) => (
        <motion.span
          key={p.id}
          className="absolute rounded-full"
          style={{
            width: p.size,
            height: p.size,
            backgroundColor: colors[p.colorKey],
          }}
          initial={{ x: p.startX, y: p.startY, scale: 0.3, opacity: 0 }}
          animate={{
            x: [p.startX, p.midX, p.endX],
            y: [p.startY, p.midY, p.endY],
            scale: [0.3, 1.15, 0.45],
            opacity: [0, p.peakOpacity, 0],
          }}
          transition={{
            duration: p.duration,
            delay: p.delay,
            ease: CELEBRATION_EASING.synapticFlow,
            times: [0, 0.42, 1],
          }}
        />
      ))}
    </div>
  );
}
