import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import { formatLocalDateKey, type LocalDateKey } from '@/lib/dateUtils';
import {
  computeFittingWeekCount,
  sliceVisibleCalendarWeeks,
  type ActivityCalendarData,
  type ActivityDaySummary,
  type ActivityIntensityLevel,
  type VisibleCalendarSlice,
} from '@/lib/learningActivity';

interface LearningActivityHeatmapProps {
  calendar: ActivityCalendarData;
  selectedDateKey: LocalDateKey | null;
  onSelectDate: (day: ActivityDaySummary) => void;
  onVisibleRangeChange?: (slice: VisibleCalendarSlice) => void;
}

interface TooltipAnchorRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

interface HoveredCellState {
  day: ActivityDaySummary;
  anchorRect: TooltipAnchorRect;
}

interface TooltipCoords {
  top: number;
  left: number;
  arrowLeft: number;
  placement: 'top' | 'bottom';
  ready: boolean;
}

const WEEKDAY_LABELS = ['', 'Mon', '', 'Wed', '', 'Fri', ''] as const;

const LEVEL_STYLES: Record<ActivityIntensityLevel, CSSProperties> = {
  0: {},
  1: { backgroundColor: 'rgb(var(--color-accent) / 0.24)' },
  2: { backgroundColor: 'rgb(var(--color-accent) / 0.46)' },
  3: { backgroundColor: 'rgb(var(--color-accent) / 0.70)' },
  4: { backgroundColor: 'rgb(var(--color-accent) / 0.95)' },
};

const FULL_DATE_FORMAT: Intl.DateTimeFormatOptions = {
  month: 'long',
  day: 'numeric',
  year: 'numeric',
};

function getCellClassName(day: ActivityDaySummary, isSelected: boolean): string {
  const base =
    'h-[10px] w-[10px] rounded-[2.5px] transition-transform duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-surface';

  // Future dates use the exact neutral Level 0 appearance without dashed borders
  if (day.isFuture) {
    return `${base} cursor-default border border-line/60 bg-surface-2`;
  }

  const selectedRing = isSelected
    ? 'ring-2 ring-ink ring-offset-1 ring-offset-surface scale-110'
    : 'hover:scale-125';

  if (day.level > 0) {
    return `${base} cursor-pointer border border-accent/20 ${selectedRing}`;
  }

  if (day.isHistoryUnavailable) {
    return `${base} cursor-pointer border border-dashed border-line bg-transparent hover:border-accent/50 ${selectedRing}`;
  }

  return `${base} cursor-pointer border border-line/60 bg-surface-2 hover:border-accent/50 ${selectedRing}`;
}

function buildCellAriaLabel(day: ActivityDaySummary): string {
  const dateLabel = formatLocalDateKey(day.dateKey, FULL_DATE_FORMAT);
  if (day.isHistoryUnavailable) {
    return `${dateLabel}: no revisions recorded prior to reading tracking`;
  }
  if (day.totalActivities === 0) {
    return `No learning activity on ${dateLabel}`;
  }
  const activityWord = day.totalActivities === 1 ? 'activity' : 'activities';
  return `${day.totalActivities} learning ${activityWord} on ${dateLabel}`;
}

function toAnchorRect(el: HTMLElement): TooltipAnchorRect {
  const rect = el.getBoundingClientRect();
  return {
    top: rect.top,
    bottom: rect.bottom,
    left: rect.left,
    right: rect.right,
    width: rect.width,
    height: rect.height,
  };
}

