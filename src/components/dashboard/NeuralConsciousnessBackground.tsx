import { memo } from 'react';
import {
  PAGE_BACKGROUND_SLOT_ID,
  PageWatermarkBackground,
} from '@/components/layout/PageWatermarkBackground';

export const DASHBOARD_BACKGROUND_SLOT_ID = PAGE_BACKGROUND_SLOT_ID;

/**
 * Fixed, signature Neural Consciousness background mounted exclusively on the
 * Dashboard route via the shared PageWatermarkBackground architecture.
 */
export const NeuralConsciousnessBackground = memo(
  function NeuralConsciousnessBackground() {
    return (
      <PageWatermarkBackground
        variant="consciousness"
        testId="neural-consciousness-background"
      />
    );
  }
);
