import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import {
  analyzeLogScale,
  formatChartNumber,
  LEGACY_PALETTE,
  normalizeOptionalBoolean,
  normalizeSeriesStyle,
  normalizeValueFormat,
  normalizeXScale,
  normalizeYScale,
  prepareChartData,
  resolveSeriesColor,
  resolveSeriesDashArray,
  type ChartSeries,
  type ChartSeriesStyle,
  type ChartType,
  type ChartValueFormat,
  type ChartXScale,
  type ChartYScale,
} from './chart/chartUtils';
import { ChartLegend, type ChartLegendItem } from './chart/ChartLegend';
import { ChartScaleToggle } from './chart/ChartScaleToggle';
import { ChartTooltip } from './chart/ChartTooltip';

export type { ChartSeries, ChartSeriesStyle, ChartType, ChartValueFormat, ChartXScale, ChartYScale };

export interface ChartBlockProps {
  type: ChartType;
  title: string;
  description?: string;
  data: Record<string, string | number>[];
  xKey: string;
  series: ChartSeries[];
  xLabel?: string;
  yLabel?: string;
  note?: string;
  yScale?: ChartYScale;
  xScale?: ChartXScale;
  interactiveLegend?: boolean;
  showScaleToggle?: boolean;
  valueFormat?: ChartValueFormat;
  showDots?: boolean;
  seriesStyle?: ChartSeriesStyle;
}

const AXIS_TICK = { fill: 'rgb(var(--color-muted))', fontSize: 12 };
const TOOLTIP_STYLE = {
  background: 'rgb(var(--color-surface))',
  border: '1px solid rgb(var(--color-line))',
  borderRadius: 12,
  color: 'rgb(var(--color-ink))',
  fontSize: 13,
};

function legacySeriesColor(series: ChartSeries, index: number): string {
  return series.color ?? LEGACY_PALETTE[index % LEGACY_PALETTE.length];
}

function renderLegacyChart(props: ChartBlockProps) {
  const { type, data, xKey, series, xLabel, yLabel } = props;
  const primary = series[0];
  const primaryColor = legacySeriesColor(primary, 0);
  const grid = <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--color-line))" vertical={false} />;
  const axes = (
    <>
      <XAxis
        dataKey={xKey}
        tick={AXIS_TICK}
        tickLine={false}
        axisLine={false}
        label={
          xLabel
            ? { value: xLabel, position: 'insideBottom', offset: -4, fill: 'rgb(var(--color-muted))', fontSize: 12 }
            : undefined
        }
      />
      <YAxis
        tick={AXIS_TICK}
        tickLine={false}
        axisLine={false}
        label={
          yLabel
            ? { value: yLabel, angle: -90, position: 'insideLeft', fill: 'rgb(var(--color-muted))', fontSize: 12 }
            : undefined
        }
      />
      <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'rgb(var(--color-accent) / 0.06)' }} />
      {series.length > 1 && <Legend wrapperStyle={{ fontSize: 13 }} />}
    </>
  );

  switch (type) {
    case 'bar':
      return (
        <BarChart data={data} margin={{ top: 8, right: 16, bottom: 16, left: 0 }}>
          {grid}
          {axes}
          {series.map((item, index) => (
            <Bar
              key={item.key}
              dataKey={item.key}
              name={item.label ?? item.key}
              fill={legacySeriesColor(item, index)}
              radius={[6, 6, 0, 0]}
            />
          ))}
        </BarChart>
      );
    case 'line':
      return (
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 16, left: 0 }}>
          {grid}
          {axes}
          {series.map((item, index) => (
            <Line
              key={item.key}
              type="monotone"
              dataKey={item.key}
              name={item.label ?? item.key}
              stroke={legacySeriesColor(item, index)}
              strokeWidth={2.5}
              dot={{ r: 3 }}
              activeDot={{ r: 5 }}
            />
          ))}
        </LineChart>
      );
    case 'area':
      return (
        <AreaChart data={data} margin={{ top: 8, right: 16, bottom: 16, left: 0 }}>
          {grid}
          {axes}
          {series.map((item, index) => (
            <Area
              key={item.key}
              type="monotone"
              dataKey={item.key}
              name={item.label ?? item.key}
              stroke={legacySeriesColor(item, index)}
              fill={legacySeriesColor(item, index)}
              fillOpacity={0.18}
              strokeWidth={2.5}
            />
          ))}
        </AreaChart>
      );
    case 'pie':
      return (
        <PieChart>
          <Tooltip contentStyle={TOOLTIP_STYLE} />
          <Legend wrapperStyle={{ fontSize: 13 }} />
          <Pie
            data={data}
            dataKey={primary.key}
            nameKey={xKey}
            innerRadius="45%"
            outerRadius="80%"
            paddingAngle={2}
            stroke="none"
          >
            {data.map((_, index) => (
              <Cell key={index} fill={LEGACY_PALETTE[index % LEGACY_PALETTE.length]} />
            ))}
          </Pie>
        </PieChart>
      );
    case 'scatter':
      return (
        <ScatterChart margin={{ top: 8, right: 16, bottom: 16, left: 0 }}>
          {grid}
          <XAxis
            type="number"
            dataKey={xKey}
            name={xLabel ?? xKey}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
          />
          <YAxis
            type="number"
            dataKey={primary.key}
            name={yLabel ?? primary.key}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={false}
          />
          <ZAxis range={[80, 80]} />
          <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ strokeDasharray: '3 3' }} />
          <Scatter data={data} fill={primaryColor} />
        </ScatterChart>
      );
  }
}

