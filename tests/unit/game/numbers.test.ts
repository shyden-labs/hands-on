import { describe, expect, it } from 'vitest';
import { count } from '../../../game/numbers.ts';

describe('a number on the page (shyden-labs/hands-on#331)', () => {
  it('is grouped in thousands with commas, as in British English', () => {
    expect(count(1234567)).toBe('1,234,567');
  });
  it('is written as it is below a thousand', () => {
    expect(count(0)).toBe('0');
    expect(count(999)).toBe('999');
  });
});
