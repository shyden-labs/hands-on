// The unit run's RSA test keys, made once before any file runs and handed to tests by inject('testKeys')
// (vitest.dev/config/globalsetup; shyden-labs/hands-on#331).

declare module 'vitest' {
  export interface ProvidedContext {
    /** Two different 2048-bit RSA private keys, PKCS #8 PEM. */
    testKeys: readonly [string, string];
  }
}

export {};
