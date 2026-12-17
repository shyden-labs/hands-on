import { join } from 'node:path';
import { defineConfig } from '@playwright/test';
import { desktopProjects } from '@shyden-labs/playwright-devices/desktop';

// The page is dated by the recorder, so the machine and the browser share one zone.
process.env['TZ'] = 'UTC';

/**
 * The browser checks (tests/e2e), run in CI on every pull request: every check in every desktop browser
 * (playwright-devices' shared setup), each in light and in dark (shyden-labs/hands-on#251).
 */
export default defineConfig({
  testDir: '.',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  // The JSON report and each test's assertion count per browser, read by CI's one-suite check (shyden-labs/hands-on#251).
  // Both go in the repository's test-results/: Playwright puts a relative report path under this config's folder, while
  // the assertion counter writes from the working directory, so the report's path is given in full.
  reporter: [
    ['list'],
    ['json', { outputFile: join(import.meta.dirname, '..', '..', 'test-results', 'desktop-report.json') }],
    ['@shyden-labs/playwright-devices/assertion-counter', { outputFile: 'test-results/desktop-assertions.json', unnamedTarget: 'desktop' }],
  ],
  // A failed check keeps its trace (DOM, scroll and network at each step) in the uploaded results, so a failure seen only
  // in CI can be read without running it again (playwright.dev/docs/trace-viewer; no retries, so not on-first-retry).
  use: { timezoneId: 'UTC', trace: 'retain-on-failure' },
  projects: desktopProjects(['chromium', 'firefox', 'webkit', 'msedge']).flatMap(({ name, use }) => {
    if (name === undefined) throw new Error('playwright-devices gave a desktop browser with no name');
    return (['light', 'dark'] as const).map((colorScheme) => ({
      name: `${name}-${colorScheme}`,
      // Headless Chromium refuses navigator.clipboard.writeText without clipboard-write, which a person's Chrome allows
      // on a click; of Playwright's engines (1.65) only Chromium knows that permission (shyden-labs/hands-on#251).
      use: { ...use, colorScheme, ...(name === 'chromium' ? { permissions: ['clipboard-write'] } : {}) },
    }));
  }),
});
