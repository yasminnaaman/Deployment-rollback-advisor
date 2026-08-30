import * as fs from 'fs';
import * as path from 'path';

/**
 * Resolves the path to the runbook relative to this file's location.
 *
 * __dirname in the compiled output is  <project-root>/backend/dist/
 * __dirname at ts-node runtime is      <project-root>/backend/src/
 *
 * In both cases, going up two directories from __dirname reaches the
 * project root, where runbook/deployment-runbook.md lives.
 */
const RUNBOOK_PATH = path.resolve(__dirname, '..', '..', 'runbook', 'deployment-runbook.md');

/**
 * Reads and returns the full contents of deployment-runbook.md as a string.
 *
 * @throws {Error} if the file cannot be found or read.
 */
export function loadRunbook(): string {
  if (!fs.existsSync(RUNBOOK_PATH)) {
    throw new Error(`Runbook not found at expected path: ${RUNBOOK_PATH}`);
  }

  return fs.readFileSync(RUNBOOK_PATH, 'utf-8');
}
