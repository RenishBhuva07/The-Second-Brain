import { cloneRoadmapSections } from './roadmap.ts';
import type { RoadmapSection } from '../types/roadmap.ts';

export const MAX_ROADMAP_HISTORY_STEPS = 50;

export interface RoadmapHistoryState {
  past: RoadmapSection[][];
  present: RoadmapSection[];
  future: RoadmapSection[][];
}

export function createRoadmapHistory(initialSections: readonly RoadmapSection[]): RoadmapHistoryState {
  return {
    past: [],
    present: cloneRoadmapSections(initialSections),
    future: [],
  };
}

export function areRoadmapSectionsEqual(
  a: readonly RoadmapSection[],
  b: readonly RoadmapSection[]
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

export function pushRoadmapHistory(
  state: RoadmapHistoryState,
  nextSections: readonly RoadmapSection[]
): RoadmapHistoryState {
  if (areRoadmapSectionsEqual(state.present, nextSections)) {
    return state;
  }
  const nextPast = [...state.past, cloneRoadmapSections(state.present)];
  if (nextPast.length > MAX_ROADMAP_HISTORY_STEPS) {
    nextPast.shift();
  }
  return {
    past: nextPast,
    present: cloneRoadmapSections(nextSections),
    future: [],
  };
}

export function undoRoadmapHistory(state: RoadmapHistoryState): RoadmapHistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  const nextPast = state.past.slice(0, -1);
  return {
    past: nextPast,
    present: cloneRoadmapSections(previous),
    future: [cloneRoadmapSections(state.present), ...state.future].slice(
      0,
      MAX_ROADMAP_HISTORY_STEPS
    ),
  };
}

export function redoRoadmapHistory(state: RoadmapHistoryState): RoadmapHistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  const nextFuture = state.future.slice(1);
  return {
    past: [...state.past, cloneRoadmapSections(state.present)].slice(-MAX_ROADMAP_HISTORY_STEPS),
    present: cloneRoadmapSections(next),
    future: nextFuture,
  };
}

export function canUndoRoadmap(state: RoadmapHistoryState): boolean {
  return state.past.length > 0;
}

export function canRedoRoadmap(state: RoadmapHistoryState): boolean {
  return state.future.length > 0;
}
