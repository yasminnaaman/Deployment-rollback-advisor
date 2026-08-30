/**
 * decisionEngine.ts
 *
 * Deterministic rule evaluator.
 *
 * Receives the current metrics snapshot and the rules held in ruleStore.
 * Evaluates each rule against the metrics, respects consecutive-check
 * requirements, and returns the highest-priority decision.
 *
 * IMPORTANT: No thresholds are hardcoded here.
 * All thresholds come from the structured rules returned by IBM watsonx.ai
 * after interpreting deployment-runbook.md.
 *
 * Decision priority (from the runbook): ROLLBACK > ESCALATE > PROCEED
 */

import { Rule } from './ruleExtractor';
import { MetricSnapshot } from './metrics';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DecisionResult {
  status:        'PROCEED' | 'ESCALATE' | 'ROLLBACK';
  reason:        string;
  severity:      string;
  triggeredRules: Rule[];
}

// ---------------------------------------------------------------------------
// Consecutive-check counters
// One counter per rule id; persists for the lifetime of the process.
// ---------------------------------------------------------------------------

const consecutiveCounts: Record<string, number> = {};

/** Reset all consecutive-check counters (called by POST /api/reset). */
export function resetConsecutiveCounts(): void {
  for (const key of Object.keys(consecutiveCounts)) {
    delete consecutiveCounts[key];
  }
}

// ---------------------------------------------------------------------------
// Metric resolver
// Maps the metric name string from a Rule to its value in the snapshot.
// ---------------------------------------------------------------------------

function resolveMetric(metricName: string | null, snapshot: MetricSnapshot): number | undefined {
  if (!metricName) return undefined;

  // Normalise to lowercase + underscores so minor AI wording variations still match
  const key = metricName.toLowerCase().replace(/[\s-]+/g, '_').replace(/[^a-z0-9_]/g, '');

  if (key === 'error_rate'     || key === 'errorrate')     return snapshot.errorRate;
  if (key === 'p99_latency'    || key === 'p99latency')    return snapshot.p99Latency;
  if (key === 'cpu_saturation' || key === 'cpusaturation') return snapshot.cpuSaturation;

  return undefined;
}

// ---------------------------------------------------------------------------
// Priority helper
// ---------------------------------------------------------------------------

const PRIORITY: Record<string, number> = { ROLLBACK: 0, ESCALATE: 1, PROCEED: 2 };

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Evaluate the current metrics against every rule in the store and return
 * the highest-priority decision.
 *
 * @param rules    - Rules from ruleStore (extracted by IBM AI from the runbook).
 * @param snapshot - Current simulated metrics snapshot.
 */
export function evaluate(rules: Rule[], snapshot: MetricSnapshot): DecisionResult {
  const fired: Rule[] = [];

  for (const rule of rules) {
    if (rule.action === 'PROCEED') continue; // PROCEED is the fallback; skip in evaluation loop

    const value = resolveMetric(rule.metric, snapshot);
    if (value === undefined || rule.threshold === null) continue;

    const breached = value > rule.threshold;

    // Update consecutive counter
    if (breached) {
      consecutiveCounts[rule.id] = (consecutiveCounts[rule.id] ?? 0) + 1;
    } else {
      consecutiveCounts[rule.id] = 0;
    }

    const required = rule.consecutiveChecks ?? 1;
    if (breached && consecutiveCounts[rule.id] >= required) {
      fired.push(rule);
    }
  }

  if (fired.length === 0) {
    return {
      status:        'PROCEED',
      reason:        'All monitored deployment health metrics are within acceptable limits.',
      severity:      'NORMAL',
      triggeredRules: [],
    };
  }

  // Sort by priority; highest-priority rule drives the top-level decision
  fired.sort((a, b) => (PRIORITY[a.action] ?? 99) - (PRIORITY[b.action] ?? 99));
  const top = fired[0];

  return {
    status:        top.action as 'PROCEED' | 'ESCALATE' | 'ROLLBACK',
    reason:        top.reason,
    severity:      top.severity,
    triggeredRules: fired,
  };
}
