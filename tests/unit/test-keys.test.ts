import { createPrivateKey } from 'node:crypto';
import { describe, expect, inject, it } from 'vitest';

// Making an RSA key pair took 116 to 257 ms at load 34 and once ran a setup hook past its 1 s limit
// (shyden-labs/hands-on#331), so the unit run makes its test keys once, before any file runs, and hands them out
// (vitest.dev/config/globalsetup: provide and inject).
describe('the unit suite test keys', () => {
  it('are two different 2048-bit RSA private keys, made before any file runs', () => {
    const keys = inject('testKeys');
    expect(keys).toHaveLength(2);
    const [first, second] = keys.map((pem) => createPrivateKey(pem));
    expect(first?.asymmetricKeyType).toBe('rsa');
    expect(first?.asymmetricKeyDetails?.modulusLength).toBe(2048);
    expect(second?.asymmetricKeyDetails?.modulusLength).toBe(2048);
    expect(keys[0]).not.toBe(keys[1]);
  });
});
