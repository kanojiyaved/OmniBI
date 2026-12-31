import { AggregationType } from '../../types';

export function numericValue(raw: unknown): number {
  const text = typeof raw === 'string' ? raw.replace(/[$€£¥₹,%\s]/g, '') : raw;
  const number = text === '' || text == null ? NaN : Number(text);
  return Number.isFinite(number) ? number : NaN;
}

/**
 * Computes pure mathematical and statistical aggregations across tabular records.
 */
export const computeSum = (data: Record<string, any>[], column: string): number => {
  let sum = 0;
  for (const row of data) {
    const val = row[column];
    if (val !== null && val !== undefined && val !== '') {
      const clean = numericValue(val);
      if (!isNaN(clean)) {
        sum += clean;
      }
    }
  }
  return Number(sum.toFixed(2));
};

export const computeAverage = (data: Record<string, any>[], column: string): number => {
  let sum = 0;
  let count = 0;
  for (const row of data) {
    const val = row[column];
    if (val !== null && val !== undefined && val !== '') {
      const clean = numericValue(val);
      if (!isNaN(clean)) {
        sum += clean;
        count++;
      }
    }
  }
  return count > 0 ? Number((sum / count).toFixed(2)) : 0;
};

export const computeCount = (data: Record<string, any>[]): number => {
  return data.length;
};

export const computeUniqueCount = (data: Record<string, any>[], column: string): number => {
  const uniqueSet = new Set<string>();
  for (const row of data) {
    const val = row[column];
    if (val !== null && val !== undefined && val !== '') {
      const key = String(val).trim();
      if (key) uniqueSet.add(key);
    }
  }
  return uniqueSet.size;
};

export const computeMin = (data: Record<string, any>[], column: string): number => {
  let min: number | null = null;
  for (const row of data) {
    const val = row[column];
    if (val !== null && val !== undefined && val !== '') {
      const clean = numericValue(val);
      if (!isNaN(clean)) {
        if (min === null || clean < min) min = clean;
      }
    }
  }
  return min !== null ? Number(min.toFixed(2)) : 0;
};

export const computeMax = (data: Record<string, any>[], column: string): number => {
  let max: number | null = null;
  for (const row of data) {
    const val = row[column];
    if (val !== null && val !== undefined && val !== '') {
      const clean = numericValue(val);
      if (!isNaN(clean)) {
        if (max === null || clean > max) max = clean;
      }
    }
  }
  return max !== null ? Number(max.toFixed(2)) : 0;
};

/**
 * Computes the statistical median of a numeric column.
 */
export const computeMedian = (data: Record<string, any>[], column: string): number => {
  const values: number[] = [];
  for (const row of data) {
    const val = row[column];
    if (val !== null && val !== undefined && val !== '') {
      const clean = numericValue(val);
      if (!isNaN(clean)) {
        values.push(clean);
      }
    }
  }

  if (values.length === 0) return 0;
  values.sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  if (values.length % 2 !== 0) {
    return Number(values[mid].toFixed(2));
  }
  return Number(((values[mid - 1] + values[mid]) / 2).toFixed(2));
};

/**
 * Safely computes ratio (numerator / denominator) with division-by-zero protection.
 */
export const computeRatio = (
  numerator: number | null | undefined,
  denominator: number | null | undefined,
  multiplier: number = 1
): number | null => {
  if (
    numerator === null ||
    numerator === undefined ||
    isNaN(numerator) ||
    denominator === null ||
    denominator === undefined ||
    isNaN(denominator) ||
    denominator === 0
  ) {
    return 0; // Safe default preventing Infinity or NaN
  }
  return Number(((numerator / denominator) * multiplier).toFixed(2));
};

/**
 * Safely computes percentage (part / whole * 100) with division-by-zero protection.
 */
export const computePercentage = (
  part: number | null | undefined,
  whole: number | null | undefined
): number | null => {
  return computeRatio(part, whole, 100);
};

// Use the date as written in the source, including for timestamps with a time zone.
function calendarMonth(value: unknown): number | undefined {
  const text = String(value ?? '').trim();
  const iso = /^(\d{4})-(\d{2})(?:-(\d{2}))?(?:[T ]|$)/.exec(text);
  if (iso) {
    const year = Number(iso[1]), month = Number(iso[2]), day = Number(iso[3] ?? 1);
    if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return;
    return year * 12 + month - 1;
  }
  if (!/\d{4}/.test(text) || /^\d+$/.test(text)) return;
  const date = new Date(text);
  if (!Number.isNaN(date.getTime())) return date.getFullYear() * 12 + date.getMonth();
}

export function computeMoMGrowth(data: Record<string, any>[], metricColumn: string, dateColumn?: string) {
  const totals = new Map<number, number>();
  let latest = -Infinity;
  if (dateColumn) {
    for (const row of data) {
      const month = calendarMonth(row[dateColumn]);
      const value = numericValue(row[metricColumn]);
      if (month === undefined || !Number.isFinite(value)) continue;
      totals.set(month, (totals.get(month) ?? 0) + value);
      latest = Math.max(latest, month);
    }
  }
  const label = (month: number) => `${Math.floor(month / 12)}-${String(month % 12 + 1).padStart(2, '0')}`;
  const previousPeriod = Number((totals.get(latest - 1) ?? 0).toFixed(2));
  const currentPeriod = Number((totals.get(latest) ?? 0).toFixed(2));
  const growthPct = previousPeriod === 0 ? null
    : Number(((currentPeriod - previousPeriod) / Math.abs(previousPeriod) * 100).toFixed(1));
  const trend: 'up' | 'down' | 'neutral' = !growthPct ? 'neutral' : growthPct > 0 ? 'up' : 'down';
  return {
    previousPeriod, currentPeriod, growthPct, trend,
    previousMonth: totals.has(latest - 1) ? label(latest - 1) : undefined,
    currentMonth: totals.size ? label(latest) : undefined,
  };
}

/**
 * Computes sparkline trajectory values (5 to 10 points) across a metric time series.
 */
export const computeSparkline = (
  data: Record<string, any>[],
  metricColumn: string,
  dateColumn?: string,
  buckets: number = 7
): number[] => {
  if (data.length === 0) return [0, 0, 0, 0, 0, 0, 0];

  let sortedData = [...data];
  if (dateColumn) {
    sortedData.sort((a, b) => {
      const tA = Date.parse(String(a[dateColumn])) || 0;
      const tB = Date.parse(String(b[dateColumn])) || 0;
      return tA - tB;
    });
  }

  const total = sortedData.length;
  const chunkSize = Math.max(1, Math.floor(total / buckets));
  const points: number[] = [];

  for (let i = 0; i < buckets; i++) {
    const start = i * chunkSize;
    const end = i === buckets - 1 ? total : (i + 1) * chunkSize;
    const slice = sortedData.slice(start, end);
    const sum = computeSum(slice, metricColumn);
    points.push(sum);
  }

  return points;
};

/**
 * Generic aggregation router.
 */
export const executeAggregation = (
  data: Record<string, any>[],
  column: string,
  aggregation: AggregationType,
  dateColumn?: string
): number => {
  switch (aggregation) {
    case 'sum':
      return computeSum(data, column);
    case 'avg':
      return computeAverage(data, column);
    case 'count':
      return computeCount(data);
    case 'unique_count':
      return computeUniqueCount(data, column);
    case 'min':
      return computeMin(data, column);
    case 'max':
      return computeMax(data, column);
    case 'median':
      return computeMedian(data, column);
    case 'growth_mom':
      return computeMoMGrowth(data, column, dateColumn).growthPct ?? 0;
    default:
      return computeSum(data, column);
  }
};
