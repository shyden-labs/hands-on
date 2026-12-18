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
      // Headless Chromium refuses navigator.clipboard.writeText without clipboard-write, which a person's Chrome allows
      // on a click; of Playwright's engines (1.65) only Chromium knows that permission (shyden-labs/hands-on#251).
      // Chrome, Edge and Chromium ask before a page on the internet may call this machine, where the sign-in checks run
      // their Worker (Chrome's "local network access"; shyden-labs/hands-on#227). Nobody's page calls their own machine.
      use: {
        ...use,
        colorScheme,
        ...(CHROMIUM.has(name) ? { permissions: [...(name === 'chromium' ? ['clipboard-write'] : []), 'local-network-access'] } : {}),
      },
    }));
  }),
});
