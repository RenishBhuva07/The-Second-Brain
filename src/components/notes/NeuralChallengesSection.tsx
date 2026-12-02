import { ExternalLink } from 'lucide-react';
import { LeetCodeIcon } from '@/components/icons/LeetCodeIcon';
import { getVisibleNeuralChallenges } from '@/lib/neuralChallenges';
import { SUPPLEMENTAL_SECTION_IDS } from '@/lib/text';
import type { NeuralChallenge, NeuralChallengeDifficulty } from '@/types/content';

export interface NeuralChallengesSectionProps {
  challenges?: NeuralChallenge[];
}

const DIFFICULTY_STYLES: Record<
  NeuralChallengeDifficulty,
  { label: string; textClass: string }
> = {
  easy: {
    label: 'Easy',
    textClass: 'text-[#1CBABA]',
  },
  medium: {
    label: 'Medium',
    textClass: 'text-[#FFB700]',
  },
  hard: {
    label: 'Hard',
    textClass: 'text-[#F63737]',
  },
};

export function NeuralChallengesSection({ challenges }: NeuralChallengesSectionProps) {
  const validChallenges = getVisibleNeuralChallenges(challenges);

  if (validChallenges.length === 0) {
    return null;
  }

  const countLabel = `${validChallenges.length} ${validChallenges.length === 1 ? 'problem' : 'problems'}`;

  return (
    <section
      id={SUPPLEMENTAL_SECTION_IDS.neuralChallenges}
      aria-label="Neural Challenges"
      data-testid="neural-challenges-section"
      className="relative isolate mt-8 w-full scroll-mt-24 overflow-hidden rounded-2xl border border-[#FFA116]/25 bg-[#202020] p-5 text-[#F5F5F5] shadow-soft sm:p-6"
    >
      {/* Oversized LeetCode watermark anchored to top-right */}
      <LeetCodeIcon
        variant="brand"
        data-testid="neural-challenges-watermark"
        className="pointer-events-none absolute -right-5 -top-4 z-0 h-[156px] w-[130px] select-none opacity-[0.13] sm:-right-6 sm:-top-5 sm:h-[204px] sm:w-[170px]"
      />

      <div className="relative z-10">
        <header>
          <div className="flex items-center gap-2.5">
            <LeetCodeIcon variant="brand" className="h-[26px] w-[22px] shrink-0" />
            <span className="text-[17px] font-semibold tracking-[-0.015em] text-[#F5F5F5]">
              LeetCode
            </span>
          </div>

          <h2 className="mt-4 text-xl font-bold tracking-[-0.02em] text-[#F5F5F5] sm:text-2xl">
            Neural Challenges
          </h2>

          <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="text-sm text-[#A3A3A3]">
              Put your knowledge into practice.
            </p>
            <span className="text-xs font-medium tabular-nums text-[#A3A3A3]">
              {countLabel}
            </span>
          </div>
        </header>

        <ul className="mt-4 grid gap-2">
          {validChallenges.map((challenge) => {
            const difficulty = DIFFICULTY_STYLES[challenge.difficulty];
            return (
              <li key={challenge.url}>
                <a
                  href={challenge.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group grid grid-cols-[minmax(2.25rem,auto)_1fr_auto] items-center gap-2.5 rounded-lg border border-white/[0.06] bg-[#262626] p-3 transition-[background-color,border-color] duration-150 hover:border-[#FFA116]/40 hover:bg-[#FFA116]/[0.10] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FFA116] focus-visible:ring-offset-2 focus-visible:ring-offset-[#202020] sm:grid-cols-[minmax(2.75rem,auto)_1fr_auto] sm:gap-3"
                >
                  <span className="font-mono text-xs font-medium tabular-nums text-[#A3A3A3] sm:text-sm">
                    {challenge.problemNumber}.
                  </span>

                  <span className="min-w-0 break-words text-sm font-medium leading-snug text-[#F5F5F5] transition-colors duration-150 group-hover:text-[#FFA116] sm:text-[15px]">
                    {challenge.title}
                  </span>

                  <span className="flex shrink-0 items-center gap-2.5 sm:gap-3">
                    <span
                      className={`min-w-[3.25rem] text-right text-xs font-semibold sm:min-w-[3.75rem] sm:text-sm ${difficulty.textClass}`}
                    >
                      {difficulty.label}
                    </span>
                    <ExternalLink
                      className="h-3.5 w-3.5 text-[#A3A3A3] transition-[color,transform] duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#FFA116] sm:h-4 sm:w-4"
                      aria-hidden="true"
                    />
                  </span>
                  <span className="sr-only"> (opens on LeetCode in a new tab)</span>
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
