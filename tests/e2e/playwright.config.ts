import { defineConfig } from '@playwright/test';
import { desktopProjects } from '@shyden-labs/playwright-devices/desktop';
import { reports } from './reports.ts';

// The page is dated by the recorder, so the machine and the browser share one zone.
process.env['TZ'] = 'UTC';

/** The browsers built on Chromium, which share its permissions. */
const CHROMIUM = new Set(['chromium', 'chrome', 'msedge']);

/**
 * The browser checks (tests/e2e), run in CI on every pull request: every check in every desktop browser
 * (playwright-devices' shared setup), each in light and in dark (shyden-labs/hands-on#251; Google Chrome,
 * shyden-labs/hands-on#262).
 */
export default defineConfig({
  testDir: '.',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  // Playwright ends a hung run at 15 minutes, marks what was running as interrupted and still writes the reports;
  // the 17-minute Browser checks step limit killed the run before it wrote any (run 52216163379,
  // shyden-labs/hands-on#320). The longest of 20 green steps took 670 s.
  globalTimeout: 15 * 60 * 1000,
  // On CI each shard writes a blob report, and the merge job builds the JSON report and the assertion counts from every
  // shard (merge.config.ts; playwright.dev/docs/test-sharding). Off CI the run writes both itself (shyden-labs/hands-on#251).
  reporter: process.env['CI'] ? [['list'], ['blob']] : [['list'], ...reports],
  // A failed check keeps its trace (DOM, scroll and network at each step) in the uploaded results, so a failure seen only
  // in CI can be read without running it again (playwright.dev/docs/trace-viewer; no retries, so not on-first-retry).
  // The sign-in checks meet their Worker as a real server on this machine, whose certificate is made for the run
  // (tests/e2e/real-worker.ts).
  use: { timezoneId: 'UTC', trace: 'retain-on-failure', ignoreHTTPSErrors: true },
  projects: desktopProjects(['chromium', 'chrome', 'firefox', 'webkit', 'msedge']).flatMap(({ name, use }) => {
    if (name === undefined) throw new Error('playwright-devices gave a desktop browser with no name');
    return (['light', 'dark'] as const).map((colorScheme) => ({
      name: `${name}-${colorScheme}`,
      // A person's Chrome allows navigator.clipboard.writeText on a click, and asks before a page on the internet may call
      // this machine ("local network access"), where the sign-in checks run their Worker. Once a check grants one
      // permission, Playwright refuses every other, so both are named (shyden-labs/hands-on#251, shyden-labs/hands-on#227).
      use: { ...use, colorScheme, ...(CHROMIUM.has(name) ? { permissions: ['clipboard-write', 'local-network-access'] } : {}) },
    }));
  }),
});
