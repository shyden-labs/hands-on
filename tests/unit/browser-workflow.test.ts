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
  run?: string;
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

/**
 * 384 checks on one runner's 2 workers do not fit the job's 20 minutes (run 50073606094 was cancelled at 278), so the
 * checks are split into shards that run side by side and their blob reports merged into one report, as Playwright's
 * sharding guide does (playwright.dev/docs/test-sharding). The one-suite check then reads the merged report.
 */
interface Job {
  needs?: string;
  if?: string;
  permissions: Record<string, string>;
  strategy?: { 'fail-fast': boolean; matrix: Record<string, number[]> };
  steps: Step[];
}
const jobs = (browser as unknown as { jobs: Record<string, Job> }).jobs;
const shard = jobs['browser'];
const merge = jobs['merge'];
const named = (job: Job | undefined, name: string) => job?.steps.find((step) => step.name === name);

describe('browser.yml splits the checks into shards and merges their reports', () => {
  it('runs four shards side by side, none stopping the others', () => {
    expect(shard?.strategy).toEqual({ 'fail-fast': false, matrix: { shardIndex: [1, 2, 3, 4], shardTotal: [4] } });
    expect(named(shard, 'Browser checks')?.run).toBe('npm run test:e2e -- --shard=${{ matrix.shardIndex }}/${{ matrix.shardTotal }}');
  });

  it('keeps each shard blob report for a day, unless the run was cancelled, and each shard traces apart', () => {
    const blob = named(shard, 'Keep this shard report');
    expect(blob?.if).toBe('${{ !cancelled() }}');
    expect(blob?.uses).toBe(keep?.uses);
    expect(blob?.with).toEqual({ name: 'blob-report-${{ matrix.shardIndex }}', path: 'blob-report/', 'retention-days': 1 });
    expect(keep?.with?.['name']).toBe('browser-results-${{ matrix.shardIndex }}');
  });

  it('merges every shard report once all shards end, then lists the tests and runs the one-suite check on the merge', () => {
    expect(merge?.needs).toBe('browser');
    expect(merge?.if).toBe('${{ !cancelled() }}');
    expect(merge?.permissions).toEqual({ contents: 'read' });
    const download = merge?.steps.find((step) => step.uses?.startsWith('actions/download-artifact@'));
    expect(download?.with).toEqual({ pattern: 'blob-report-*', path: 'all-blob-reports', 'merge-multiple': true });
    const order = [
      'Merge the shard reports',
      'List the tests each desktop browser should run',
      'One-suite checks over the desktop browsers',
    ];
    const at = order.map((name) => merge?.steps.findIndex((step) => step.name === name) ?? -1);
    expect(at.every((index) => index >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(named(merge, 'Merge the shard reports')?.run).toBe(
      'node_modules/.bin/playwright merge-reports --config tests/e2e/merge.config.ts all-blob-reports',
    );
    expect(named(shard, 'One-suite checks over the desktop browsers')).toBeUndefined();
  });

  it('has every action it uses in the lockfile', () => {
    for (const job of [shard, merge])
      for (const step of job?.steps ?? []) if (step.uses) expect(lock.workflows['.github/workflows/browser.yml']).toContain(step.uses);
  });
});
