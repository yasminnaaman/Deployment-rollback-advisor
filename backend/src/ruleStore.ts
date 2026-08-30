/**
 * ruleStore.ts
 *
 * Simple in-memory store for the structured rules returned by ruleExtractor.
 * Rules are loaded once at startup (and optionally reloaded via /api/reload-runbook).
 *
 * No hardcoded thresholds live here — the runbook → IBM AI pipeline is the
 * sole source of those values.
 */

import { Rule } from './ruleExtractor';

// The live rule set, kept in memory for the lifetime of the process.
let _rules: Rule[] = [];

/** Replace the current rule set with a new one. */
export function setRules(rules: Rule[]): void {
  _rules = rules;
}

/** Return the current rule set (may be empty before rules are loaded). */
export function getRules(): Rule[] {
  return _rules;
}

/** Returns true once at least one rule has been loaded. */
export function hasRules(): boolean {
  return _rules.length > 0;
}
