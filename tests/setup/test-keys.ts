// The unit run's RSA test keys, made once before any file runs and handed to tests by inject('testKeys')
// (vitest.dev/config/globalsetup). Making a pair took 116 to 257 ms at load 34 and once ran a setup hook past its 1 s
// limit (shyden-labs/hands-on#331).
import { generateKeyPairSync } from 'node:crypto';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Two different 2048-bit RSA private keys, PKCS8 PEM. */
    testKeys: readonly [string, string];
  }
}

function rsaKey(): string {
  return generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
}

export default function setup(project: TestProject): void {
  project.provide('testKeys', [rsaKey(), rsaKey()]);
}
