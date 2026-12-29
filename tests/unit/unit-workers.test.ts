import { describe, expect, it } from 'vitest';
import unit from '../../vitest.unit.config.ts';

/**
 * The unit suite shares the laptop with other projects' builds (shyden-labs/hands-on#331). With vitest's default of one
 * worker per CPU but one, tests of 58-88 ms alone took 1-2 s at load 23-35 and broke the 1 s limit; with two workers the
 * slowest took 439 ms. Jest's CLI docs advise --maxWorkers=50% where resources are limited.
 */
describe('the unit suite', () => {
  it('runs on at most half the CPUs, so a busy laptop keeps each test inside its limit', () => {
    expect(unit.test.maxWorkers).toBe('50%');
  });
  it('keeps its 1 s limit for every test', () => {
    expect(unit.test.testTimeout).toBe(1_000);
  });
});
