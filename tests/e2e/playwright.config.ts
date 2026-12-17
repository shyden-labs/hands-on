import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

// The page is dated by the recorder, so the machine and the browser share one zone.
process.env['TZ'] = 'UTC';

/** The browser checks (tests/e2e), run in CI on every pull request: every check in light and in dark. */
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
  use: { browserName: 'chromium', timezoneId: 'UTC' },
  projects: [
    { name: 'light', use: { colorScheme: 'light' } },
    { name: 'dark', use: { colorScheme: 'dark' } },
  ],
});
