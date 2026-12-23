import { selectDailyNeuralPursuitQuote } from '@/lib/neuralPursuit';
import type { LocalDateKey } from '@/lib/dateUtils';
import { NeuralAscensionArtwork } from '@/components/dashboard/NeuralAscensionArtwork';

interface NeuralPursuitFooterProps {
  dateKey?: LocalDateKey;
}

/**
 * Editorial motivational quote footer rendered exclusively at the bottom of the
 * Dashboard. Transparent, lightweight, and deterministically rotated per local
 * calendar day.
 */
export function NeuralPursuitFooter({ dateKey }: NeuralPursuitFooterProps) {
  const quote = selectDailyNeuralPursuitQuote({ date: dateKey });

  return (
    <footer
      aria-label="Daily inspiration"
      data-testid="neural-pursuit-footer"
      className="mt-16 pb-8 sm:mt-20 sm:pb-10 lg:mt-24"
    >
      <div className="flex items-center justify-between gap-8 lg:gap-12">
        <div className="min-w-0 max-w-4xl flex-1">
          <blockquote className="m-0">
            <p
              data-testid="neural-pursuit-quote"
              className="neural-pursuit-quote text-balance font-sans text-[clamp(2rem,1.25rem+3.2vw,4.5rem)] font-extrabold leading-[1.08] tracking-[-0.03em]"
            >
              {quote.text}
            </p>
          </blockquote>

          <p
            data-testid="neural-pursuit-signature"
            className="mt-5 text-xs font-medium tracking-wide sm:mt-6 sm:text-sm"
            style={{ color: 'var(--np-signature-ink)' }}
          >
            Your Knowledge. Your Rules.
          </p>
        </div>

        <div className="hidden shrink-0 items-center justify-end sm:flex sm:w-[200px] md:w-[240px] lg:w-[280px]">
          <NeuralAscensionArtwork className="h-auto w-full" />
        </div>
      </div>
    </footer>
  );
}
