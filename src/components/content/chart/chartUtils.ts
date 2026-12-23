export type ChartType = 'bar' | 'line' | 'area' | 'pie' | 'scatter';
export type ChartYScale = 'linear' | 'log';
export type ChartXScale = 'category' | 'numeric';
export type ChartValueFormat = 'standard' | 'compact' | 'scientific';
export type ChartSeriesStyle = 'legacy' | 'distinct';

export interface ChartSeries {
  key: string;
  label?: string;
  color?: string;
}

export type ChartDataRow = Record<string, string | number | null | undefined>;

export const LEGACY_PALETTE = [
  '#8067F5',
  '#3BA7D9',
  '#20A779',
  '#E8A43A',
  '#E56A79',
] as const;

export const ENHANCED_PALETTE = [
  '#8067F5',
  '#3BA7D9',
  '#5265D8',
  '#159A9C',
  '#20A779',
  '#E8A43A',
  '#E56A79',
  '#EA783D',
  '#D94352',
  '#A23B72',
] as const;

const SERIES_DASH_PATTERNS: Array<string | undefined> = [
  undefined,
  '6 3',
  '2 2',
  '8 3 2 3',
  '10 4',
];

const SUPERSCRIPT_DIGITS: Record<string, string> = {
  '-': '⁻',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

const STANDARD_FORMATTER = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 2,
});

const FINE_STANDARD_FORMATTER = new Intl.NumberFormat('en-US', {
  maximumSignificantDigits: 3,
});

const COMPACT_FORMATTER = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 2,
});

export function normalizeYScale(value: unknown): ChartYScale | undefined {
  return value === 'linear' || value === 'log' ? value : undefined;
}

export function normalizeXScale(value: unknown): ChartXScale | undefined {
  return value === 'category' || value === 'numeric' ? value : undefined;
}

export function normalizeValueFormat(value: unknown): ChartValueFormat | undefined {
  return value === 'standard' || value === 'compact' || value === 'scientific'
    ? value
    : undefined;
}

export function normalizeOptionalBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

export function normalizeSeriesStyle(value: unknown): ChartSeriesStyle | undefined {
  return value === 'legacy' || value === 'distinct' ? value : undefined;
}

export function resolveSeriesColor(
  series: ChartSeries,
  index: number,
  useEnhancedPalette: boolean
): string {
  if (series.color) return series.color;
  const palette = useEnhancedPalette ? ENHANCED_PALETTE : LEGACY_PALETTE;
  return palette[index % palette.length];
}

export function resolveSeriesDashArray(
  index: number,
  totalSeries: number,
  useEnhancedCues: boolean
): string | undefined {
  if (!useEnhancedCues || totalSeries <= 5) return undefined;
  return SERIES_DASH_PATTERNS[Math.floor(index / 5) % SERIES_DASH_PATTERNS.length];
}

function toSuperscript(exponent: number): string {
  return String(exponent)
    .split('')
    .map((ch) => SUPERSCRIPT_DIGITS[ch] ?? ch)
    .join('');
}

export function formatScientific(value: number): string {
  if (!Number.isFinite(value)) return '—';
  if (value === 0) return '0';

  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const exponent = Math.floor(Math.log10(abs));
  const mantissa = abs / Math.pow(10, exponent);
  const roundedMantissa = Number(mantissa.toFixed(2));

  // Handle rounding up to 10 (e.g. 9.999 -> 10)
  if (roundedMantissa >= 10) {
    return `${sign}1 × 10${toSuperscript(exponent + 1)}`;
  }

  const mantissaStr = STANDARD_FORMATTER.format(roundedMantissa);
  return `${sign}${mantissaStr} × 10${toSuperscript(exponent)}`;
}

