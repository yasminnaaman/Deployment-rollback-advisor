/* ══════════════════════════════════════════════════════════════════════
   Deployment Health & Rollback Advisor — Frontend
   ──────────────────────────────────────────────────────────────────────
   Responsibilities:
     • Fetch data from the backend API (/api/status, /api/rules)
     • Fall back to SAMPLE_DATA when the backend is unreachable
     • Render all dashboard sections (status, metrics, reasoning,
       predictions, history, rules)
     • Handle "Trigger Degradation" and "Reset" button actions
     • Poll the backend every POLL_INTERVAL_MS milliseconds

   The frontend does NOT contain any decision logic.
   All decisions, severity levels, and predictions come from the backend.
══════════════════════════════════════════════════════════════════════ */

'use strict';

/* ──────────────────────────────────────────────
   CONFIG
────────────────────────────────────────────── */
const API_BASE          = '';          // Same-origin; adjust if backend runs elsewhere
const POLL_INTERVAL_MS  = 5000;        // Auto-refresh every 5 s when backend is live
const HISTORY_MAX_ROWS  = 10;          // Maximum rows shown in history table

/* ──────────────────────────────────────────────
   SAMPLE / FALLBACK DATA
   Used when the backend is unavailable.
   Replace with your own realistic values as needed.
────────────────────────────────────────────── */
const SAMPLE_DATA = {
  metrics: {
    errorRate:      2.4,
    p99Latency:     1450,
    cpuSaturation:  72
  },
  decision: {
    status:   'ESCALATE',
    severity: 'WARNING',
    reason:   'Error rate is above the warning threshold (2.0 %). Latency is elevated. Manual review recommended before proceeding.'
  },
  predictions: [
    'Error rate is increasing and is estimated to exceed the rollback threshold in approximately 2 checks.',
    'P99 Latency trend is upward — breaching the 2 000 ms critical threshold within the next 3 checks if unchanged.'
  ],
  history: [
    { metrics: { errorRate: 0.4, p99Latency:  340, cpuSaturation: 41 }, decision: { status: 'PROCEED'  } },
    { metrics: { errorRate: 0.7, p99Latency:  510, cpuSaturation: 45 }, decision: { status: 'PROCEED'  } },
    { metrics: { errorRate: 1.1, p99Latency:  780, cpuSaturation: 51 }, decision: { status: 'PROCEED'  } },
    { metrics: { errorRate: 1.6, p99Latency:  990, cpuSaturation: 58 }, decision: { status: 'ESCALATE' } },
    { metrics: { errorRate: 2.0, p99Latency: 1200, cpuSaturation: 65 }, decision: { status: 'ESCALATE' } },
    { metrics: { errorRate: 2.4, p99Latency: 1450, cpuSaturation: 72 }, decision: { status: 'ESCALATE' } }
  ],
  degradationActive: false,
  rules: [
    'ROLLBACK  if errorRate > 5.0 %',
    'ESCALATE  if errorRate > 2.0 %',
    'ROLLBACK  if p99Latency > 3 000 ms',
    'ESCALATE  if p99Latency > 1 000 ms',
    'ESCALATE  if cpuSaturation > 85 %'
  ]
};

/* ──────────────────────────────────────────────
   STATE
────────────────────────────────────────────── */
let backendAvailable  = false;
let pollTimer         = null;
let historyBuffer     = [];   // Accumulated history rows across polls

/* ──────────────────────────────────────────────
   DOM HELPERS
────────────────────────────────────────────── */
function el(id) { return document.getElementById(id); }

function setBanner(msg, type /* 'warn' | 'ok' | 'hidden' */) {
  const b = el('backend-banner');
  b.className = 'banner banner-' + type;
  b.textContent = msg;
}

function setLastUpdated(usingSample) {
  const now = new Date().toLocaleTimeString();
  el('last-updated').textContent = usingSample
    ? `Sample data  •  ${now}`
    : `Live  •  ${now}`;
}

