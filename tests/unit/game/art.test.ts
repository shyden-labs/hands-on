import { describe, expect, it } from 'vitest';
import { holds } from '../../../game/hidden.ts';
import { ACHIEVEMENTS } from '../../../game/list.ts';
import { ART, artOf } from '../../../game/medals.ts';

describe('medal pictures', () => {
  it('are drawn for every medal, with nothing missing', () => {
    expect(ACHIEVEMENTS.filter((a) => !(artOf(a.id).key in ART)).map((a) => a.id)).toEqual([]);
    for (const [key, [light, dark, picture]] of Object.entries(ART)) {
      expect(`${light}${dark}`, key).toMatch(/^#[0-9a-f]{6}#[0-9a-f]{6}$/);
      expect(picture, key).not.toMatch(/NaN|undefined/);
    }
  });
  it.each([
    ['hour-early', { key: 'hour-early' }],
    ['hour-mid', { key: 'hour-mid' }],
    ['hour-lunch', { key: 'hour-lunch' }],
    ['hour-1337', { key: 'hour-exact', word: '13:37' }],
    ['hidden-3', { key: 'secret' }],
    ['day-0', { key: 'day', word: 'S' }],
    ['day-all', { key: 'day', word: '7' }],
    ['day-x10', { key: 'day', word: '×10' }],
    ['month-x5', { key: 'month-all' }],
    ['wins-100', { key: 'wins' }],
    ['platinum-1', { key: 'platinum' }],
  ])('%s uses the right one', (id, want) => {
    expect(artOf(id)).toEqual(want);
  });
});

describe('the conditions of a hidden medal', () => {
  it.each([
    [['a', '=', 1], true],
    [['a', '=', 2], false],
    [['b', '>=', 5], true],
    [['b', '<=', 4], false],
    [['date', '>=', '12-01'], true],
    [['date', '<=', '12-01'], false],
    [['b', '*', 5], true],
    [['c', '~', '^x'], true],
    [['missing', '=', 1], false],
  ] as const)('%j holds: %s', (condition, want) => {
    expect(holds([condition], { a: 1, b: 5, c: 'xy', date: '12-11' })).toBe(want);
  });
});
