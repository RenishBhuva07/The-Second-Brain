import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, useReducedMotion } from 'framer-motion';
import { NeuralCelebrationContext } from '@/hooks/useNeuralCelebration';
import {
  CELEBRATION_BUDGETS,
  CELEBRATION_DIMENSIONS,
  CELEBRATION_TIMINGS,
  type NeuralCelebrationContextValue,
  type NeuralCelebrationEvent,
  type TriggerNeuralIgnitionInput,
} from '@/lib/celebrations/celebrationConfig';
import { NeuralIgnition } from './NeuralIgnition';

interface PendingPresentationGuard {
  id: string;
  keys: string[];
}

export function NeuralCelebrationProvider({ children }: { children: ReactNode }) {
  const [pendingGuard, setPendingGuard] = useState<PendingPresentationGuard | null>(null);
  const [activeCelebration, setActiveCelebration] = useState<NeuralCelebrationEvent | null>(null);
  const timerRef = useRef<number | null>(null);
  const guardSeqRef = useRef(0);
  const celebratedOpsRef = useRef<string[]>([]);
  const celebratedSetRef = useRef<Set<string>>(new Set());
  const shouldReduceMotion = useReducedMotion();
  const { pathname } = useLocation();
  const prevPathnameRef = useRef(pathname);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clearCelebrations = useCallback(() => {
    clearTimer();
    setPendingGuard(null);
    setActiveCelebration(null);
  }, [clearTimer]);

  const handleComplete = useCallback(
    (id: string) => {
      clearTimer();
      setActiveCelebration((prev) => (prev?.id === id ? null : prev));
    },
    [clearTimer]
  );

  useEffect(() => {
    if (prevPathnameRef.current !== pathname) {
      prevPathnameRef.current = pathname;
      clearCelebrations();
    }
  }, [pathname, clearCelebrations]);

  useEffect(() => () => clearTimer(), [clearTimer]);

  const beginLearningPresentation = useCallback((noteKeys: string[]): string => {
    guardSeqRef.current += 1;
    const id = `guard-${guardSeqRef.current}`;
    const keys = noteKeys.filter(Boolean);
    setPendingGuard({ id, keys });
    return id;
  }, []);

  const cancelLearningPresentation = useCallback((guardId: string) => {
    if (!guardId) return;
    setPendingGuard((prev) => (prev?.id === guardId ? null : prev));
  }, []);

  const triggerNeuralIgnition = useCallback(
    (input: TriggerNeuralIgnitionInput): boolean => {
      if (input.guardId) {
        setPendingGuard((prev) => (prev?.id === input.guardId ? null : prev));
      }
      if (!input.operationId) return false;
      if (!input.isPreview && celebratedSetRef.current.has(input.operationId)) {
        return false;
      }

      if (!input.isPreview) {
        celebratedSetRef.current.add(input.operationId);
        celebratedOpsRef.current.push(input.operationId);
        if (celebratedOpsRef.current.length > CELEBRATION_BUDGETS.maxTrackedOperations) {
          const evicted = celebratedOpsRef.current.shift();
          if (evicted) celebratedSetRef.current.delete(evicted);
        }
      }

      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `neural-ignition-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      clearTimer();
      setActiveCelebration({
        id,
        operationId: input.operationId,
        noteId: input.noteId,
        slug: input.slug,
        noteTitle: input.noteTitle,
      });

      const durationMs = shouldReduceMotion
        ? CELEBRATION_TIMINGS.reducedMotionDurationMs
        : CELEBRATION_TIMINGS.totalDurationMs;

      if (typeof window !== 'undefined') {
        timerRef.current = window.setTimeout(() => {
          handleComplete(id);
        }, durationMs + CELEBRATION_TIMINGS.completionFallbackBufferMs);
      }

      return true;
    },
    [clearTimer, handleComplete, shouldReduceMotion]
  );

  const isCelebratingNote = useCallback(
    (noteIdOrSlug: string): boolean => {
      if (!noteIdOrSlug) return false;
      if (pendingGuard?.keys.includes(noteIdOrSlug)) {
        return true;
      }
      if (!activeCelebration) return false;
      return (
        activeCelebration.noteId === noteIdOrSlug ||
        activeCelebration.slug === noteIdOrSlug
      );
    },
    [pendingGuard, activeCelebration]
  );

  const value = useMemo<NeuralCelebrationContextValue>(
    () => ({
      isCelebrating: activeCelebration !== null,
      beginLearningPresentation,
      cancelLearningPresentation,
      triggerNeuralIgnition,
      isCelebratingNote,
      clearCelebrations,
    }),
    [
      activeCelebration,
      beginLearningPresentation,
      cancelLearningPresentation,
      triggerNeuralIgnition,
      isCelebratingNote,
      clearCelebrations,
    ]
  );

  return (
    <NeuralCelebrationContext.Provider value={value}>
      {children}
      {typeof document !== 'undefined' &&
        activeCelebration &&
        createPortal(
          <div
            data-testid="neural-celebration-layer"
            data-placement="viewport-center"
            aria-live="off"
            className={`pointer-events-none fixed inset-0 flex items-center justify-center overflow-hidden ${CELEBRATION_DIMENSIONS.layerZIndexClass}`}
          >
            <AnimatePresence>
              <NeuralIgnition
                key={activeCelebration.id}
                celebration={activeCelebration}
                onComplete={handleComplete}
              />
            </AnimatePresence>
          </div>,
          document.body
        )}
    </NeuralCelebrationContext.Provider>
  );
}