export function ChartBlock(props: ChartBlockProps) {
  const normalizedYScale = normalizeYScale(props.yScale);
  const normalizedXScale = normalizeXScale(props.xScale);
  const normalizedValueFormat = normalizeValueFormat(props.valueFormat);
  const normalizedInteractiveLegend = normalizeOptionalBoolean(props.interactiveLegend);
  const normalizedShowScaleToggle = normalizeOptionalBoolean(props.showScaleToggle);
  const normalizedShowDots = normalizeOptionalBoolean(props.showDots);
  const normalizedSeriesStyle = normalizeSeriesStyle(props.seriesStyle);

  const useDistinctSeriesStyle = normalizedSeriesStyle === 'distinct';

  const hasAnyEnhancement = Boolean(
    normalizedYScale !== undefined ||
      normalizedXScale !== undefined ||
      normalizedInteractiveLegend === true ||
      normalizedShowScaleToggle === true ||
      normalizedValueFormat !== undefined ||
      normalizedShowDots !== undefined ||
      useDistinctSeriesStyle
  );

  const safeSeries = useMemo(() => (Array.isArray(props.series) ? props.series : []), [props.series]);
  const safeData = useMemo(() => (Array.isArray(props.data) ? props.data : []), [props.data]);

  const initialYScale: ChartYScale = normalizedYScale ?? 'linear';
  const [requestedScale, setRequestedScale] = useState<ChartYScale>(initialYScale);
  const prevInitialYScaleRef = useRef<ChartYScale>(initialYScale);

  useEffect(() => {
    if (prevInitialYScaleRef.current !== initialYScale) {
      prevInitialYScaleRef.current = initialYScale;
      setRequestedScale(initialYScale);
    }
  }, [initialYScale]);

  const [hiddenKeys, setHiddenKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);

  const seriesMeta = useMemo(() => {
    return safeSeries.map((series, index) => ({
      series,
      index,
      color: resolveSeriesColor(series, index, useDistinctSeriesStyle),
      dashArray: resolveSeriesDashArray(index, safeSeries.length, useDistinctSeriesStyle),
    }));
  }, [safeSeries, useDistinctSeriesStyle]);

  const validHiddenKeys = useMemo(() => {
    if (hiddenKeys.size === 0 || safeSeries.length === 0) return new Set<string>();
    const availableKeys = new Set(safeSeries.map((s) => s.key));
    const filtered = new Set<string>();
    for (const key of hiddenKeys) {
      if (availableKeys.has(key)) filtered.add(key);
    }
    if (filtered.size >= safeSeries.length) {
      return new Set<string>();
    }
    return filtered;
  }, [hiddenKeys, safeSeries]);

  const visibleSeriesMeta = useMemo(
    () => seriesMeta.filter((item) => !validHiddenKeys.has(item.series.key)),
    [seriesMeta, validHiddenKeys]
  );

  const visibleSeries = useMemo(
    () => visibleSeriesMeta.map((item) => item.series),
    [visibleSeriesMeta]
  );

  const prepared = useMemo(
    () => prepareChartData(safeData, props.xKey, safeSeries, normalizedXScale, props.type),
    [safeData, props.xKey, safeSeries, normalizedXScale, props.type]
  );

  const logAnalysis = useMemo(
    () => analyzeLogScale(prepared.rows, visibleSeries, props.type),
    [prepared.rows, visibleSeries, props.type]
  );

  const effectiveScale: ChartYScale =
    requestedScale === 'log' && logAnalysis.isCompatible ? 'log' : 'linear';

  const handleToggleSeries = useCallback(
    (key: string) => {
      setHiddenKeys((prev) => {
        const next = new Set(prev);
        if (next.has(key)) {
          next.delete(key);
          return next;
        }
        const remainingVisible = safeSeries.filter((s) => s.key !== key && !next.has(s.key)).length;
        if (remainingVisible === 0) {
          return prev;
        }
        next.add(key);
        return next;
      });
      setHighlightedKey((prev) => (prev === key ? null : prev));
    },
    [safeSeries]
  );

  const handleShowAllSeries = useCallback(() => {
    setHiddenKeys(new Set());
    setHighlightedKey(null);
  }, []);

  const handleReset = useCallback(() => {
    setHiddenKeys(new Set());
    setHighlightedKey(null);
    setRequestedScale(initialYScale);
  }, [initialYScale]);

  const isModified = validHiddenKeys.size > 0 || requestedScale !== initialYScale;

  // Legacy fast path: preserve exact original output when no enhancement properties are enabled
  if (!hasAnyEnhancement && safeSeries.length > 0 && safeData.length > 0) {
    return (
      <figure className="my-8 rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-6">
        <figcaption className="mb-5">
          <p className="text-base font-semibold text-ink">{props.title}</p>
          {props.description && (
            <p className="mt-1 text-sm leading-relaxed text-muted">{props.description}</p>
          )}
        </figcaption>
        <div className="h-72 w-full sm:h-80 [&_.recharts-surface:focus:not(:focus-visible)]:outline-none [&_.recharts-wrapper:focus:not(:focus-visible)]:outline-none">
          <ResponsiveContainer width="100%" height="100%">
            {renderLegacyChart(props)}
          </ResponsiveContainer>
        </div>
        {props.note && (
          <p className="mt-4 border-t border-line pt-4 text-sm leading-relaxed text-muted">
            {props.note}
          </p>
        )}
      </figure>
    );
  }

  const legendItems: ChartLegendItem[] = seriesMeta.map((item) => ({
    series: item.series,
    color: item.color,
    dashArray: item.dashArray,
    visible: !validHiddenKeys.has(item.series.key),
  }));

  const isNumericX =
    normalizedXScale === 'numeric' && (props.type === 'line' || props.type === 'area');

  const yTickFormatter =
    effectiveScale === 'log' || normalizedValueFormat
      ? (value: number) => formatChartNumber(value, normalizedValueFormat ?? 'standard')
      : undefined;

  const yAxisWidth =
    normalizedValueFormat === 'scientific'
      ? 76
      : effectiveScale === 'log' || normalizedValueFormat === 'compact'
        ? 56
        : undefined;

  const renderEnhancedChart = () => {
    if (safeSeries.length === 0 || prepared.rows.length === 0) {
      return (
        <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-line text-sm text-muted">
          No chart data available.
        </div>
      );
    }

    if (props.type === 'pie' || props.type === 'scatter') {
      if (props.type === 'scatter' && effectiveScale === 'log') {
        const primary = visibleSeriesMeta[0] ?? seriesMeta[0];
        return (
          <ScatterChart margin={{ top: 8, right: 16, bottom: 16, left: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--color-line))" vertical={false} />
            <XAxis
              type="number"
              dataKey={props.xKey}
              name={props.xLabel ?? props.xKey}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              type="number"
              scale="log"
              domain={logAnalysis.domain}
              ticks={logAnalysis.ticks}
              allowDataOverflow={false}
              dataKey={primary.series.key}
              name={props.yLabel ?? primary.series.key}
              tick={AXIS_TICK}
              tickLine={false}
              axisLine={false}
              tickFormatter={yTickFormatter}
              width={yAxisWidth}
            />
            <ZAxis range={[80, 80]} />
            <Tooltip
              content={
                <ChartTooltip
                  xLabel={props.xLabel}
                  orderedVisibleSeries={visibleSeriesMeta}
                  valueFormat={normalizedValueFormat}
                />
              }
              cursor={{ strokeDasharray: '3 3' }}
            />
            <Scatter data={prepared.rows} fill={primary.color} />
          </ScatterChart>
        );
      }
      return renderLegacyChart(props);
    }

    const grid = (
      <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--color-line))" vertical={false} />
    );

    const xAxisElement = isNumericX ? (
      <XAxis
        type="number"
        dataKey={props.xKey}
        domain={prepared.xDomain}
        tick={AXIS_TICK}
        tickLine={false}
        axisLine={false}
        tickFormatter={
          normalizedValueFormat
            ? (v: number) => formatChartNumber(v, normalizedValueFormat)
            : undefined
        }
        label={
          props.xLabel
            ? {
                value: props.xLabel,
                position: 'insideBottom',
                offset: -4,
                fill: 'rgb(var(--color-muted))',
                fontSize: 12,
              }
            : undefined
        }
      />
    ) : (
      <XAxis
        dataKey={props.xKey}
        tick={AXIS_TICK}
        tickLine={false}
        axisLine={false}
        label={
          props.xLabel
            ? {
                value: props.xLabel,
                position: 'insideBottom',
                offset: -4,
                fill: 'rgb(var(--color-muted))',
                fontSize: 12,
              }
            : undefined
        }
      />
    );

    const yAxisElement = (
      <YAxis
        scale={effectiveScale === 'log' ? 'log' : 'auto'}
        domain={effectiveScale === 'log' ? logAnalysis.domain : undefined}
        ticks={effectiveScale === 'log' ? logAnalysis.ticks : undefined}
        allowDataOverflow={false}
        width={yAxisWidth}
        tick={AXIS_TICK}
        tickLine={false}
        axisLine={false}
        tickFormatter={yTickFormatter}
        label={
          props.yLabel
            ? {
                value: props.yLabel,
                angle: -90,
                position: 'insideLeft',
                dx: -6,
                style: { textAnchor: 'middle' },
                fill: 'rgb(var(--color-muted))',
                fontSize: 12,
              }
            : undefined
        }
      />
    );

    const tooltipElement = (
      <Tooltip
        content={
          <ChartTooltip
            xLabel={props.xLabel}
            orderedVisibleSeries={visibleSeriesMeta}
            valueFormat={normalizedValueFormat}
          />
        }
        cursor={{ fill: 'rgb(var(--color-accent) / 0.06)', stroke: 'rgb(var(--color-line))' }}
      />
    );

    const staticLegendElement =
      !normalizedInteractiveLegend && visibleSeriesMeta.length > 1 ? (
        <Legend wrapperStyle={{ fontSize: 13 }} />
      ) : null;

    const curveType = isNumericX ? 'linear' : 'monotone';
    const dotConfig =
      normalizedShowDots === false
        ? false
        : normalizedShowDots === true
          ? { r: 3.5 }
          : { r: 3 };

    switch (props.type) {
      case 'bar':
        return (
          <BarChart data={prepared.rows} margin={{ top: 8, right: 16, bottom: 16, left: 4 }}>
            {grid}
            {xAxisElement}
            {yAxisElement}
            {tooltipElement}
            {staticLegendElement}
            {visibleSeriesMeta.map((item) => {
              const isDimmed = highlightedKey !== null && highlightedKey !== item.series.key;
              return (
                <Bar
                  key={item.series.key}
                  dataKey={item.series.key}
                  name={item.series.label ?? item.series.key}
                  fill={item.color}
                  fillOpacity={isDimmed ? 0.22 : 1}
                  radius={[6, 6, 0, 0]}
                />
              );
            })}
          </BarChart>
        );
      case 'area':
        return (
          <AreaChart data={prepared.rows} margin={{ top: 8, right: 16, bottom: 16, left: 4 }}>
            {grid}
            {xAxisElement}
            {yAxisElement}
            {tooltipElement}
            {staticLegendElement}
            {visibleSeriesMeta.map((item) => {
              const isDimmed = highlightedKey !== null && highlightedKey !== item.series.key;
              const isHighlighted = highlightedKey === item.series.key;
              return (
                <Area
                  key={item.series.key}
                  type={curveType}
                  dataKey={item.series.key}
                  name={item.series.label ?? item.series.key}
                  stroke={item.color}
                  fill={item.color}
                  strokeOpacity={isDimmed ? 0.2 : 1}
                  fillOpacity={isDimmed ? 0.04 : 0.18}
                  strokeWidth={isHighlighted ? 3.25 : 2.5}
                  dot={normalizedShowDots === true ? { r: 3.5 } : false}
                  activeDot={{ r: 5 }}
                  connectNulls={false}
                />
              );
            })}
          </AreaChart>
        );
      case 'line':
      default:
        return (
          <LineChart data={prepared.rows} margin={{ top: 8, right: 16, bottom: 16, left: props.yLabel ? 10 : 4 }}>
            {grid}
            {xAxisElement}
            {yAxisElement}
            {tooltipElement}
            {staticLegendElement}
            {visibleSeriesMeta.map((item) => {
              const isDimmed = highlightedKey !== null && highlightedKey !== item.series.key;
              const isHighlighted = highlightedKey === item.series.key;
              return (
                <Line
                  key={item.series.key}
                  type={curveType}
                  dataKey={item.series.key}
                  name={item.series.label ?? item.series.key}
                  stroke={item.color}
                  strokeDasharray={item.dashArray}
                  strokeOpacity={isDimmed ? 0.2 : 1}
                  strokeWidth={isHighlighted ? 3.25 : 2.5}
                  dot={dotConfig}
                  activeDot={{ r: 5 }}
                  connectNulls={false}
                />
              );
            })}
          </LineChart>
        );
    }
  };

  return (
    <figure className="my-8 rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-6">
      <figcaption className="mb-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-ink">{props.title}</p>
            {props.description && (
              <p className="mt-1 text-sm leading-relaxed text-muted">{props.description}</p>
            )}
          </div>

          {normalizedShowScaleToggle && (
            <div className="shrink-0">
              <ChartScaleToggle
                value={effectiveScale}
                isLogDisabled={!logAnalysis.isCompatible}
                disabledReason={logAnalysis.reason}
                onChange={setRequestedScale}
                showReset={isModified}
                onReset={handleReset}
              />
            </div>
          )}
        </div>

        {!normalizedShowScaleToggle && requestedScale === 'log' && !logAnalysis.isCompatible && logAnalysis.reason && (
          <p className="mt-2 text-xs text-muted" role="status">
            {logAnalysis.reason} Showing linear scale.
          </p>
        )}

        {(prepared.hasInvalidYValues || prepared.hasInvalidXValues) && (
          <p className="mt-1.5 text-xs text-muted" role="status">
            Some non-finite data points were omitted.
          </p>
        )}
      </figcaption>

      <div className="h-72 w-full sm:h-80 [&_.recharts-surface:focus:not(:focus-visible)]:outline-none [&_.recharts-wrapper:focus:not(:focus-visible)]:outline-none">
        {safeSeries.length === 0 || prepared.rows.length === 0 ? (
          renderEnhancedChart()
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            {renderEnhancedChart()}
          </ResponsiveContainer>
        )}
      </div>

      {normalizedInteractiveLegend && safeSeries.length > 0 && (
        <ChartLegend
          items={legendItems}
          visibleCount={visibleSeriesMeta.length}
          highlightedKey={highlightedKey}
          onToggle={handleToggleSeries}
          onHighlight={setHighlightedKey}
          onShowAll={!normalizedShowScaleToggle ? handleShowAllSeries : undefined}
        />
      )}

      {props.note && (
        <p className="mt-4 border-t border-line pt-4 text-sm leading-relaxed text-muted">
          {props.note}
        </p>
      )}
    </figure>
  );
}
