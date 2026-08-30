/**
 * trendAnalysis.ts
 *
 * Simple, explainable trend analysis using linear regression (least-squares).
 *
 * For each metric we fit a straight line through the recent history values.
 * The slope tells us how fast the metric is changing per check.
 * We then estimate how many more checks until it would cross a given threshold.
 *
 * No machine-learning library is used — just arithmetic that can be explained
 * on a whiteboard in 60 seconds.
 */

import { MetricSnapshot } from './metrics';
import { Rule } from './ruleExtractor';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface TrendPrediction {
  metric:                 string;
  currentValue:           number;
  threshold:              number;
  thresholdUnit:          string | null;
  trendDirection:         'rising' | 'falling' | 'stable';
  /** How many monitoring ticks until the threshold is estimated to be crossed.
   *  null when the metric is moving away from the threshold or is already past it. */
  estimatedChecksUntilThreshold: number | null;
  message:                string;
}

// ---------------------------------------------------------------------------
// Linear regression helpers
// ---------------------------------------------------------------------------

/**
 * Compute the slope (m) of the best-fit line through the given y values.
 * x is implicitly 0, 1, 2, … (check index).
 *
 * Returns 0 if fewer than 2 points are available.
 */
function slope(values: number[]): number {
  const n = values.length;
  if (n < 2) return 0;

  const xMean = (n - 1) / 2;
  const yMean = values.reduce((s, v) => s + v, 0) / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - xMean) * (values[i] - yMean);
    den += (i - xMean) ** 2;
  }

  return den === 0 ? 0 : num / den;
}

// ---------------------------------------------------------------------------
// Metric extractor helpers
// ---------------------------------------------------------------------------

function extractValues(history: MetricSnapshot[], field: keyof MetricSnapshot): number[] {
  return history.map(s => s[field] as number);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Analyse recent metric history against the extracted rules and return
 * one TrendPrediction per relevant rule.
 *
 * @param history - Recent metric snapshots (oldest first).
 * @param rules   - Rules from ruleStore (source of thresholds).
 */
export function analyzeTrends(history: MetricSnapshot[], rules: Rule[]): TrendPrediction[] {
  if (history.length < 2) return [];

  const predictions: TrendPrediction[] = [];

  for (const rule of rules) {
    if (rule.threshold === null || rule.metric === null) continue;
    if (rule.action === 'PROCEED') continue;

    // Map rule metric name to snapshot field
    const normKey = rule.metric.toLowerCase().replace(/[\s-]+/g, '_').replace(/[^a-z0-9_]/g, '');

    let values: number[];
    let currentValue: number;
    let metricLabel: string;

    if (normKey === 'error_rate' || normKey === 'errorrate') {
      values = extractValues(history, 'errorRate');
      currentValue = history[history.length - 1].errorRate;
      metricLabel = 'Error rate';
    } else if (normKey === 'p99_latency' || normKey === 'p99latency') {
      values = extractValues(history, 'p99Latency');
      currentValue = history[history.length - 1].p99Latency;
      metricLabel = 'P99 latency';
    } else if (normKey === 'cpu_saturation' || normKey === 'cpusaturation') {
      values = extractValues(history, 'cpuSaturation');
      currentValue = history[history.length - 1].cpuSaturation;
      metricLabel = 'CPU saturation';
    } else {
      continue;
    }

    const m = slope(values);
    const threshold = rule.threshold;
    const unit = rule.thresholdUnit ?? '';

    let trendDirection: TrendPrediction['trendDirection'];
    if (m > 0.05) trendDirection = 'rising';
    else if (m < -0.05) trendDirection = 'falling';
    else trendDirection = 'stable';

    // Estimate how many checks until the threshold is crossed
    let estimatedChecks: number | null = null;
    if (m > 0 && currentValue < threshold) {
      estimatedChecks = Math.ceil((threshold - currentValue) / m);
    }

    // Build a human-readable message
    let message: string;
    if (currentValue >= threshold) {
      message = `${metricLabel} (${currentValue}${unit}) has already exceeded the threshold of ${threshold}${unit}.`;
    } else if (trendDirection === 'stable') {
      message = `${metricLabel} is stable at ${currentValue}${unit} (threshold: ${threshold}${unit}).`;
    } else if (trendDirection === 'falling') {
      message = `${metricLabel} is falling (${currentValue}${unit}); no threshold risk.`;
    } else if (estimatedChecks !== null) {
      message = `${metricLabel} is rising and is estimated to exceed the ${rule.action.toLowerCase()} threshold of ${threshold}${unit} in approximately ${estimatedChecks} check(s).`;
    } else {
      message = `${metricLabel} is rising (${currentValue}${unit}); threshold is ${threshold}${unit}.`;
    }

    predictions.push({
      metric:       rule.metric,
      currentValue,
      threshold,
      thresholdUnit: rule.thresholdUnit,
      trendDirection,
      estimatedChecksUntilThreshold: estimatedChecks,
      message,
    });
  }

  return predictions;
}
