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
      className="neural-pursuit-footer mt-16 pb-8 sm:mt-20 sm:pb-10 lg:mt-24"
    >
      <div className="flex items-center justify-between gap-8 lg:gap-12">
        <div className="min-w-0 flex-1">
          <blockquote className="m-0">
            <p
              data-testid="neural-pursuit-quote"
              className="neural-pursuit-quote text-balance font-sans font-extrabold leading-[1.05] tracking-[-0.03em]"
            >
              {quote.text}
            </p>
          </blockquote>

          <p
            data-testid="neural-pursuit-signature"
            className="mt-6 text-xs font-medium tracking-wide sm:mt-7 sm:text-sm"
            style={{ color: 'var(--np-signature-ink)' }}
          >
            Your Knowledge. Your Rules.
          </p>
        </div>

        <div
          data-testid="neural-pursuit-artwork"
          className="neural-pursuit-artwork shrink-0 items-center justify-end"
        >
          <NeuralAscensionArtwork className="h-auto w-full" />
        </div>
      </div>
    </footer>
  );
}