function HeatmapFloatingTooltip({
  hovered,
  readingTrackingStartedAt,
  tooltipId,
}: {
  hovered: HoveredCellState | null;
  readingTrackingStartedAt: LocalDateKey;
  tooltipId: string;
}) {
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<TooltipCoords>({
    top: 0,
    left: 0,
    arrowLeft: 16,
    placement: 'top',
    ready: false,
  });

  useLayoutEffect(() => {
    if (!hovered || !tooltipRef.current || typeof window === 'undefined') {
      setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }

    const el = tooltipRef.current;
    const tw = el.offsetWidth;
    const th = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 8;
    const gap = 9;

    const { anchorRect } = hovered;
    const cellCenterX = anchorRect.left + anchorRect.width / 2;

    // Default: above the cell, flipping below if insufficient headroom
    let placement: 'top' | 'bottom' = 'top';
    let top = anchorRect.top - th - gap;
    if (top < margin && anchorRect.bottom + gap + th <= vh - margin) {
      placement = 'bottom';
      top = anchorRect.bottom + gap;
    } else if (top < margin) {
      top = margin;
    }

    const left = Math.min(
      Math.max(margin, cellCenterX - tw / 2),
      Math.max(margin, vw - tw - margin)
    );

    const arrowLeft = Math.min(Math.max(10, cellCenterX - left), Math.max(10, tw - 10));

    setCoords({
      top,
      left,
      arrowLeft,
      placement,
      ready: true,
    });
  }, [hovered]);

  if (!hovered || typeof document === 'undefined') return null;

  const { day } = hovered;
  const dateText = formatLocalDateKey(day.dateKey, FULL_DATE_FORMAT);
  const trackingStartText = formatLocalDateKey(readingTrackingStartedAt, FULL_DATE_FORMAT);

  return createPortal(
    <div
      ref={tooltipRef}
      id={tooltipId}
      role="tooltip"
      style={{
        position: 'fixed',
        top: coords.top,
        left: coords.left,
        opacity: coords.ready ? 1 : 0,
        visibility: coords.ready ? 'visible' : 'hidden',
      }}
      className="pointer-events-none z-[110] max-w-[260px] rounded-xl border border-line/15 bg-ink px-3 py-2 text-[11px] leading-relaxed text-canvas shadow-lift transition-opacity duration-150 motion-reduce:transition-none"
    >
      {/* Directional Arrow */}
      <span
        aria-hidden="true"
        style={{ left: coords.arrowLeft - 4 }}
        className={`absolute h-2 w-2 rotate-45 bg-ink ${
          coords.placement === 'top'
            ? '-bottom-1 border-b border-r border-line/15'
            : '-top-1 border-l border-t border-line/15'
        }`}
      />

      {day.isHistoryUnavailable ? (
        <div className="space-y-0.5">
          <p className="font-semibold text-canvas">{dateText}</p>
          <p className="text-canvas/80">No revisions recorded.</p>
          <p className="text-canvas/75">Reading tracking started {trackingStartText}.</p>
        </div>
      ) : day.totalActivities === 0 ? (
        <p className="font-semibold text-canvas">No learning activity on {dateText}</p>
      ) : (
        <div>
          <p className="font-semibold text-canvas">
            {day.totalActivities} learning{' '}
            {day.totalActivities === 1 ? 'activity' : 'activities'} on {dateText}
          </p>
          <ul className="mt-1 space-y-0.5 text-canvas/85">
            {day.readingCount > 0 && (
              <li>
                • {day.readingCount} {day.readingCount === 1 ? 'note' : 'notes'} read
              </li>
            )}
            {(day.learnedCount ?? 0) > 0 && (
              <li>
                • {day.learnedCount} {day.learnedCount === 1 ? 'topic' : 'topics'} learned
              </li>
            )}
            {day.revisionCount > 0 && (
              <li>
                • {day.revisionCount}{' '}
                {day.revisionCount === 1 ? 'topic' : 'topics'} revised
              </li>
            )}
            {(day.createdCount ?? 0) > 0 && (
              <li>
                • {day.createdCount} {day.createdCount === 1 ? 'note' : 'notes'} created
              </li>
            )}
            {(day.refactoredCount ?? 0) > 0 && (
              <li>
                • {day.refactoredCount} {day.refactoredCount === 1 ? 'note' : 'notes'} refactored
              </li>
            )}
            {day.completionCount > 0 && (
              <li>
                • {day.completionCount}{' '}
                {day.completionCount === 1 ? 'note' : 'notes'} completed
              </li>
            )}
          </ul>
        </div>
      )}
    </div>,
    document.body
  );
}

