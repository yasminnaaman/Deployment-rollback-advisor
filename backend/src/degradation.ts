/**
 * degradation.ts
 *
 * Deterministic degradation controller.
 *
 * Calling triggerDegradation() starts a progressive worsening of the
 * simulated metrics.  Each monitoring loop tick advances the degradation
 * by one step via metrics.applyDegradationStep().
 *
 * The degradation is intentionally deterministic so the demo always follows
 * the same path:
 *
 *   healthy → metrics rise → ESCALATE → ROLLBACK
 *
 * Calling resetDegradation() stops the worsening and returns the simulation
 * to the healthy baseline.
 */

import { applyDegradationStep, resetDegradation as metricsReset } from './metrics';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let _active = false;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Start deterministic degradation.
 * From this point forward, every call to advanceDegradation() (made by the
 * monitoring loop) pushes metrics further toward the rollback thresholds.
 */
export function triggerDegradation(): void {
  _active = true;
}

/**
 * Stop degradation and reset simulated metrics to the healthy baseline.
 */
export function resetDegradation(): void {
  _active = false;
  metricsReset();
}

/**
 * Called once per monitoring loop tick.
 * Advances the degradation level in the metrics module when degradation is active.
 */
export function advanceDegradation(): void {
  if (_active) {
    applyDegradationStep();
  }
}

/** Returns true while degradation is in progress. */
export function isDegradationActive(): boolean {
  return _active;
}