export function formatChartNumber(
  value: unknown,
  format: ChartValueFormat = 'standard'
): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '';
  }
  if (value === 0) return '0';

  const abs = Math.abs(value);

  if (format === 'scientific') {
    return formatScientific(value);
  }

  if (abs >= 1e15 || (abs > 0 && abs < 1e-4)) {
    return formatScientific(value);
  }

  if (format === 'compact') {
    if (abs < 1) {
      return FINE_STANDARD_FORMATTER.format(value);
    }
    return COMPACT_FORMATTER.format(value);
  }

  if (abs < 0.01) {
    return FINE_STANDARD_FORMATTER.format(value);
  }

  return STANDARD_FORMATTER.format(value);
}

export function formatTooltipNumber(
  value: unknown,
  format?: ChartValueFormat
): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '—';
  }
  if (value === 0) return '0';

  if (format === 'scientific') {
    return formatScientific(value);
  }

  const abs = Math.abs(value);
  if (abs >= 1e9 || (abs > 0 && abs < 1e-4)) {
    return formatScientific(value);
  }
  if (abs < 0.01) {
    return FINE_STANDARD_FORMATTER.format(value);
  }
  return STANDARD_FORMATTER.format(value);
}

export function isLogScaleSupportedForChartType(type: ChartType): boolean {
  return type === 'line' || type === 'scatter';
}

export interface LogScaleAnalysis {
  isCompatible: boolean;
  reason?: string;
  domain?: [number, number];
  ticks?: number[];
  hasInvalidValues: boolean;
}

export function generateLogTicks(domainMin: number, domainMax: number): number[] {
  if (!Number.isFinite(domainMin) || !Number.isFinite(domainMax) || domainMin <= 0 || domainMax <= domainMin) {
    return [];
  }

  const minExp = Math.floor(Math.log10(domainMin));
  const maxExp = Math.ceil(Math.log10(domainMax));
  const decadeSpan = maxExp - minExp;

  if (decadeSpan <= 1) {
    const ticks: number[] = [];
    for (let exp = minExp; exp <= maxExp; exp++) {
      for (const mult of [1, 2, 5]) {
        const candidate = Number((mult * Math.pow(10, exp)).toPrecision(6));
        if (candidate >= domainMin * 0.999999 && candidate <= domainMax * 1.000001 && Number.isFinite(candidate)) {
          ticks.push(candidate);
        }
      }
    }
    return ticks;
  }

  const step = decadeSpan > 11 ? Math.ceil(decadeSpan / 9) : 1;
  const ticks: number[] = [];
  for (let exp = minExp; exp <= maxExp; exp += step) {
    const val = Number(Math.pow(10, exp).toPrecision(6));
    if (Number.isFinite(val) && val > 0) {
      ticks.push(val);
    }
  }

  const lastTick = ticks[ticks.length - 1];
  const topVal = Number(Math.pow(10, maxExp).toPrecision(6));
  if (Number.isFinite(topVal) && topVal > 0 && lastTick !== topVal && topVal <= domainMax * 1.000001) {
    ticks.push(topVal);
  }

  return ticks;
}

