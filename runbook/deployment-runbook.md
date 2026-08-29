# Deployment Health & Rollback Runbook

## Purpose

This runbook defines the rules used to determine whether a simulated deployment
should proceed, be escalated, or be rolled back.

The deployment health advisor monitors error rate, P99 latency, and CPU saturation.

## Monitoring Rules

### Rule 1 — Error Rate Critical

IF error rate is greater than 5% for 3 consecutive checks:

ACTION: ROLLBACK

SEVERITY: CRITICAL

REASON:
The error rate has exceeded the critical threshold for three consecutive checks.
The deployment should be rolled back to protect system reliability.

---

### Rule 2 — Error Rate Warning

IF error rate is greater than 2% for 2 consecutive checks:

ACTION: ESCALATE

SEVERITY: WARNING

REASON:
The error rate is above the warning threshold and has remained elevated
for two consecutive checks. Further investigation is required.

---

### Rule 3 — P99 Latency

IF P99 latency is greater than 2000ms for 2 consecutive checks:

ACTION: ESCALATE

SEVERITY: WARNING

REASON:
P99 latency has exceeded the acceptable threshold for two consecutive checks.
The deployment requires investigation.

---

### Rule 4 — CPU Saturation

IF CPU saturation is greater than 90%:

ACTION: ESCALATE

SEVERITY: WARNING

REASON:
CPU saturation is above the acceptable operating level and may indicate
resource pressure.

---

## Default Decision

IF no rollback or escalation rule is triggered:

ACTION: PROCEED

SEVERITY: NORMAL

REASON:
All monitored deployment health metrics are within the defined acceptable
limits.

## Consecutive Check Policy

Rules that specify consecutive checks must only trigger when the condition
remains true for the required number of consecutive monitoring checks.

A single abnormal reading should not automatically trigger a rollback unless
the rule explicitly states otherwise.

## Decision Priority

If multiple rules are triggered at the same time, the highest-severity action
takes priority.

Priority order:

1. ROLLBACK
2. ESCALATE
3. PROCEED