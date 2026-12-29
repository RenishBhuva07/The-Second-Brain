import { createContext, useContext } from 'react';
import type { NeuralCelebrationContextValue } from '@/lib/celebrations/celebrationConfig';

export const NeuralCelebrationContext = createContext<NeuralCelebrationContextValue | null>(null);

const NOOP_CELEBRATION_CONTEXT: NeuralCelebrationContextValue = {
  isCelebrating: false,
  beginLearningPresentation: () => '',
  cancelLearningPresentation: () => {},
  triggerNeuralIgnition: () => false,
  isCelebratingNote: () => false,
  clearCelebrations: () => {},
};

/**
 * Access the Neural Celebration System.
 * Returns a safe no-op fallback when rendered outside NeuralCelebrationProvider.
 */
export function useNeuralCelebration(): NeuralCelebrationContextValue {
  const ctx = useContext(NeuralCelebrationContext);
  return ctx ?? NOOP_CELEBRATION_CONTEXT;
}
