// Language cards come from the player's scanned languages (ruled 2026-12-12 on shyden-labs/hands-on#40, slice 3).
import { describe, expect, it } from 'vitest';
import { progress } from '../../../game/engine.ts';
import { ACHIEVEMENTS, medalsFor } from '../../../game/list.ts';
import { ART, artOf } from '../../../game/medals.ts';
import { code } from './answers.ts';

const cards = (langs: string[]) => new Set(medalsFor(langs).map((a) => a.card));
const platinum = (langs: string[]) => medalsFor(langs).find((a) => a.grade === 'platinum');

describe('language cards follow the scanned languages', () => {
  it('has a card for each scanned language, one outside the 16 included, and none for the others', () => {
    const c = cards(['TypeScript', 'C']);
    expect(c.has('lang-TypeScript')).toBe(true);
    expect(c.has('lang-C')).toBe(true);
    expect(c.has('lang-Ruby')).toBe(false);
  });

  it('keeps the medal ids of the 16, so medals already won stay won', () => {
    const ids = medalsFor(['Ruby']).map((a) => a.id);
    expect(ids).toContain('lang-Ruby-1');
    expect(ids).toContain('lang-Ruby-500');
  });

  it('with no scan, keeps the 16 cards as today', () => {
    expect(new Set(ACHIEVEMENTS.filter((a) => a.card.startsWith('lang-')).map((a) => a.card)).size).toBe(16);
  });
});

describe('Platinum leaves the per-language cards out', () => {
  it('needs the same number of medals whatever languages were scanned', () => {
    expect(platinum(['C'])?.goal).toBe(platinum(['TypeScript', 'Ruby', 'Zig'])?.goal);
  });

  it('counts the fixed medals won, and none won on a language card', () => {
    const p = progress([code({ language: 'C' })], {}, ['C']);
    const won = p.achievements.filter((a) => a.on);
    expect(won.some((a) => a.addOn)).toBe(true);
    expect(p.achievements.find((a) => a.grade === 'platinum')?.have).toBe(won.filter((a) => !a.addOn).length);
  });

  it('counts no per-language medal', () => {
    const fixed = medalsFor([]).filter((a) => a.grade !== 'platinum');
    expect(fixed.some((a) => a.card.startsWith('lang-'))).toBe(false);
    expect(platinum([])?.goal).toBe(fixed.length);
  });
});

describe('a scanned language outside the 16 is played', () => {
  it('wins its first medal on its first right answer', () => {
    const p = progress([code({ language: 'C' })], {}, ['C']);
    const won = p.achievements.find((a) => a.id === 'lang-C-1');
    expect(won).toBeDefined();
    expect(won?.on).not.toBe('');
  });
});

describe('icons', () => {
  it('gives a language outside the 16 the one generic code picture', () => {
    expect(artOf('lang-C-1').key).toBe('lang-code');
    expect(artOf('lang-Zig-25').key).toBe('lang-code');
    expect(ART['lang-code']).toBeDefined();
  });

  it('keeps the 16 on their own pictures', () => {
    expect(artOf('lang-Ruby-1').key).toBe('lang-Ruby');
  });
});
