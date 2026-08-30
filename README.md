# Deployment Rollback Advisor

A backend service that monitors simulated deployment health metrics and advises whether to **proceed**, **escalate**, or **rollback** a deployment — based on rules extracted from a plain-English runbook via IBM watsonx.ai.

---

## How it works

1. **Runbook** (`runbook/deployment-runbook.md`) defines the monitoring thresholds in plain English.
2. At startup, the runbook is sent to **IBM watsonx.ai** (Granite 13B) which extracts structured rules from it.
3. A **monitoring loop** runs every 5 seconds, generating simulated metrics and evaluating them against those rules.
4. A **REST API** exposes the live status, decision, trend predictions, and simulation controls.

---

## Prerequisites

- Node.js ≥ 20
- An IBM Cloud account with a watsonx.ai project

---

## Setup

### 1. Install dependencies

```bash
cd backend
npm install
```

### 2. Configure credentials

```bash
cp backend/.env.example backend/.env
```

Edit `backend/.env` and fill in your values:

```env
WATSONX_API_KEY=your-ibm-cloud-api-key
WATSONX_PROJECT_ID=your-watsonx-project-id
# WATSONX_URL=https://us-south.ml.cloud.ibm.com   # optional, defaults to us-south
```

### 3. Build and run

```bash
cd backend
npm run dev      # compile TypeScript then start the server
```

The server listens on **http://localhost:3000** by default.

> **No credentials?** The server still starts and serves the simulation; decisions will report _"No rules loaded"_ until credentials are provided and `POST /api/reload-runbook` is called.

---

## npm scripts

| Script | What it does |
|---|---|
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run dev` | Build then start the server |
| `npm run start` | Start the pre-built server from `dist/` |
| `npm run watch` | Start the server and restart on every file change in `dist/` (use alongside `tsc --watch` in a second terminal) |

---

## API Reference

### `GET /`
Health check. Returns server status and loaded rule count.

### `GET /api/status`
Full status snapshot: current metrics, decision, triggered rules, trend predictions, and metric history.

### `GET /api/rules`
Returns the currently loaded structured rules extracted by IBM watsonx.ai.

### `POST /api/degradation`
Triggers progressive metric degradation. Each monitoring tick worsens error rate, latency, and CPU until rollback thresholds are crossed.

### `POST /api/reset`
Resets all simulated metrics to healthy baseline and clears consecutive-check counters.

### `POST /api/reload-runbook`
Re-reads the runbook file and re-runs IBM watsonx.ai rule extraction. Useful after updating credentials or the runbook.

---

## IBM Bob session summaries

IBM Bob was used as a collaborative coding partner throughout the entire build of this project — architecture design, backend development, prompt engineering, frontend, debugging, and documentation.

Task session summary screenshots for each team member are located in [`docs/bob-sessions/`](docs/bob-sessions/).

| Phase | What Bob contributed |
|---|---|
| Architecture | Clean AI/logic separation, `ruleExtractor.ts` isolation pattern |
| Backend | All 9 TypeScript source files in `backend/src/` |
| Prompt engineering | Structured JSON-only prompt for IBM watsonx.ai Granite |
| Frontend | Full live dashboard — `app.js`, `index.html`, `style.css` |
| Debugging | Metric name normalisation, consecutive-check counter edge cases |
| Documentation | README, API reference, runbook structure |

---

## Project structure

```
.
├── docs/
│   └── bob-sessions/              # IBM Bob task session summary screenshots
├── runbook/
│   └── deployment-runbook.md      # Plain-English monitoring rules
└── backend/
    ├── src/
    │   ├── index.ts               # Entry point, monitoring loop, Express setup
    │   ├── api.ts                 # All route handlers
    │   ├── metrics.ts             # Simulated metrics engine
    │   ├── degradation.ts         # Deterministic degradation controller
    │   ├── decisionEngine.ts      # Rule evaluator (no hardcoded thresholds)
    │   ├── trendAnalysis.ts       # Linear regression trend predictions
    │   ├── ruleExtractor.ts       # IBM watsonx.ai integration
    │   ├── ruleStore.ts           # In-memory rule store
    │   └── runbookLoader.ts       # Reads runbook from disk
    ├── .env.example               # Credential template
    ├── package.json
    └── tsconfig.json
```
