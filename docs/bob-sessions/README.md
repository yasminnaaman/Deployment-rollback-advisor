# IBM Bob Task Session Summaries

This folder contains screenshots of IBM Bob task session summaries captured by each team member during the development of the **Deployment Rollback Advisor**.

These screenshots are a required hackathon deliverable demonstrating how and where IBM Bob was used throughout the project build.

---

## How to capture a Bob session summary

1. Complete a work session with IBM Bob in your project workspace.
2. At the end of the session, locate the **Task Session Summary** option in the Bob interface.
3. Bob will generate a summary card showing the tasks completed, files changed, and decisions made during the session.
4. Take a screenshot of that summary panel.
5. Save the screenshot to this folder using the naming convention below and add a row to the table.

---

## Naming convention

```
session-[team-member-name]-[feature-or-date].png
```

Examples:
- `session-alice-backend-architecture.png`
- `session-bob-frontend-dashboard.png`
- `session-carlos-watsonx-integration.png`

---

## Session log

Add a row for each screenshot placed in this folder.

| Screenshot | Team Member | Session Focus | Key Files Touched |
|---|---|---|---|
| _(add your screenshot file here)_ | _(name)_ | _(what was built)_ | _(e.g. ruleExtractor.ts, app.js)_ |
| IBM Bob report (see docs/) | Full team | Architecture, backend, frontend, debugging, docs | All 9 `backend/src/*.ts`, `frontend/app.js`, `README.md`, `runbook/deployment-runbook.md` |

---

## What judges should look for

Each screenshot demonstrates a specific phase of the build where Bob was used as a collaborative coding partner:

| Phase | What Bob contributed |
|---|---|
| Architecture design | Clean AI/logic boundary, module structure, `ruleExtractor.ts` isolation |
| Backend development | All 9 TypeScript source files across `backend/src/` |
| Prompt engineering | Structured prompt for IBM watsonx.ai Granite model |
| Frontend development | `app.js`, `index.html`, `style.css` — full live dashboard |
| Debugging | Metric name normalisation, consecutive-check counter edge cases |
| Documentation | README, API reference, runbook structure |

For full details on how Bob was used, see the [Bob & watsonx.ai usage statement](../bob-watsonx-statement.txt) in the project root.
