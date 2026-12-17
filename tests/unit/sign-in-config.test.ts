import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * The sign-in Worker's Wrangler settings (shyden-labs/hands-on#185): DEV runs in the non-prod Cloudflare account with
 * the DEV GitHub App, so it can never reach PROD's app or account. Only whole-line comments are used in the file.
 */
interface Settings {
  name: string;
  main: string;
  account_id?: string;
  vars?: Record<string, string>;
  env: Record<
    string,
    {
      account_id: string;
      workers_dev: boolean;
      preview_urls: boolean;
      vars: Record<string, string>;
      kv_namespaces: { binding: string; id: string }[];
    }
  >;
}
const settings = JSON.parse(
  readFileSync('workers/sign-in/wrangler.jsonc', 'utf8')
    .split('\n')
    .filter((line) => !line.trim().startsWith('//'))
    .join('\n')
    // JSONC allows a comma before a closing bracket; JSON does not.
    .replaceAll(/,(\s*[}\]])/g, '$1'),
) as Settings;

/** The Cloudflare account "Shyden Labs Non-Prod" (wrangler whoami, 2026-12-14). */
const NON_PROD = 'ed8dcf3e1ce9159757f7492bc2d4930d';

describe('the sign-in Worker', () => {
  it('runs the sign-in code, with no account or app chosen outside an environment', () => {
    expect(settings.name).toBe('hands-on-sign-in');
    expect(settings.main).toBe('sign-in.ts');
    expect(settings.account_id).toBeUndefined();
    expect(settings.vars).toBeUndefined();
  });

  it('on DEV, uses the non-prod account and the DEV GitHub App, at its workers.dev address only', () => {
    expect(settings.env['dev']).toEqual({
      account_id: NON_PROD,
      workers_dev: true,
      preview_urls: false,
      vars: { CLIENT_ID: 'Iv23liPiMF5Xwn2YEkfk', APP_ID: '6202930' },
      // The page-address store every instance shares, "dev-PAGES" on the non-prod account (shyden-labs/hands-on#230).
      kv_namespaces: [{ binding: 'PAGES', id: '7c2e0604e02f4dc9ba1dee64a2014343' }],
    });
  });

  it('never keeps a secret in its settings', () => {
    expect(JSON.stringify(settings)).not.toMatch(/CLIENT_SECRET|APP_KEY|PRIVATE KEY/);
  });
});

/**
 * The same settings for `cf`, Cloudflare's CLI, which reads only cloudflare.config.ts (shyden-labs/hands-on#240;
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
        },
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
