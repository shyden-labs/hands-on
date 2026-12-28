import { afterEach, describe, it, expect, vi } from 'vitest';
import { join } from 'node:path';

/**
 * Each CI shard writes only a blob report; the merge job turns every shard's blob into the JSON report and the assertion
 * counts the one-suite check reads, as Playwright's sharding guide does (playwright.dev/docs/test-sharding). Off CI the
 * checks still write both themselves (shyden-labs/hands-on#251). Loading a config is not a process or a connection.
 *
 * Playwright and the shared browser list stand in as mocks, as every unit test's dependencies do: loading the real
 * @playwright/test took 290-790 ms under load and alone pushed the first test past the 1 s limit
 * (shyden-labs/hands-on#277). The reporters checked here are this project's own, so the mocks change no assertion.
 */
vi.mock('@playwright/test', () => ({ defineConfig: <T>(config: T): T => config }));
vi.mock('@shyden-labs/playwright-devices/desktop', () => ({
  desktopProjects: (names: string[]) => names.map((name) => ({ name, use: {} })),
}));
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

  it('a run stops itself at 15 minutes, inside the 17-minute step limit, so a hang still writes its report', async () => {
    // The Browser checks step killed at its limit wrote no blob report (run 52216163379); Playwright's own limit ends
    // the run, marks what was running as interrupted and still writes every report
    // (playwright.dev/docs/api/class-testconfig#test-config-global-timeout; shyden-labs/hands-on#320).
    const { default: config } = await import('../e2e/playwright.config.ts');
    expect(config.globalTimeout).toBe(15 * 60 * 1000);
  });

  it('the merge writes the JSON report and the assertion counts from every shard', async () => {
    const { default: config } = await import('../e2e/merge.config.ts');
    expect(config.testDir).toBe('.');
    expect(config.reporter).toEqual([['json', { outputFile: REPORT }], COUNTS]);
  });
});
