/**
 * metrics.ts
 *
 * Simulated deployment metrics.
 *
 * Under normal operation the values stay in a healthy range with small
 * deterministic variation so every demo run looks the same.
 *
 * When degradation is active (controlled by degradation.ts) the values are
 * nudged upward each tick until they exceed the runbook thresholds.
 *
 * No real monitoring infrastructure is used.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface MetricSnapshot {
  errorRate:      number;   // percent,  e.g. 1.2 means 1.2 %
  p99Latency:     number;   // ms
  cpuSaturation:  number;   // percent
  timestamp:      number;   // Unix ms
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

/** How many snapshots to keep in the rolling history window. */
const HISTORY_LIMIT = 20;

const _history: MetricSnapshot[] = [];

// ---------------------------------------------------------------------------
// Baseline healthy values
// ---------------------------------------------------------------------------

const HEALTHY = {
  errorRate:     0.5,
  p99Latency:    400,
  cpuSaturation: 40,
};

// ---------------------------------------------------------------------------
// Small deterministic variation
// Produces a triangle-wave oscillation so the metrics look "alive" without
// being random.  period controls how many ticks it takes for one full cycle.
// ---------------------------------------------------------------------------

let _tick = 0;

function wave(amplitude: number, period: number): number {
  const phase = (_tick % period) / period;          // 0 … 1
  return amplitude * (1 - Math.abs(2 * phase - 1)); // triangle 0→amp→0
}

// ---------------------------------------------------------------------------
// Degradation influence
// ---------------------------------------------------------------------------

let _degradationLevel = 0; // 0 = none, increases each tick while active

/**
 * Called by degradation.ts to advance the degradation level by one step.
 * Each step adds a fixed increment to all metrics.
 */
export function applyDegradationStep(): void {
  _degradationLevel += 1;
}

/** Reset degradation back to the healthy baseline. */
export function resetDegradation(): void {
  _degradationLevel = 0;
  _tick = 0;
}

/** How much each degradation step adds to each metric. */
const DEGRADE_STEP = {
  errorRate:     0.8,  // percent per step  (needs >5 % for ROLLBACK rule)
  p99Latency:    180,  // ms per step        (needs >2000 ms for ESCALATE rule)
  cpuSaturation: 8,    // percent per step   (needs >90 % for ESCALATE rule)
};

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Advance the simulation by one tick and record a new snapshot.
 * Call this once per monitoring loop iteration.
 */
export function tick(): MetricSnapshot {
  _tick += 1;

  const snapshot: MetricSnapshot = {
    errorRate:     +(HEALTHY.errorRate     + wave(0.3, 10) + _degradationLevel * DEGRADE_STEP.errorRate    ).toFixed(2),
    p99Latency:    +(HEALTHY.p99Latency    + wave(40,  12) + _degradationLevel * DEGRADE_STEP.p99Latency   ).toFixed(0),
    cpuSaturation: +(HEALTHY.cpuSaturation + wave(5,   8 ) + _degradationLevel * DEGRADE_STEP.cpuSaturation).toFixed(1),
    timestamp:     Date.now(),
  };

  _history.push(snapshot);
  if (_history.length > HISTORY_LIMIT) {
    _history.shift();
  }

  return snapshot;
}

/** Return the most-recently generated snapshot, or null before the first tick. */
export function getCurrentSnapshot(): MetricSnapshot | null {
  return _history.length > 0 ? _history[_history.length - 1] : null;
}

/** Return a copy of the recent history array (oldest first). */
export function getHistory(): MetricSnapshot[] {
  return [..._history];
}

/** Return the current degradation level (0 = healthy). */
export function getDegradationLevel(): number {
  return _degradationLevel;
}
