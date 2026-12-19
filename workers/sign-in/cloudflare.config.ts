import { bindings, defineConfig, exports } from 'cf/config';

// The sign-in Worker's settings for cf, Cloudflare's CLI (shyden-labs/hands-on#185, shyden-labs/hands-on#240; docs/sign-in-app.md), written
// by `cf migrate` from the Wrangler config it replaced. Each mode is chosen with `cf deploy --mode <mode>`. Each environment has its own
// Cloudflare account and its own GitHub App, so DEV can never reach PROD. The app's client secret and private key, and
// the key that seals the owner's cookie, are secrets, never written here.

export default defineConfig((ctx) => {
  switch (ctx.mode) {
    // DEV: the "Shyden Labs Non-Prod" account, the "Shyden Labs Hands-On (dev)" app and dev-PAGES, the KV namespace
    // every instance shares (shyden-labs/hands-on#230), at its workers.dev address.
    case 'dev': {
      return {
        accountId: 'ed8dcf3e1ce9159757f7492bc2d4930d',
        worker: {
          name: 'hands-on-sign-in-dev',
          compatibilityDate: '2026-12-01',
          entrypoint: 'sign-in.ts',
          workersDev: true,
          previewUrls: false,
          env: {
            CLIENT_ID: bindings.text('Iv23liPiMF5Xwn2YEkfk'),
            APP_ID: bindings.text('6202930'),
            PAGES: bindings.kv({
              id: '7c2e0604e02f4dc9ba1dee64a2014343',
            }),
            // Renews each key once and keeps the answer 30 seconds (shyden-labs/hands-on#283).
            RENEWALS: bindings.durableObject({ worker: 'hands-on-sign-in-dev', exportName: 'Renewal' }),
          },
          exports: { Renewal: exports.durableObject({ storage: 'sqlite' }) },
        },
      };
    }
    default: {
      return {
        worker: {
          name: 'hands-on-sign-in',
          compatibilityDate: '2026-12-01',
          entrypoint: 'sign-in.ts',
        },
      };
    }
  }
});
