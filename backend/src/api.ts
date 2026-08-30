/**
 * api.ts
 *
 * All Express route handlers.
 *
 * Mounts under the app instance created in index.ts.
 * Does NOT start the server — that is index.ts's responsibility.
 *
 * Routes
 * ------
 * GET  /api/status           — full status snapshot for the frontend dashboard
 * GET  /api/rules            — currently loaded structured rules
 * POST /api/degradation      — trigger deterministic degradation
 * POST /api/reset            — reset simulation to healthy state
 * POST /api/reload-runbook   — reload runbook and re-extract rules via IBM AI
 */

import { Router, Request, Response } from 'express';
import { getRules, setRules, hasRules } from './ruleStore';
import { getCurrentSnapshot, getHistory, getDegradationLevel } from './metrics';
import { triggerDegradation, resetDegradation, isDegradationActive } from './degradation';
import { evaluate, resetConsecutiveCounts } from './decisionEngine';
import { analyzeTrends } from './trendAnalysis';
import { loadRunbook } from './runbookLoader';
import { extractRulesFromRunbook } from './ruleExtractor';

export const router = Router();

// ---------------------------------------------------------------------------
// GET /api/status
// ---------------------------------------------------------------------------

router.get('/status', (_req: Request, res: Response) => {
  const snapshot   = getCurrentSnapshot();
  const history    = getHistory();
  const rules      = getRules();
  const predictions = snapshot ? analyzeTrends(history, rules) : [];
  const decision   = snapshot && rules.length > 0
    ? evaluate(rules, snapshot)
    : { status: 'PROCEED', reason: 'No rules loaded yet.', severity: 'NORMAL', triggeredRules: [] };

  const metrics = snapshot
    ? { errorRate: snapshot.errorRate, p99Latency: snapshot.p99Latency, cpuSaturation: snapshot.cpuSaturation }
    : { errorRate: 0, p99Latency: 0, cpuSaturation: 0 };

  res.json({
    metrics,
    decision: {
      status:   decision.status,
      reason:   decision.reason,
      severity: decision.severity,
    },
    triggeredRules:    (decision as { triggeredRules?: unknown }).triggeredRules ?? [],
    predictions,
    history:           history.map(s => ({
      errorRate:     s.errorRate,
      p99Latency:    s.p99Latency,
      cpuSaturation: s.cpuSaturation,
      timestamp:     s.timestamp,
    })),
    degradationActive: isDegradationActive(),
    degradationLevel:  getDegradationLevel(),
    rules,
    rulesSource:       hasRules() ? 'ibm-watsonx-ai' : 'none',
  });
});

// ---------------------------------------------------------------------------
// GET /api/rules
// ---------------------------------------------------------------------------

router.get('/rules', (_req: Request, res: Response) => {
  res.json({ rules: getRules(), count: getRules().length });
});

// ---------------------------------------------------------------------------
// POST /api/degradation
// ---------------------------------------------------------------------------

router.post('/degradation', (_req: Request, res: Response) => {
  triggerDegradation();
  res.json({ message: 'Degradation triggered. Metrics will worsen each monitoring tick.' });
});

// ---------------------------------------------------------------------------
// POST /api/reset
// ---------------------------------------------------------------------------

router.post('/reset', (_req: Request, res: Response) => {
  resetDegradation();
  resetConsecutiveCounts();
  res.json({ message: 'Simulation reset to healthy state. Consecutive-check counters cleared.' });
});

// ---------------------------------------------------------------------------
// POST /api/reload-runbook
// ---------------------------------------------------------------------------

router.post('/reload-runbook', async (_req: Request, res: Response) => {
  try {
    const runbookText = loadRunbook();
    const rules = await extractRulesFromRunbook(runbookText);
    setRules(rules);
    res.json({ message: `Runbook reloaded. ${rules.length} rule(s) extracted via IBM watsonx.ai.`, rules });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(503).json({
      error:   'Runbook reload failed.',
      detail:  message,
      hint:    'Check that WATSONX_API_KEY and WATSONX_PROJECT_ID are set correctly.',
    });
  }
});
