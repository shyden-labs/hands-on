import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** The Cloudflare account "Shyden Labs Non-Prod" (measured 2026-12-14). */
const NON_PROD = 'ed8dcf3e1ce9159757f7492bc2d4930d';

/**
 * The sign-in Worker's settings for `cf`, Cloudflare's CLI, which reads only cloudflare.config.ts (shyden-labs/hands-on#240;
 * developers.cloudflare.com/cf/wrangler/migrate/): each Wrangler environment is a mode, chosen with `cf deploy --mode`.
 */
describe('the sign-in Worker for cf', async () => {
  // A path TypeScript does not follow: the config is checked against the Workers runtime types by workers/sign-in's
  // own tsconfig, which Node's types here would clash with.
  const path = '../../workers/sign-in/cloudflare.config.ts';
  const { default: config } = (await import(/* @vite-ignore */ path)) as {
    default: (ctx: { mode: string }) => { accountId?: string; worker: Record<string, unknown> };
  };

  it('with no mode, is the sign-in code with no account or app chosen', () => {
    expect(config({ mode: 'production' })).toEqual({
      worker: { name: 'hands-on-sign-in', compatibilityDate: '2026-12-01', entrypoint: 'sign-in.ts' },
    });
  });

  it('in dev mode, uses the non-prod account, the DEV GitHub App and dev-PAGES, at its workers.dev address only', () => {
    expect(config({ mode: 'dev' })).toEqual({
      accountId: NON_PROD,
      worker: {
        name: 'hands-on-sign-in-dev',
        compatibilityDate: '2026-12-01',
        entrypoint: 'sign-in.ts',
        workersDev: true,
        previewUrls: false,
        env: {
          CLIENT_ID: { type: 'text', value: 'Iv23liPiMF5Xwn2YEkfk' },
          APP_ID: { type: 'text', value: '6202930' },
          PAGES: { type: 'kv', id: '7c2e0604e02f4dc9ba1dee64a2014343' },
          RENEWALS: { type: 'durable-object', worker: 'hands-on-sign-in-dev', exportName: 'Renewal' },
        },
        exports: { Renewal: { type: 'durable-object', storage: 'sqlite' } },
      },
    });
  });

  // Once cf deployed DEV (version 2b952182, 2026-12-17), the Wrangler config went: never back to Wrangler (Shyden).
  it('keeps no Wrangler config beside it', () => {
    for (const name of ['wrangler.jsonc', 'wrangler.json', 'wrangler.toml']) expect(existsSync(`workers/sign-in/${name}`)).toBe(false);
  });

  it('never keeps a secret in its settings', () => {
    expect(readFileSync('workers/sign-in/cloudflare.config.ts', 'utf8')).not.toMatch(/CLIENT_SECRET|APP_KEY|COOKIE_KEY|PRIVATE KEY/);
  });
});
