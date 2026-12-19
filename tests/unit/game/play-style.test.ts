// Medals for how the player plays, whatever mode they choose (shyden-labs/hands-on#41).
import { describe, expect, it } from 'vitest';
import { progress } from '../../../game/engine.ts';
import { ACHIEVEMENTS } from '../../../game/list.ts';
import { ART, artOf } from '../../../game/medals.ts';
import type { Entry } from '../../../game/types.ts';
import { code, times } from './answers.ts';

const on = (date: string) => ({ at: `${date}T10:00` });
const DAY1 = on('2026-12-14');
const DAY2 = on('2026-12-15');
const DAY3 = on('2026-12-16');
const miss = (over: Partial<Entry> = {}) => code({ ok: false, ...over });
/** Whether a log has won one medal: its count has reached the medal's goal. */
const won = (log: Entry[], id: string) => {
  const medal = progress(log).achievements.find((a) => a.id === id);
  return medal !== undefined && medal.have === medal.goal;
};
const steps = (card: string) => ACHIEVEMENTS.filter((a) => a.card === card);

for (const [card, title] of [
  ['combo', 'Top combo'],
  ['bests', 'Personal bests'],
  ['partialdays', 'Partially hands-on'],
  ['fulldays', 'Fully hands-on'],
] as const)
  describe(`the ${title} card`, () => {
    const medals = steps(card);
    it('climbs 25 rising steps in Craft, Play style, the last 10 all gold', () => {
      const goals = medals.map((a) => a.goal);
      expect(goals).toHaveLength(25);
      expect(goals.every((g, i) => i === 0 || g > (goals[i - 1] ?? 0))).toBe(true);
      expect(new Set(medals.slice(15).map((a) => a.grade))).toEqual(new Set(['gold']));
      expect(new Set(medals.map((a) => `${a.tab}/${a.group}/${a.title}`))).toEqual(new Set([`Craft/Play style/${title}`]));
    });
    it('gives every step a name of its own, a picture and a plain description', () => {
      for (const medal of medals) {
        expect(medal.name, medal.id).toMatch(/^\S.*\S$/);
        expect(ART[artOf(medal.id).key], medal.id).toBeDefined();
        expect(medal.what, medal.id).toMatch(/\d/);
      }
    });
  });

describe('reaching the top combo', () => {
  it('counts once when 10 come right in a row, the most a combo adds', () => {
    expect(won(times(10, DAY1), 'combo-1')).toBe(true);
    expect(won(times(9, DAY1), 'combo-1')).toBe(false);
  });
  it('counts a run once however long it goes, and again after a miss starts a new one', () => {
    expect(won(times(25, DAY1), 'combo-2')).toBe(false);
    expect(won([...times(10, DAY1), miss(DAY1), ...times(10, DAY1)], 'combo-2')).toBe(true);
  });
  it('leaves out answers that were shown, as a combo does', () => {
    expect(won(times(10, { ...DAY1, given: true }), 'combo-1')).toBe(false);
  });
});

describe('breaking a personal best', () => {
  it('counts a day with more right than any day before it', () => {
    expect(won([...times(3, DAY1), ...times(4, DAY2)], 'bests-1')).toBe(true);
  });
  it('never counts the first day, or a day that only equals the best', () => {
    expect(won(times(10, DAY1), 'bests-1')).toBe(false);
    expect(won([...times(3, DAY1), ...times(3, DAY2)], 'bests-1')).toBe(false);
  });
  it('counts a day once, however far past the best it goes, and each later day that beats it again', () => {
    expect(won([...times(1, DAY1), ...times(5, DAY2)], 'bests-2')).toBe(false);
    expect(won([...times(1, DAY1), ...times(2, DAY2), ...times(3, DAY3)], 'bests-2')).toBe(true);
  });
});

for (const [mode, card] of [
  ['partial', 'partialdays'],
  ['full', 'fulldays'],
] as const)
  describe(`playing in ${mode} hands-on mode`, () => {
    it('counts each day with a right answer recorded in that mode, once', () => {
      expect(won([code({ ...DAY1, mode })], `${card}-1`)).toBe(true);
      expect(won(times(9, { ...DAY1, mode }), `${card}-2`)).toBe(false);
      expect(won([code({ ...DAY1, mode }), code({ ...DAY2, mode })], `${card}-2`)).toBe(true);
    });
    it('counts a step run by hand, which is how a fully hands-on session is mostly played', () => {
      expect(won([code({ ...DAY1, mode, kind: 'action' })], `${card}-1`)).toBe(true);
    });
    it('leaves out a wrong answer, another mode, and a result from before modes were recorded', () => {
      expect(won([miss({ ...DAY1, mode })], `${card}-1`)).toBe(false);
      expect(won([code({ ...DAY1, mode: mode === 'full' ? 'partial' : 'full' }), code({ ...DAY1, mode: 'auto' })], `${card}-1`)).toBe(
        false,
      );
      expect(won([code(DAY1)], `${card}-1`)).toBe(false);
    });
    it('counts a day played in both modes for each', () => {
      expect(won([code({ ...DAY1, mode: 'partial' }), code({ ...DAY1, mode: 'full' })], `${card}-1`)).toBe(true);
    });
  });
