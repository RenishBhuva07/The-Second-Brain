/**
 * Timezone-aware local calendar day utilities.
 * Defaults to the runtime's local timezone and supports explicit IANA timezones
 * for deterministic testing and preference compatibility.
 */

export type LocalDateKey = string; // YYYY-MM-DD

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timeZone?: string): Intl.DateTimeFormat {
  const key = timeZone ?? '__local__';
  const cached = formatterCache.get(key);
  if (cached) return cached;

  const formatter = new Intl.DateTimeFormat('en-CA', {
    ...(timeZone ? { timeZone } : {}),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  formatterCache.set(key, formatter);
  return formatter;
}

/**
 * Formats a timestamp (ms) or Date as a local calendar date key `YYYY-MM-DD`.
 */
export function toLocalDateKey(input: number | Date, timeZone?: string): LocalDateKey {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return toLocalDateKey(Date.now(), timeZone);
  }

  if (!timeZone) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  const parts = getPartsFormatter(timeZone).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Parses a `YYYY-MM-DD` key into UTC midnight epoch day number for exact calendar-day math.
 */
export function localDateKeyToEpochDay(dateKey: LocalDateKey): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return 0;
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

/**
 * Returns whole calendar days between two `YYYY-MM-DD` keys (`a - b`).
 */
export function diffLocalDays(a: LocalDateKey, b: LocalDateKey): number {
  return localDateKeyToEpochDay(a) - localDateKeyToEpochDay(b);
}

/**
 * Adds `deltaDays` calendar days to a `YYYY-MM-DD` key and returns a new key.
 */
export function addDaysToLocalDateKey(dateKey: LocalDateKey, deltaDays: number): LocalDateKey {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses a `YYYY-MM-DD` key into a local Date at noon (avoids DST midnight edge cases)
 * for human-readable date formatting.
 */
export function formatLocalDateKey(
  dateKey: LocalDateKey,
  options: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }
): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return dateKey;
  const localDate = new Date(y, m - 1, d, 12, 0, 0);
  return localDate.toLocaleDateString('en-US', options);
}

/**
 * Returns milliseconds remaining until the next local calendar day boundary.
 */
export function msUntilNextLocalMidnight(now: number = Date.now()): number {
  const d = new Date(now);
  const nextMidnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 50);
  return Math.max(1000, nextMidnight.getTime() - now);
}
