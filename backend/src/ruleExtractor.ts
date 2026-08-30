/**
 * ruleExtractor.ts
 *
 * Sends the runbook Markdown to IBM watsonx.ai and asks the model to extract
 * structured deployment rules from it.
 *
 * Architecture note
 * -----------------
 * This module is the ONLY place that talks to IBM AI.
 * Its sole job is interpretation: turn prose into structured Rule objects.
 * All deterministic monitoring and decision-making happens elsewhere in
 * TypeScript — not here.
 *
 * Required environment variables (see README or .env.example)
 * -----------------------------------------------------------
 *   WATSONX_API_KEY   — IBM Cloud IAM API key
 *   WATSONX_PROJECT_ID — watsonx.ai project ID
 *   WATSONX_URL        — (optional) regional endpoint, defaults to us-south
 *                        e.g. https://us-south.ml.cloud.ibm.com
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * A single deployment rule extracted by the AI from the runbook.
 */
export interface Rule {
  /** Unique rule identifier, e.g. "rule-1". */
  id: string;
  /** The metric being monitored, e.g. "error_rate". null for default/fallback rules. */
  metric: string | null;
  /** Human-readable condition description, e.g. "greater than 5%". */
  condition: string;
  /** Numeric threshold value, e.g. 5. null if no numeric threshold applies. */
  threshold: number | null;
  /** Unit of the threshold, e.g. "percent", "ms". null if not applicable. */
  thresholdUnit: string | null;
  /** Number of consecutive checks required before the rule fires. null if not applicable. */
  consecutiveChecks: number | null;
  /** The action to take when the rule fires. */
  action: 'PROCEED' | 'ESCALATE' | 'ROLLBACK';
  /** Severity label, e.g. "CRITICAL", "WARNING", "NORMAL". */
  severity: string;
  /** Plain-language reason for the action. */
  reason: string;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Reads a required environment variable.
 * Throws a descriptive error if the variable is missing, so the caller gets
 * a clear message instead of a silent undefined.
 */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing required environment variable: ${name}. ` +
      `Set it in your .env file or shell environment before starting the server.`
    );
  }
  return value;
}

/**
 * Exchanges an IBM Cloud IAM API key for a short-lived bearer token.
 * The token is valid for ~1 hour.
 *
 * IBM IAM token endpoint: https://iam.cloud.ibm.com/identity/token
 */
async function fetchIamToken(apiKey: string): Promise<string> {
  const response = await fetch('https://iam.cloud.ibm.com/identity/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Accept': 'application/json',
    },
    body: new URLSearchParams({
      grant_type: 'urn:ibm:params:oauth:grant-type:apikey',
      apikey: apiKey,
    }),
  });

  if (!response.ok) {
    // Do NOT include the API key in the error message
    throw new Error(
      `IBM IAM token request failed: ${response.status} ${response.statusText}`
    );
  }

  const data = await response.json() as { access_token: string };
  return data.access_token;
}

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------

/**
 * Builds the prompt that instructs watsonx.ai to extract rules from the runbook.
 * The instructions are explicit: return ONLY valid JSON, no prose, no markdown.
 */
function buildPrompt(runbookText: string): string {
  return `You are a deployment operations assistant.

Your task is to extract all deployment monitoring rules from the runbook below.

Instructions:
- Return ONLY a valid JSON array of rule objects.
- Do NOT include any explanation, markdown, or text outside the JSON array.
- Do NOT invent rules that are not present in the runbook.
- Preserve all thresholds, units, and consecutive-check requirements exactly as written.
- Each rule object must follow this exact structure:
  {
    "id": string,
    "metric": string | null,
    "condition": string,
    "threshold": number | null,
    "thresholdUnit": string | null,
    "consecutiveChecks": number | null,
    "action": "PROCEED" | "ESCALATE" | "ROLLBACK",
    "severity": string,
    "reason": string
  }

Runbook:
---
${runbookText}
---

JSON array:`;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Sends the runbook Markdown to IBM watsonx.ai and returns the structured
 * rules the model extracts from it.
 *
 * @param runbookText - The full Markdown text of deployment-runbook.md.
 * @returns An array of Rule objects parsed from the AI response.
 *
 * @throws If any required environment variable is missing.
 * @throws If the IBM IAM token request fails.
 * @throws If the watsonx.ai generation request fails.
 * @throws If the AI response cannot be parsed as a JSON array.
 */
export async function extractRulesFromRunbook(runbookText: string): Promise<Rule[]> {
  // --- 1. Read credentials from environment (never from code) ---
  const apiKey    = requireEnv('WATSONX_API_KEY');
  const projectId = requireEnv('WATSONX_PROJECT_ID');
  const baseUrl   = process.env['WATSONX_URL'] ?? 'https://us-south.ml.cloud.ibm.com';

  // --- 2. Obtain a short-lived IAM bearer token ---
  const iamToken = await fetchIamToken(apiKey);

  // --- 3. Build the generation request ---
  const endpoint = `${baseUrl}/ml/v1/text/generation?version=2023-05-29`;

  const requestBody = {
    model_id: 'ibm/granite-4-h-small',
    input: buildPrompt(runbookText),
    parameters: {
      decoding_method: 'greedy',
      max_new_tokens: 1500,
      stop_sequences: ['\n\n\n'],
    },
    project_id: projectId,
  };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Authorization': `Bearer ${iamToken}`,
    },
    body: JSON.stringify(requestBody),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `watsonx.ai generation request failed: ${response.status} ${response.statusText} — ${errorText}`
    );
  }

  // --- 4. Pull the generated text out of the response ---
  const result = await response.json() as {
    results: Array<{ generated_text: string }>;
  };

  const generatedText = result.results?.[0]?.generated_text ?? '';

  // --- 5. Parse the JSON array the model returned ---
  // The prompt instructs the model to return ONLY a JSON array, but we trim
  // defensively in case there is surrounding whitespace.
  const trimmed = generatedText.trim();

  let rules: Rule[];
  try {
    rules = JSON.parse(trimmed) as Rule[];
  } catch {
    throw new Error(
      `Failed to parse AI response as JSON.\n` +
      `Raw model output:\n${trimmed}`
    );
  }

  if (!Array.isArray(rules)) {
    throw new Error(
      `AI response was valid JSON but not an array.\n` +
      `Raw model output:\n${trimmed}`
    );
  }

  return rules;
}
