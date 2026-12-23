import {
  localDateKeyToEpochDay,
  toLocalDateKey,
  type LocalDateKey,
} from './dateUtils.ts';
import {
  NEURAL_PURSUIT_QUOTES,
  type NeuralPursuitQuote,
} from '../data/neuralPursuitQuotes.ts';

export const FALLBACK_NEURAL_PURSUIT_QUOTE: NeuralPursuitQuote = Object.freeze({
  id: 'fallback-01',
  text: 'Learn relentlessly. Build silently. Become undeniable.',
  category: 'ambition',
});

const LOCAL_DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Normalizes a Date, timestamp, or `YYYY-MM-DD` key into a local calendar-day key.
 */
export function normalizeNeuralPursuitDateKey(
  dateInput?: Date | number | LocalDateKey,
  timeZone?: string
): LocalDateKey {
  if (typeof dateInput === 'string' && LOCAL_DATE_KEY_PATTERN.test(dateInput)) {
    return dateInput;
  }

  if (dateInput instanceof Date || typeof dateInput === 'number') {
    return toLocalDateKey(dateInput, timeZone);
  }

  return toLocalDateKey(Date.now(), timeZone);
}

export interface SelectDailyQuoteOptions {
  date?: Date | number | LocalDateKey;
  timeZone?: string;
  quotes?: readonly NeuralPursuitQuote[];
}

/**
 * Deterministically selects the quote of the day using exact local calendar-day
 * arithmetic (`YYYY-MM-DD` -> UTC epoch day), ensuring stability across reloads,
 * theme changes, and DST transitions.
 */
export function selectDailyNeuralPursuitQuote(
  options: SelectDailyQuoteOptions = {}
): NeuralPursuitQuote {
  const source = options.quotes ?? NEURAL_PURSUIT_QUOTES;
  const validQuotes = Array.isArray(source)
    ? source.filter(
        (quote): quote is NeuralPursuitQuote =>
          Boolean(quote) &&
          typeof quote.id === 'string' &&
          quote.id.trim().length > 0 &&
          typeof quote.text === 'string' &&
          quote.text.trim().length > 0
      )
    : [];

  if (validQuotes.length === 0) {
    return FALLBACK_NEURAL_PURSUIT_QUOTE;
  }

  const dateKey = normalizeNeuralPursuitDateKey(options.date, options.timeZone);
  const epochDay = localDateKeyToEpochDay(dateKey);
  const count = validQuotes.length;
  const index = ((epochDay % count) + count) % count;

  return validQuotes[index] ?? FALLBACK_NEURAL_PURSUIT_QUOTE;
}
