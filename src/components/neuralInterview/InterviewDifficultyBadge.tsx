import {
  COMPACT_DIFFICULTY_BADGE_MAP,
  DIFFICULTY_BADGE_MAP,
  type InterviewBadgeDifficulty,
} from '@/lib/neuralInterview';
import type { InterviewDifficulty } from '@/types/structuredContent';

export function InterviewDifficultyBadge({
  difficulty,
  showUnspecified = false,
  variant = 'default',
}: {
  difficulty?: InterviewDifficulty;
  showUnspecified?: boolean;
  variant?: 'default' | 'compact';
}) {
  if (variant === 'compact') {
    if (!difficulty) return null;
    const compactStyle = COMPACT_DIFFICULTY_BADGE_MAP[difficulty];
    if (!compactStyle) return null;
    return (
      <span
        className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${compactStyle.pillClass}`}
      >
        {compactStyle.label}
      </span>
    );
  }

  const key: InterviewBadgeDifficulty | null = difficulty
    ? difficulty
    : showUnspecified
      ? 'unspecified'
      : null;

  if (!key) return null;
  const style = DIFFICULTY_BADGE_MAP[key];
  if (!style) return null;

  return (
    <span
      data-testid={`difficulty-badge-${key}`}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium leading-tight ${style.pillClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dotClass}`} aria-hidden="true" />
      <span>{style.label}</span>
    </span>
  );
}
