import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';

/**
 * actions/download-artifact@v8.0.2, its newest release, prints Node's DEP0005 Buffer() warning in every job that uses
 * it (measured in run 50139634555's `browser / merge` and `sonarcloud / sonarcloud`; upstream
 * actions/download-artifact#484), and a warning is a build failure (shyden-labs/hands-on#258). The runner's GitHub CLI
 * (`gh run download`) downloads artifacts instead. Reading a file is not a process or a connection, so this stays a
 * unit test.
 */
const WORKFLOWS = '.github/workflows';
const files = readdirSync(WORKFLOWS).filter((f) => /\.ya?ml$/.test(f));

describe('no workflow downloads artifacts with actions/download-artifact', () => {
  it.each(files)('%s does not use it', (file) => {
    expect(readFileSync(`${WORKFLOWS}/${file}`, 'utf8')).not.toMatch(/^\s*-?\s*uses:\s*actions\/download-artifact@/m);
  });
});

/**
 * A called workflow's job gets no more than its caller's job allows, so the callers of browser.yml and sonarcloud.yml
 * grant `actions: read` for the GitHub CLI to read the run's artifacts.
 */
describe('the callers let the GitHub CLI read the run artifacts', () => {
  const caller = parse(readFileSync(`${WORKFLOWS}/pull-request.yml`, 'utf8')) as {
    jobs: Record<string, { uses?: string; permissions?: Record<string, string> }>;
  };
  it.each(['browser.yml', 'sonarcloud.yml'])('the job calling %s grants actions: read', (called) => {
    // Hands-On's own browser.yml is called in place; sonarcloud.yml from repo-template, at its release (shyden-labs/hands-on#256).
    const job = Object.values(caller.jobs).find((j) => j.uses?.split('@')[0]?.endsWith(`/.github/workflows/${called}`));
    expect(job?.permissions?.['actions']).toBe('read');
  });
});