/* ──────────────────────────────────────────────
   API LAYER
   All fetch calls live here. The rest of the
   app works with plain JS objects.
────────────────────────────────────────────── */
async function fetchStatus() {
  const res = await fetch(`${API_BASE}/api/status`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchRules() {
  const res = await fetch(`${API_BASE}/api/rules`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function postAction(endpoint) {
  const res = await fetch(`${API_BASE}${endpoint}`, { method: 'POST' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json().catch(() => ({}));
}

/* ──────────────────────────────────────────────
   METRIC LEVEL HELPERS
────────────────────────────────────────────── */
function errorRateLevel(v) {
  if (v >= 5.0) return 'level-crit';
  if (v >= 2.0) return 'level-warn';
  return 'level-ok';
}

function latencyLevel(v) {
  if (v >= 3000) return 'level-crit';
  if (v >= 1000) return 'level-warn';
  return 'level-ok';
}

function cpuLevel(v) {
  if (v >= 90) return 'level-crit';
  if (v >= 85) return 'level-warn';
  return 'level-ok';
}

/* Percentage of bar fill (capped at 100) */
function errorRatePct(v) { return Math.min((v / 10) * 100, 100); }
function latencyPct(v)   { return Math.min((v / 4000) * 100, 100); }
function cpuPct(v)       { return Math.min(v, 100); }

/* ──────────────────────────────────────────────
   RENDER — STATUS
────────────────────────────────────────────── */
function renderStatus(decision, degradationActive) {
  const badge    = el('status-badge');
  const severity = el('status-severity');

  const status = (decision.status || '—').toUpperCase();
  badge.textContent = status;
  badge.className   = 'status-badge ' + status;    // triggers CSS colour rules

  severity.textContent = decision.severity || '';

  // Degradation indicator
  const dot   = el('deg-dot');
  const label = el('deg-label');
  if (degradationActive) {
    dot.classList.add('active');
    label.textContent = 'ACTIVE';
    label.style.color = 'var(--red)';
  } else {
    dot.classList.remove('active');
    label.textContent = 'Inactive';
    label.style.color = '';
  }
}

/* ──────────────────────────────────────────────
   RENDER — METRICS
────────────────────────────────────────────── */
function renderMetric(cardId, valueId, barId, value, levelFn, pctFn) {
  const card  = el(cardId);
  const valueEl = el(valueId);
  const barEl   = el(barId);

  valueEl.textContent = value != null ? value : '—';
  barEl.style.width   = value != null ? pctFn(value) + '%' : '0%';

  // Remove all level classes then add the correct one
  card.classList.remove('level-ok', 'level-warn', 'level-crit');
  if (value != null) {
    card.classList.add(levelFn(value));
  }
}

function renderMetrics(metrics) {
  renderMetric('card-error-rate', 'metric-error-rate', 'bar-error-rate',
    metrics.errorRate,     errorRateLevel, errorRatePct);

  renderMetric('card-p99', 'metric-p99', 'bar-p99',
    metrics.p99Latency,    latencyLevel,   latencyPct);

  renderMetric('card-cpu', 'metric-cpu', 'bar-cpu',
    metrics.cpuSaturation, cpuLevel,       cpuPct);
}

/* ──────────────────────────────────────────────
   RENDER — REASONING
────────────────────────────────────────────── */
function renderReasoning(decision) {
  el('reasoning-decision').textContent = decision.status   || '—';
  el('reasoning-reason').textContent   = decision.reason   || 'No reason provided.';

  const sevEl = el('reasoning-severity');
  const sev   = (decision.severity || '').toUpperCase();
  sevEl.textContent = sev;
  sevEl.className   = 'reasoning-severity sev-' + sev;
}

/* ──────────────────────────────────────────────
   RENDER — PREDICTIONS
────────────────────────────────────────────── */
function renderPredictions(predictions) {
  const list = el('prediction-list');
  list.innerHTML = '';

  if (!predictions || predictions.length === 0) {
    list.innerHTML = '<li class="prediction-item prediction-placeholder">No predictions available — system is within normal parameters.</li>';
    return;
  }

  predictions.forEach(p => {
    const li = document.createElement('li');
    li.className   = 'prediction-item';
    li.textContent = typeof p === 'string' ? p : JSON.stringify(p);
    list.appendChild(li);
  });
}

/* ──────────────────────────────────────────────
   RENDER — HISTORY TABLE
────────────────────────────────────────────── */
function renderHistory(incoming) {
  // Merge new rows into buffer (avoid duplicates by simple append)
  if (Array.isArray(incoming) && incoming.length > 0) {
    historyBuffer = incoming.slice();          // Backend sends full history; use as-is
  }

  const tbody = el('history-body');
  tbody.innerHTML = '';

  if (historyBuffer.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="table-empty">No history data yet.</td></tr>';
    return;
  }

  // Show most-recent first, capped at HISTORY_MAX_ROWS
  const rows = historyBuffer.slice().reverse().slice(0, HISTORY_MAX_ROWS);

  rows.forEach((row, i) => {
    const m  = row.metrics  || {};
    const d  = row.decision || {};
    const st = (d.status || '—').toLowerCase();

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${historyBuffer.length - i}</td>
      <td>${m.errorRate     != null ? m.errorRate     : '—'}</td>
      <td>${m.p99Latency    != null ? m.p99Latency    : '—'}</td>
      <td>${m.cpuSaturation != null ? m.cpuSaturation : '—'}</td>
      <td><span class="badge-${st}">${(d.status || '—').toUpperCase()}</span></td>
    `;
    tbody.appendChild(tr);
  });
}

/* ──────────────────────────────────────────────
   RENDER — RULES
────────────────────────────────────────────── */
function renderRules(rules) {
  const list = el('rules-list');
  list.innerHTML = '';

  if (!rules || rules.length === 0) {
    list.innerHTML = '<li class="rule-item rule-placeholder">No active rules returned by the backend.</li>';
    return;
  }

  rules.forEach(rule => {
    const li = document.createElement('li');
    li.className   = 'rule-item';
    li.textContent = typeof rule === 'string' ? rule : (rule.description || JSON.stringify(rule));
    list.appendChild(li);
  });
}

/* ──────────────────────────────────────────────
   MASTER RENDER  — accepts a full API payload
────────────────────────────────────────────── */
function renderDashboard(data) {
  renderStatus(data.decision, data.degradationActive);
  renderMetrics(data.metrics);
  renderReasoning(data.decision);
  renderPredictions(data.predictions);
  renderHistory(data.history);
  renderRules(data.rules);
}

/* ──────────────────────────────────────────────
   DATA LOAD — tries backend, falls back to sample
────────────────────────────────────────────── */
async function loadData() {
  try {
    const data        = await fetchStatus();
    backendAvailable  = true;

    // Rules can optionally arrive in /api/status; if not, fetch separately
    if (!data.rules || data.rules.length === 0) {
      try {
        data.rules = await fetchRules();
      } catch (_) {
        // Rules endpoint not yet available — that's fine
      }
    }

    renderDashboard(data);
    setBanner('', 'hidden');
    setLastUpdated(false);

    // Start polling only once
    if (!pollTimer) {
      pollTimer = setInterval(loadData, POLL_INTERVAL_MS);
    }

  } catch (err) {
    backendAvailable = false;

    // Render sample data so the UI is never empty
    renderDashboard(SAMPLE_DATA);
    setBanner(
      '⚠  Backend unavailable — displaying sample data.  ' +
      'Start the backend server and the dashboard will connect automatically.',
      'warn'
    );
    setLastUpdated(true);

    // Retry in a few seconds even in fallback mode
    if (!pollTimer) {
      pollTimer = setInterval(loadData, POLL_INTERVAL_MS);
    }
  }
}

/* ──────────────────────────────────────────────
   BUTTON HANDLERS
────────────────────────────────────────────── */
async function triggerDegradation() {
  setControlFeedback('Sending degradation signal…', 'muted');
  disableControls(true);

  if (!backendAvailable) {
    // Demo mode: flip the sample flag locally
    SAMPLE_DATA.degradationActive = true;
    SAMPLE_DATA.decision.status   = 'ROLLBACK';
    SAMPLE_DATA.decision.severity = 'CRITICAL';
    SAMPLE_DATA.decision.reason   = '[Demo] Degradation triggered manually. Error rate spiked above rollback threshold.';
    SAMPLE_DATA.metrics.errorRate     = 6.8;
    SAMPLE_DATA.metrics.p99Latency    = 3500;
    SAMPLE_DATA.metrics.cpuSaturation = 94;
    renderDashboard(SAMPLE_DATA);
    setControlFeedback('Degradation triggered (demo mode — backend offline).', 'warn');
    disableControls(false);
    return;
  }

  try {
    await postAction('/api/degradation');
    setControlFeedback('Degradation triggered. Refreshing…', 'ok');
    await loadData();
  } catch (err) {
    setControlFeedback('Could not reach backend: ' + err.message, 'warn');
  } finally {
    disableControls(false);
  }
}

async function triggerReset() {
  setControlFeedback('Resetting…', 'muted');
  disableControls(true);

  if (!backendAvailable) {
    // Demo mode: restore sample defaults
    Object.assign(SAMPLE_DATA, {
      metrics:           { errorRate: 2.4, p99Latency: 1450, cpuSaturation: 72 },
      decision:          { status: 'ESCALATE', severity: 'WARNING', reason: 'Error rate is above the warning threshold (2.0 %). Latency is elevated. Manual review recommended before proceeding.' },
      predictions:       SAMPLE_DATA.predictions,
      degradationActive: false
    });
    renderDashboard(SAMPLE_DATA);
    setControlFeedback('Reset complete (demo mode — backend offline).', 'ok');
    disableControls(false);
    return;
  }

  try {
    await postAction('/api/reset');
    setControlFeedback('Reset complete. Refreshing…', 'ok');
    await loadData();
  } catch (err) {
    setControlFeedback('Could not reach backend: ' + err.message, 'warn');
  } finally {
    disableControls(false);
  }
}

function setControlFeedback(msg, type) {
  const fb = el('control-feedback');
  fb.textContent = msg;
  fb.style.color = type === 'warn' ? 'var(--orange)'
                 : type === 'ok'   ? 'var(--green)'
                 :                   'var(--muted)';
}

function disableControls(disabled) {
  el('btn-degrade').disabled = disabled;
  el('btn-reset').disabled   = disabled;
}

/* ──────────────────────────────────────────────
   BOOT
────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', loadData);
