import { join } from 'node:path';
import type { ReporterDescription } from '@playwright/test';

/**
 * The JSON report and each test's assertion count per browser, read by CI's one-suite check (shyden-labs/hands-on#251).
 * Both go in the repository's test-results/: Playwright puts a relative report path under the config's folder, while the
 * assertion counter writes from the working directory, so the report's path is given in full.
 */
export const reports: ReporterDescription[] = [
  ['json', { outputFile: join(import.meta.dirname, '..', '..', 'test-results', 'desktop-report.json') }],
  ['@shyden-labs/playwright-devices/assertion-counter', { outputFile: 'test-results/desktop-assertions.json', unnamedTarget: 'desktop' }],
];
