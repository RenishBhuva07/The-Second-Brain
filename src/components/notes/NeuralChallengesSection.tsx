import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Brain, ExternalLink } from 'lucide-react';
import { LeetCodeIcon } from '@/components/icons/LeetCodeIcon';
import { NeuralIQModal } from '@/components/notes/NeuralIQModal';
import {
  LEETCODE_DIFFICULTY_STYLES,
  LEETCODE_THEME,
} from '@/components/notes/neuralChallengesTheme';
import { getVisibleNeuralChallenges, hasNeuralIQContent } from '@/lib/neuralChallenges';
import { SUPPLEMENTAL_SECTION_IDS } from '@/lib/text';
import type { NeuralChallenge } from '@/types/content';

export interface NeuralChallengesSectionProps {
  challenges?: NeuralChallenge[];
}

interface NeuralIQTriggerButtonProps {
  challenge: NeuralChallenge;
  onOpen: (challengeUrl: string, triggerEl: HTMLButtonElement) => void;
}

function NeuralIQTriggerButton({ challenge, onOpen }: NeuralIQTriggerButtonProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const tooltipId = useId();
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; ready: boolean }>({
    top: 0,
    left: 0,
    ready: false,
  });

  const hasIQ = hasNeuralIQContent(challenge.neuralIQ);

  const updatePosition = useCallback(() => {
    if (!buttonRef.current || !tooltipRef.current || typeof window === 'undefined') return;
    const rect = buttonRef.current.getBoundingClientRect();
    const tw = tooltipRef.current.offsetWidth || 72;
    const th = tooltipRef.current.offsetHeight || 28;
    const gap = 8;

    let left = rect.left + rect.width / 2 - tw / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tw - 8));

    let top = rect.top - th - gap;
    if (top < 8) {
      top = Math.min(window.innerHeight - th - 8, rect.bottom + gap);
    }

    setPos({ top, left, ready: true });
  }, []);

  useLayoutEffect(() => {
    if (!tooltipOpen) {
      setPos((prev) => ({ ...prev, ready: false }));
      return;
    }
    updatePosition();
  }, [tooltipOpen, updatePosition]);

  useEffect(() => {
    if (!tooltipOpen) return;
    const close = () => setTooltipOpen(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTooltipOpen(false);
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [tooltipOpen]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        data-testid="neural-iq-button"
        data-has-iq={hasIQ ? 'true' : 'false'}
        aria-label={`Neural IQ for ${challenge.title}`}
        aria-describedby={tooltipOpen ? tooltipId : undefined}
        onMouseEnter={() => setTooltipOpen(true)}
        onMouseLeave={() => setTooltipOpen(false)}
        onFocus={() => setTooltipOpen(true)}
        onBlur={() => setTooltipOpen(false)}
        onClick={(e) => {
          setTooltipOpen(false);
          onOpen(challenge.url, e.currentTarget);
        }}
        className={`inline-flex aspect-square min-h-[44px] shrink-0 self-stretch items-center justify-center rounded-lg border transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.97] ${
          hasIQ
            ? 'border-[#FFA116]/35 bg-[#FFA116]/[0.12] text-[#FFA116] hover:border-[#FFA116]/60 hover:bg-[#FFA116]/[0.20]'
            : `${LEETCODE_THEME.itemBorderClass} ${LEETCODE_THEME.itemBgClass} ${LEETCODE_THEME.textMutedClass} hover:border-[#FFA116]/40 hover:bg-[#FFA116]/[0.10] hover:text-[#FFA116]`
        } ${LEETCODE_THEME.focusRingClass}`}
      >
        <Brain className="h-4 w-4 sm:h-[18px] sm:w-[18px]" aria-hidden="true" />
      </button>

      {tooltipOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            data-testid="neural-iq-tooltip"
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              opacity: pos.ready ? 1 : 0,
              visibility: pos.ready ? 'visible' : 'hidden',
            }}
            className="pointer-events-none z-[120] whitespace-nowrap rounded-lg border border-white/[0.12] bg-[#181818] px-2.5 py-1 text-xs font-medium text-[#F5F5F5] shadow-lg transition-opacity duration-150 motion-reduce:transition-none"
          >
            Neural IQ
          </div>,
          document.body
        )}
    </>
  );
}

export function NeuralChallengesSection({ challenges }: NeuralChallengesSectionProps) {
  const validChallenges = getVisibleNeuralChallenges(challenges);
  const [activeChallengeUrl, setActiveChallengeUrl] = useState<string | null>(null);
  const [returnFocusTo, setReturnFocusTo] = useState<HTMLButtonElement | null>(null);

  if (validChallenges.length === 0) {
    return null;
  }

  const activeChallenge = activeChallengeUrl
    ? validChallenges.find((c) => c.url === activeChallengeUrl) ?? null
    : null;

  const countLabel = `${validChallenges.length} ${validChallenges.length === 1 ? 'problem' : 'problems'}`;

  return (
    <section
      id={SUPPLEMENTAL_SECTION_IDS.neuralChallenges}
      aria-label="Neural Challenges"
      data-testid="neural-challenges-section"
      className={`relative isolate mt-8 w-full scroll-mt-24 overflow-hidden rounded-2xl border ${LEETCODE_THEME.cardBorderClass} ${LEETCODE_THEME.cardBgClass} p-5 ${LEETCODE_THEME.textPrimaryClass} shadow-soft sm:p-6`}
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
            const difficulty = LEETCODE_DIFFICULTY_STYLES[challenge.difficulty];
            return (
              <li key={challenge.url} className="flex items-stretch gap-2.5">
                <a
                  href={challenge.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`group grid min-w-0 flex-1 grid-cols-[minmax(2.25rem,auto)_1fr_auto] items-center gap-2.5 rounded-lg border ${LEETCODE_THEME.itemBorderClass} ${LEETCODE_THEME.itemBgClass} p-3 transition-[background-color,border-color] duration-150 ${LEETCODE_THEME.itemHoverClass} ${LEETCODE_THEME.focusRingClass} sm:grid-cols-[minmax(2.75rem,auto)_1fr_auto] sm:gap-3`}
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

                <NeuralIQTriggerButton
                  challenge={challenge}
                  onOpen={(url, triggerEl) => {
                    setReturnFocusTo(triggerEl);
                    setActiveChallengeUrl(url);
                  }}
                />
              </li>
            );
          })}
        </ul>
      </div>

      <NeuralIQModal
        challenge={activeChallenge}
        returnFocusTo={returnFocusTo}
        onClose={() => setActiveChallengeUrl(null)}
      />
    </section>
  );
}
