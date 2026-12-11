import { defineConfig } from '@playwright/test';

// The page is dated by the recorder, so the machine and the browser share one zone.
process.env['TZ'] = 'UTC';

/** The browser checks (tests/e2e), run in CI on every pull request: every check in light and in dark. */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: 'list',
  use: { browserName: 'chromium', timezoneId: 'UTC' },
  projects: [
    { name: 'light', use: { colorScheme: 'light' } },
    { name: 'dark', use: { colorScheme: 'dark' } },
  ],
});
