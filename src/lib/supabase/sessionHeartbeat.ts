export interface ForegroundHeartbeatOptions {
  intervalMs?: number;
  maxBackoffExponent?: number;
  isActive: () => boolean;
  isVisible: () => boolean;
  isOnline: () => boolean;
  getUnavailableStreak: () => number;
  onTick: () => Promise<unknown>;
  scheduleTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
}

/**
 * Starts a bounded, visibility- and connectivity-aware foreground heartbeat.
 * - Schedules only while `isActive()` is true.
 * - Skips verification when tab is hidden (`!isVisible()`) or offline (`!isOnline()`).
 * - Applies exponential backoff (`intervalMs * 2^min(streak, maxBackoffExponent)`) on unavailable responses.
 * - Returns a cleanup function that immediately cancels any pending timer.
 */
export function startForegroundHeartbeat(options: ForegroundHeartbeatOptions): () => void {
  const intervalMs = options.intervalMs ?? 60_000;
  const maxBackoffExponent = options.maxBackoffExponent ?? 3;
  const scheduleTimer = options.scheduleTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((id) => clearTimeout(id));

  if (!options.isActive()) {
    return () => {};
  }

  let cancelled = false;
  let timerId: ReturnType<typeof setTimeout> | null = null;

  const scheduleNext = () => {
    if (cancelled || !options.isActive()) {
      return;
    }
    const exponent = Math.min(Math.max(0, options.getUnavailableStreak()), maxBackoffExponent);
    const delayMs = intervalMs * Math.pow(2, exponent);

    timerId = scheduleTimer(async () => {
      timerId = null;
      if (cancelled || !options.isActive()) {
        return;
      }
      if (options.isVisible() && options.isOnline()) {
        await options.onTick();
      }
      scheduleNext();
    }, delayMs);
  };

  scheduleNext();

  return () => {
    cancelled = true;
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
  };
}