export function LearningActivityHeatmap({
  calendar,
  selectedDateKey,
  onSelectDate,
  onVisibleRangeChange,
}: LearningActivityHeatmapProps) {
  const [hovered, setHovered] = useState<HoveredCellState | null>(null);
  const [maxVisibleWeeks, setMaxVisibleWeeks] = useState<number>(calendar.weeks.length || 53);
  const closeTimerRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const tooltipId = 'learning-activity-cell-tooltip';

  // Measure actual container width and dynamically fit complete weekly columns
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const width = el.clientWidth;
      if (width > 0) {
        const nextCount = computeFittingWeekCount(width);
        setMaxVisibleWeeks((prev) => (prev === nextCount ? prev : nextCount));
      }
    };

    updateWidth();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateWidth);
      ro.observe(el);
    }
    window.addEventListener('orientationchange', updateWidth);
    window.addEventListener('resize', updateWidth);

    return () => {
      ro?.disconnect();
      window.removeEventListener('orientationchange', updateWidth);
      window.removeEventListener('resize', updateWidth);
    };
  }, []);

  const visibleSlice = useMemo(
    () => sliceVisibleCalendarWeeks(calendar, maxVisibleWeeks),
    [calendar, maxVisibleWeeks]
  );

  useEffect(() => {
    onVisibleRangeChange?.(visibleSlice);
  }, [visibleSlice, onVisibleRangeChange]);

  const cancelCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const showTooltipForCell = useCallback(
    (day: ActivityDaySummary, target: HTMLElement) => {
      cancelCloseTimer();
      const anchorRect = toAnchorRect(target);
      setHovered({ day, anchorRect });
    },
    [cancelCloseTimer]
  );

  const scheduleHideTooltip = useCallback(
    (dateKey: LocalDateKey) => {
      cancelCloseTimer();
      closeTimerRef.current = window.setTimeout(() => {
        setHovered((prev) => (prev?.day.dateKey === dateKey ? null : prev));
        closeTimerRef.current = null;
      }, 60);
    },
    [cancelCloseTimer]
  );

  const hideTooltipImmediately = useCallback(() => {
    cancelCloseTimer();
    setHovered(null);
  }, [cancelCloseTimer]);

  // Dismiss floating tooltip on scroll, Escape, or outside touch/click
  useEffect(() => {
    if (!hovered) return;
    const handleDismiss = () => hideTooltipImmediately();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hideTooltipImmediately();
    };
    const handlePointerDownOutside = (e: PointerEvent) => {
      if (gridRef.current && !gridRef.current.contains(e.target as Node)) {
        hideTooltipImmediately();
      }
    };
    window.addEventListener('scroll', handleDismiss, { passive: true, capture: true });
    window.addEventListener('resize', handleDismiss, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('pointerdown', handlePointerDownOutside, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleDismiss, true);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointerdown', handlePointerDownOutside);
    };
  }, [hovered, hideTooltipImmediately]);

  useEffect(() => {
    return () => cancelCloseTimer();
  }, [cancelCloseTimer]);

  const monthLabelByWeek = new Map<number, string>();
  for (const item of visibleSlice.monthLabels) {
    monthLabelByWeek.set(item.weekIndex, item.label);
  }

  const hasUnavailableHistory =
    visibleSlice.visibleStartDateKey < calendar.readingTrackingStartedAt;

  return (
    <div className="space-y-3">
      {/* Responsive Heatmap Grid (Zero horizontal scrolling) */}
      <div ref={containerRef} className="w-full overflow-hidden pb-1.5 pt-0.5">
        <div className="inline-block pr-3">
          {/* Month Labels Row */}
          <div className="mb-1.5 flex items-center pl-[30px]">
            <div className="flex gap-[3px]">
              {visibleSlice.weeks.map((_, weekIdx) => {
                const label = monthLabelByWeek.get(weekIdx);
                return (
                  <div
                    key={weekIdx}
                    className="w-[10px] shrink-0 overflow-visible text-[10px] font-medium leading-none text-muted"
                  >
                    {label ? <span className="whitespace-nowrap">{label}</span> : null}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Weekday Labels + 7xN Day Matrix */}
          <div className="flex items-start gap-1.5">
            {/* Weekday Axis */}
            <div
              className="grid w-6 shrink-0 grid-rows-7 gap-[3px] text-[10px] font-medium leading-[10px] text-muted"
              aria-hidden="true"
            >
              {WEEKDAY_LABELS.map((label, idx) => (
                <span key={idx} className="flex h-[10px] items-center justify-end pr-0.5">
                  {label}
                </span>
              ))}
            </div>

            {/* Weeks Columns */}
            <div
              ref={gridRef}
              role="grid"
              aria-label="Learning activity calendar"
              className="flex gap-[3px]"
            >
              {visibleSlice.weeks.map((week, weekIdx) => (
                <div key={weekIdx} role="row" className="grid grid-rows-7 gap-[3px]">
                  {week.map((day, dayIdx) => {
                    if (!day) {
                      return (
                        <div
                          key={`empty-${weekIdx}-${dayIdx}`}
                          className="h-[10px] w-[10px]"
                          aria-hidden="true"
                        />
                      );
                    }

                    const isSelected = selectedDateKey === day.dateKey;
                    const isTooltipActive = hovered?.day.dateKey === day.dateKey;
                    const isToday = day.dateKey === calendar.todayKey;

                    if (day.isFuture) {
                      return (
                        <button
                          key={day.dateKey}
                          type="button"
                          role="gridcell"
                          aria-disabled="true"
                          aria-label={buildCellAriaLabel(day)}
                          aria-describedby={isTooltipActive ? tooltipId : undefined}
                          onClick={(e) => {
                            showTooltipForCell(day, e.currentTarget);
                          }}
                          onMouseEnter={(e) => showTooltipForCell(day, e.currentTarget)}
                          onMouseLeave={() => scheduleHideTooltip(day.dateKey)}
                          onFocus={(e) => showTooltipForCell(day, e.currentTarget)}
                          onBlur={() => scheduleHideTooltip(day.dateKey)}
                          className={getCellClassName(day, false)}
                        />
                      );
                    }

                    return (
                      <button
                        key={day.dateKey}
                        type="button"
                        role="gridcell"
                        data-today-cell={isToday ? 'true' : undefined}
                        aria-selected={isSelected}
                        aria-label={buildCellAriaLabel(day)}
                        aria-describedby={isTooltipActive ? tooltipId : undefined}
                        onClick={(e) => {
                          showTooltipForCell(day, e.currentTarget);
                          onSelectDate(day);
                        }}
                        onMouseEnter={(e) => showTooltipForCell(day, e.currentTarget)}
                        onMouseLeave={() => scheduleHideTooltip(day.dateKey)}
                        onFocus={(e) => showTooltipForCell(day, e.currentTarget)}
                        onBlur={() => scheduleHideTooltip(day.dateKey)}
                        style={LEVEL_STYLES[day.level]}
                        className={getCellClassName(day, isSelected)}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Completely Static Footer & Intensity Legend (Zero Layout Shift) */}
      <div className="flex flex-col gap-2.5 border-t border-line/60 pt-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted">
          Click any date to inspect notes read and revisions completed.
        </p>

        {/* Intensity Legend */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted shrink-0">
          {hasUnavailableHistory && (
            <span
              className="inline-flex items-center gap-1.5"
              title="Dates prior to prospective reading tracking"
            >
              <span
                className="inline-block h-[10px] w-[10px] rounded-[2.5px] border border-dashed border-line bg-transparent"
                aria-hidden="true"
              />
              <span>Pre-tracking</span>
            </span>
          )}
          <div
            className="flex items-center gap-1.5"
            aria-label="Activity intensity legend from Less to More"
          >
            <span>Less</span>
            {([0, 1, 2, 3, 4] as ActivityIntensityLevel[]).map((level) => (
              <span
                key={level}
                style={LEVEL_STYLES[level]}
                className={`inline-block h-[10px] w-[10px] rounded-[2.5px] ${
                  level === 0
                    ? 'border border-line/60 bg-surface-2'
                    : 'border border-accent/20'
                }`}
                aria-hidden="true"
              />
            ))}
            <span>More</span>
          </div>
        </div>
      </div>

      {/* Portal Floating Tooltip */}
      <HeatmapFloatingTooltip
        hovered={hovered}
        readingTrackingStartedAt={calendar.readingTrackingStartedAt}
        tooltipId={tooltipId}
      />
    </div>
  );
}