export function analyzeLogScale(
  data: ReadonlyArray<Record<string, unknown>>,
  visibleSeries: ReadonlyArray<ChartSeries>,
  chartType: ChartType
): LogScaleAnalysis {
  if (!isLogScaleSupportedForChartType(chartType)) {
    return {
      isCompatible: false,
      reason: `Logarithmic scale is not supported for ${chartType} charts.`,
      hasInvalidValues: false,
    };
  }

  if (visibleSeries.length === 0 || data.length === 0) {
    return {
      isCompatible: false,
      reason: 'No data available for logarithmic scale.',
      hasInvalidValues: false,
    };
  }

  let minPositive = Infinity;
  let maxPositive = -Infinity;
  let positiveCount = 0;
  let hasZeroOrNegative = false;
  let hasInvalidValues = false;

  for (const row of data) {
    for (const series of visibleSeries) {
      const raw = row[series.key];
      if (raw === undefined || raw === null) continue;
      if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        hasInvalidValues = true;
        continue;
      }
      if (raw <= 0) {
        hasZeroOrNegative = true;
        continue;
      }
      positiveCount++;
      if (raw < minPositive) minPositive = raw;
      if (raw > maxPositive) maxPositive = raw;
    }
  }

  if (hasZeroOrNegative) {
    return {
      isCompatible: false,
      reason: 'Logarithmic scale requires strictly positive values (> 0).',
      hasInvalidValues,
    };
  }

  if (positiveCount === 0 || !Number.isFinite(minPositive) || !Number.isFinite(maxPositive)) {
    return {
      isCompatible: false,
      reason: 'No valid positive values available for logarithmic scale.',
      hasInvalidValues,
    };
  }

  let domainMin: number;
  let domainMax: number;

  if (minPositive === maxPositive) {
    const lowerCandidate = minPositive / 10;
    const upperCandidate = maxPositive * 10;
    domainMin = lowerCandidate > 0 && Number.isFinite(lowerCandidate) ? lowerCandidate : minPositive * 0.5;
    domainMax = Number.isFinite(upperCandidate) ? upperCandidate : maxPositive;
    if (domainMin >= domainMax) {
      domainMin = minPositive * 0.5;
      domainMax = maxPositive;
    }
  } else {
    const minExp = Math.floor(Math.log10(minPositive));
    const maxExp = Math.ceil(Math.log10(maxPositive));
    const lower = Math.pow(10, minExp);
    const upper = Math.pow(10, maxExp);
    domainMin = lower > 0 && Number.isFinite(lower) ? lower : minPositive;
    domainMax = Number.isFinite(upper) ? upper : maxPositive;
  }

  const ticks = generateLogTicks(domainMin, domainMax);

  return {
    isCompatible: true,
    domain: [domainMin, domainMax],
    ticks,
    hasInvalidValues,
  };
}

export interface PreparedChartData {
  rows: ChartDataRow[];
  xDomain?: [number, number];
  hasInvalidYValues: boolean;
  hasInvalidXValues: boolean;
}

export function prepareChartData(
  data: ReadonlyArray<Record<string, unknown>>,
  xKey: string,
  series: ReadonlyArray<ChartSeries>,
  xScale: ChartXScale | undefined,
  chartType: ChartType
): PreparedChartData {
  if (!Array.isArray(data) || data.length === 0) {
    return {
      rows: [],
      hasInvalidYValues: false,
      hasInvalidXValues: false,
    };
  }

  let hasInvalidYValues = false;
  let hasInvalidXValues = false;
  const isNumericX = xScale === 'numeric' && (chartType === 'line' || chartType === 'area');

  const sanitizedRows: ChartDataRow[] = [];

  for (const row of data) {
    if (!row || typeof row !== 'object') continue;

    if (isNumericX) {
      const xVal = row[xKey];
      if (typeof xVal !== 'number' || !Number.isFinite(xVal)) {
        hasInvalidXValues = true;
        continue;
      }
    }

    let rowModified = false;
    const copy: ChartDataRow = { ...(row as ChartDataRow) };

    for (const s of series) {
      const raw = copy[s.key];
      if (raw !== undefined && raw !== null && typeof raw === 'number' && !Number.isFinite(raw)) {
        copy[s.key] = null;
        hasInvalidYValues = true;
        rowModified = true;
      }
    }

    sanitizedRows.push(rowModified ? copy : (row as ChartDataRow));
  }

  if (!isNumericX) {
    return {
      rows: sanitizedRows,
      hasInvalidYValues,
      hasInvalidXValues,
    };
  }

  const sortedRows = [...sanitizedRows].sort((a, b) => Number(a[xKey]) - Number(b[xKey]));

  if (sortedRows.length === 0) {
    return {
      rows: [],
      hasInvalidYValues,
      hasInvalidXValues,
    };
  }

  const minX = Number(sortedRows[0][xKey]);
  const maxX = Number(sortedRows[sortedRows.length - 1][xKey]);
  const xDomain: [number, number] = minX === maxX ? [minX - 1, maxX + 1] : [minX, maxX];

  return {
    rows: sortedRows,
    xDomain,
    hasInvalidYValues,
    hasInvalidXValues,
  };
}
