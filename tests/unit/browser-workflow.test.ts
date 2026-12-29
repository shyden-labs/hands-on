import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

/**
 * When a browser check fails, CI keeps what Playwright saw (shyden-labs/hands-on#193): test-results/, with each failed
 * test's error-context.md, as Playwright's CI guide does (playwright.dev/docs/ci-intro). A passing
 * run uploads nothing. Reading a file is not a process or a connection, so this stays a
 * unit test.
 */
interface Step {
  name?: string;
  if?: string;
  uses?: string;
  run?: string;
  with?: Record<string, string | number>;
  'timeout-minutes'?: number;
}
interface Browser {
  permissions: Record<string, string>;
  jobs: { browser: { permissions: Record<string, string>; steps: Step[] } };
}

const browser = parse(readFileSync('.github/workflows/browser.yml', 'utf8')) as Browser;
const steps = browser.jobs.browser.steps;
const keep = steps.find((step) => step.name === 'What the failed checks saw');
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

  it('needs no new permission', () => {
    expect(browser.permissions).toEqual({});
    expect(browser.jobs.browser.permissions).toEqual({ contents: 'read' });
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
  needs?: string | string[];
  if?: string;
  permissions: Record<string, string>;
  'timeout-minutes'?: number;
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
    expect(named(shard, 'Browser checks')?.run).toBe(
      "npm run test:e2e -- --shard=${{ matrix.shardIndex }}/${{ matrix.shardTotal }} --project 'chromium-*' --project 'chrome-*' --project 'firefox-*' --project 'msedge-*'",
    );
  });

  // A hang ran into the job's 20-minute limit, which cancels the job and skips the report steps (run 52212622666,
  // shyden-labs/hands-on#320). Each Browser checks step now stops at 17 minutes, shyden-labs/repo-template#496's value
  // (the longest of 20 green steps took 670 s), and each job has 30, as the template's does, so the steps after it run.
  it('stops a hung Browser checks step at 17 minutes in either job, leaving the job time for its reports', () => {
    for (const job of [shard, jobs['webkit']]) {
      expect(job?.['timeout-minutes']).toBe(30);
      expect(named(job, 'Browser checks')?.['timeout-minutes']).toBe(17);
    }
  });

  // Linux WebKit keeps no cookie from another site, so sign-in cannot work there; macOS 26's does, as Safari does
  // (measured 2026-12-19, shyden-labs/hands-on#227; Playwright's docs: WebKit on macOS is the closest to Safari).
  // GitHub's arm64 Macs ran short in December 2026 and jobs got no runner, so it uses the free Intel pool, Shyden's
  // choice (shyden-labs/hands-on#330).
  // The Intel Macs ran each check 3 to 5 times slower than the arm ones, and their 4 cores gave Playwright 2 workers,
  // so 38 checks ran past 30 s (run 52593317637). WebKit runs one worker, as Playwright's CI guide recommends
  // (playwright.dev/docs/ci#workers), and four shards side by side so each fits its run limit (shyden-labs/hands-on#330).
  it('runs WebKit on macOS 26 (Intel) in four shards of one worker, with the same checks, report and traces as the others', () => {
    const webkit = jobs['webkit'] as (Job & { 'runs-on': string; 'timeout-minutes': number }) | undefined;
    expect(webkit?.['runs-on']).toBe('macos-26-intel');
    expect(webkit?.['timeout-minutes']).toBe(30);
    expect(webkit?.permissions).toEqual({ contents: 'read' });
    expect(webkit?.strategy).toEqual({ 'fail-fast': false, matrix: { shardIndex: [1, 2, 3, 4], shardTotal: [4] } });
    expect(named(webkit, 'Browser checks')?.run).toBe(
      "npm run test:e2e -- --shard=${{ matrix.shardIndex }}/${{ matrix.shardTotal }} --project 'webkit-*' --workers=1",
    );
    const blob = named(webkit, 'Keep the WebKit report');
    expect(blob?.if).toBe('${{ !cancelled() }}');
    expect(blob?.with).toEqual({ name: 'blob-report-webkit-${{ matrix.shardIndex }}', path: 'blob-report/', 'retention-days': 1 });
    const saw = named(webkit, 'What the failed checks saw');
    expect(saw?.if).toBe('${{ failure() || cancelled() }}');
    expect(saw?.with).toEqual({ ...keep?.with, name: 'browser-results-webkit-${{ matrix.shardIndex }}' });
  });

  it('keeps each shard blob report for a day, unless the run was cancelled, and each shard traces apart', () => {
    const blob = named(shard, 'Keep this shard report');
    expect(blob?.if).toBe('${{ !cancelled() }}');
    expect(blob?.uses).toBe(keep?.uses);
    expect(blob?.with).toEqual({ name: 'blob-report-${{ matrix.shardIndex }}', path: 'blob-report/', 'retention-days': 1 });
    expect(keep?.with?.['name']).toBe('browser-results-${{ matrix.shardIndex }}');
  });

  it('merges every shard report once all shards end, then lists the tests and runs the one-suite check on the merge', () => {
    expect(merge?.needs).toEqual(['browser', 'webkit']);
    expect(merge?.if).toBe('${{ !cancelled() }}');
    const order = [
      'Download the shard reports',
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

  // actions/download-artifact@v8.0.2, its newest release, prints Node's DEP0005 Buffer() warning (upstream
  // actions/download-artifact#484), and a warning is a build failure (shyden-labs/hands-on#258). The runner's GitHub CLI
  // downloads the reports instead; the Playwright container has no GitHub CLI and merging needs no browser, so the
  // job runs on the runner itself.
  it('downloads the shard reports with the GitHub CLI on the runner, not with actions/download-artifact', () => {
    expect(merge?.steps.some((step) => step.uses?.startsWith('actions/download-artifact@'))).toBe(false);
    expect((merge as Job & { container?: unknown }).container).toBeUndefined();
    expect(merge?.permissions).toEqual({ actions: 'read', contents: 'read' });
    const download = named(merge, 'Download the shard reports') as Step & { env?: Record<string, string> };
    expect(download.env).toEqual({ GH_TOKEN: '${{ github.token }}', GH_REPO: '${{ github.repository }}', RUN_ID: '${{ github.run_id }}' });
    expect(download.run).toContain('gh run download "$RUN_ID" --pattern \'blob-report-*\' --dir all-blob-reports');
    // gh puts each artifact in a folder of its own; merge-reports reads only the folder it is given.
    expect(download.run).toContain('mv all-blob-reports/blob-report-*/*.zip all-blob-reports/');
  });

  it('has every action it uses in the lockfile', () => {
    for (const job of [shard, merge])
      for (const step of job?.steps ?? [])
        // The lockfile names an action inside a repository by the repository and its ref (owner/repo@ref).
        if (step.uses)
          expect(lock.workflows['.github/workflows/browser.yml']).toContain(step.uses.replace(/^([^/]+\/[^/@]+)\/[^@]+@/, '$1@'));
  });
});
