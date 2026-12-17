import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

/**
 * When a browser check fails, CI keeps what Playwright saw (shyden-labs/hands-on#193): test-results/, with each failed
 * test's error-context.md, as Playwright's CI guide does (playwright.dev/docs/ci-intro), and as visual.yml already does
 * for its comparisons. A passing run uploads nothing. Reading a file is not a process or a connection, so this stays a
 * unit test.
 */
interface Step {
  name?: string;
  if?: string;
  uses?: string;
  with?: Record<string, string | number>;
}
interface Browser {
  permissions: Record<string, string>;
  jobs: { browser: { permissions: Record<string, string>; steps: Step[] } };
}

const browser = parse(readFileSync('.github/workflows/browser.yml', 'utf8')) as Browser;
const steps = browser.jobs.browser.steps;
const keep = steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'));
const lock = parse(readFileSync('.github/workflows/actions.lock', 'utf8')) as { workflows: Record<string, string[]> };

describe('browser.yml keeps what Playwright saw', () => {
  it('uploads test-results/ (where Playwright wrote it on CI, measured on PR 239) when a check failed or the run was stopped at its time limit, kept 7 days, after the checks ran', () => {
    // A run cancelled at its 20-minute limit kept no traces (run 50073606094), so a cancel uploads too (shyden-labs/hands-on#251).
    expect(keep?.if).toBe('${{ failure() || cancelled() }}');
    expect(keep?.with?.['path']).toBe('test-results/');
    expect(keep?.with?.['retention-days']).toBe(7);
    expect(keep?.with?.['if-no-files-found']).toBe('ignore');
    expect(steps.indexOf(keep as Step)).toBeGreaterThan(steps.findIndex((step) => step.name === 'Browser checks'));
  });

  it('needs no new permission and restores no cache', () => {
    expect(browser.permissions).toEqual({});
    expect(browser.jobs.browser.permissions).toEqual({ contents: 'read' });
    expect(steps.some((step) => step.uses?.startsWith('actions/cache'))).toBe(false);
  });

  it('is in the lockfile at the version the workflow names', () => {
    expect(lock.workflows['.github/workflows/browser.yml']).toContain(keep?.uses);
  });
});
