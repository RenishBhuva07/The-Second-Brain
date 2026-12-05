import { stripSectionNumberPrefix } from '../roadmap.ts';
import { computeNeuralDiff } from './diffEngine.ts';
import type { NeuralDiffResult } from './diffTypes.ts';

const ROADMAP_HEADING_RE = /^(\s*#{1,6})\s+(.+)$/;

/**
 * Normalizes a roadmap Markdown line for diff equality checks so that
 * automatically regenerated section numbers (e.g. `## 2. Sorting` -> `## 3. Sorting`)
 * do not cause false-positive modification highlights, while preserving real
 * heading edits, topic additions/deletions, title edits, and checkbox toggles.
 */
export function normalizeRoadmapLineForDiff(line: string): string {
  const match = line.match(ROADMAP_HEADING_RE);
  if (!match) {
    return line;
  }
  const hashes = match[1].trim();
  const rawTitle = match[2];
  const stripped = stripSectionNumberPrefix(rawTitle);
  return `${hashes} ${stripped || rawTitle.trim()}`;
}

export function computeRoadmapNeuralDiff(
  baselineMarkdown: string | null | undefined,
  draftMarkdown: string,
  options: { hasBaseline?: boolean } = {}
): NeuralDiffResult {
  return computeNeuralDiff(baselineMarkdown, draftMarkdown, {
    hasBaseline: options.hasBaseline,
    lineKeyNormalizer: normalizeRoadmapLineForDiff,
  });
}
