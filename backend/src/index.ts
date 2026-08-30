/**
 * index.ts
 *
 * Application entry point.
 *
 * Startup sequence
 * ----------------
 * 1. Load the runbook from disk (runbookLoader — always works, no credentials needed).
 * 2. Attempt to extract structured rules via IBM watsonx.ai (ruleExtractor).
 *    If credentials are missing or the call fails, the server continues running
 *    with an empty rule set and logs a clear warning.  The simulation still
 *    works; decisions will simply report "no rules loaded".
 * 3. Store rules in ruleStore.
 * 4. Start the monitoring loop (every MONITOR_INTERVAL_MS).
 * 5. Start the Express server.
 *
 * Monitoring loop (per tick)
 * --------------------------
 * a. Advance degradation (no-op when inactive).
 * b. Generate the next simulated metrics snapshot.
 * c. Evaluate rules against the snapshot.
 * d. Log the decision to the console.
 * e. Status is always available via GET /api/status.
 */

import path from 'path';

// ---------------------------------------------------------------------------
// Load .env before anything else — works regardless of which directory the
// process is launched from.  In the compiled output __dirname is backend/dist/,
// so '..' reaches backend/.env.  At ts-node runtime __dirname is backend/src/,
// which also puts '..' at backend/.env.
// ---------------------------------------------------------------------------
const envPath = path.resolve(__dirname, '..', '.env');
try {
  process.loadEnvFile(envPath);
} catch {
  // If the file is absent, fall through — env vars may already be set in the
  // shell (e.g. CI/CD).  Missing credentials are caught later in ruleExtractor.
}

import express, { Request, Response } from 'express';
import cors from 'cors';
import { loadRunbook } from './runbookLoader';
import { extractRulesFromRunbook } from './ruleExtractor';
import { setRules, hasRules } from './ruleStore';
import { tick } from './metrics';
import { advanceDegradation } from './degradation';
import { evaluate } from './decisionEngine';
import { getRules } from './ruleStore';
import { router as apiRouter } from './api';

const app  = express();
const PORT = process.env['PORT'] ? parseInt(process.env['PORT'], 10) : 3000;

/** How often the monitoring loop runs (ms). 5 s is comfortable for a live demo. */
const MONITOR_INTERVAL_MS = 5_000;

app.use(cors());
app.use(express.json());

// ---------------------------------------------------------------------------
// Root health-check (kept for backward compatibility)
// ---------------------------------------------------------------------------

app.get('/', (_req: Request, res: Response) => {
  res.json({
    message:     'Deployment Health Advisor backend is running',
    rulesLoaded: hasRules(),
    rulesCount:  getRules().length,
    endpoints: [
      'GET  /api/status',
      'GET  /api/rules',
      'POST /api/degradation',
      'POST /api/reset',
      'POST /api/reload-runbook',
    ],
  });
});

// Mount all /api/* routes
app.use('/api', apiRouter);

// ---------------------------------------------------------------------------
// Monitoring loop
// ---------------------------------------------------------------------------

function runMonitoringLoop(): void {
  // Advance degradation (no-op when inactive)
  advanceDegradation();

  // Generate a new metrics snapshot
  const snapshot = tick();

  // Evaluate rules (may be empty if IBM AI was unavailable at startup)
  const rules    = getRules();
  const decision = rules.length > 0
    ? evaluate(rules, snapshot)
    : { status: 'PROCEED', reason: 'No rules loaded.', severity: 'NORMAL' };

  console.log(
    `[monitor] errorRate=${snapshot.errorRate}%  p99=${snapshot.p99Latency}ms  cpu=${snapshot.cpuSaturation}%` +
    `  → ${decision.status} (${decision.severity})`
  );
}

// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------

async function start(): Promise<void> {
  // 1. Load runbook from disk
  console.log('[startup] Loading runbook...');
  let runbookText: string;
  try {
    runbookText = loadRunbook();
    console.log('[startup] Runbook loaded successfully.');
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[startup] ERROR: Could not load runbook — ${msg}`);
    process.exit(1);
  }

  // 2. Attempt IBM watsonx.ai rule extraction
  console.log('[startup] Attempting rule extraction via IBM watsonx.ai...');
  try {
    const rules = await extractRulesFromRunbook(runbookText);
    setRules(rules);
    console.log(`[startup] ${rules.length} rule(s) extracted and stored.`);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    // Log clearly without leaking secrets (ruleExtractor never puts keys in messages)
    console.warn('[startup] WARNING: IBM watsonx.ai rule extraction failed.');
    console.warn(`[startup] Reason: ${msg}`);
    console.warn('[startup] The server will run with no rules loaded.');
    console.warn('[startup] Call POST /api/reload-runbook once credentials are available.');
  }

  // 3. Start monitoring loop
  setInterval(runMonitoringLoop, MONITOR_INTERVAL_MS);
  // Run one tick immediately so /api/status has data before the first interval fires
  runMonitoringLoop();

  // 4. Start HTTP server
  app.listen(PORT, () => {
    console.log(`[startup] Server listening on http://localhost:${PORT}`);
    console.log(`[startup] Rules loaded: ${hasRules() ? getRules().length : 0}`);
    console.log(`[startup] IBM AI integration: ${hasRules() ? 'ACTIVE' : 'UNAVAILABLE — rules not loaded'}`);
  });
}

start().catch((err: unknown) => {
  console.error('[startup] Fatal error:', err);
  process.exit(1);
});
