import { readFileSync } from 'node:fs';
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
