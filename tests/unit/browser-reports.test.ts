import { afterEach, describe, it, expect, vi } from 'vitest';
import { join } from 'node:path';
import type { PlaywrightTestConfig } from '@playwright/test';

/**
 * Each CI shard writes only a blob report; the merge job turns every shard's blob into the JSON report and the assertion
 * counts the one-suite check reads, as Playwright's sharding guide does (playwright.dev/docs/test-sharding). Off CI the
 * checks still write both themselves (shyden-labs/hands-on#251). Loading a config is not a process or a connection.
 */
const REPORT = join(import.meta.dirname, '..', '..', 'test-results', 'desktop-report.json');
const COUNTS = [
  '@shyden-labs/playwright-devices/assertion-counter',
  { outputFile: 'test-results/desktop-assertions.json', unnamedTarget: 'desktop' },
];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('the browser checks report', () => {
  it('on CI, each shard writes its blob report and its progress, nothing else', async () => {
    vi.stubEnv('CI', 'true');
    const { default: config } = await import('../e2e/playwright.config.ts');
    expect(config.reporter).toEqual([['list'], ['blob']]);
  });

  it('off CI, the run writes the JSON report and the assertion counts itself', async () => {
    vi.stubEnv('CI', '');
    const { default: config } = await import('../e2e/playwright.config.ts');
    expect(config.reporter).toEqual([['list'], ['json', { outputFile: REPORT }], COUNTS]);
  });

  it('the merge writes the JSON report and the assertion counts from every shard', async () => {
    const { default: config } = (await import('../e2e/merge.config.ts')) as { default: PlaywrightTestConfig };
    expect(config.testDir).toBe('.');
    expect(config.reporter).toEqual([['json', { outputFile: REPORT }], COUNTS]);
  });
});
