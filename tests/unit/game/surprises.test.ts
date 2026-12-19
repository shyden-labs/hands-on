// Surprise medals: things a player may not know counted (shyden-labs/hands-on#42).
import { describe, expect, it } from 'vitest';
import { dayNumber, progress } from '../../../game/engine.ts';
import { ACHIEVEMENTS, TOPICS } from '../../../game/list.ts';
import { ART, artOf } from '../../../game/medals.ts';
import type { Entry } from '../../../game/types.ts';
import { code, times } from './answers.ts';

const have = (log: Entry[], id: string) => progress(log).achievements.find((a) => a.id === id)?.have;
/** Whether a log has won one medal: its count has reached the medal's goal. */
const won = (log: Entry[], id: string) => {
  const medal = progress(log).achievements.find((a) => a.id === id);
  return medal !== undefined && medal.have === medal.goal;
};
const steps = (card: string) => ACHIEVEMENTS.filter((a) => a.card === card);
const DAY = '2026-12-14';
const at = (time: string, day = DAY) => ({ at: `${day}T${time}` });
/** `counts[i]` right answers on the i-th day from 2026-12-14, with none on a day of 0. */
const daily = (...counts: number[]) =>
  counts.flatMap((n, i) => times(n, at('10:00', new Date((dayNumber(DAY) + i) * 86_400_000).toISOString().slice(0, 10))));
/** `n` steps run by hand, worth 5 XP each. */
const actions = (n: number) => times(n, { kind: 'action' });

for (const [card, title, length] of [
  ['marathon', 'Marathon days', 25],
  ['metronome', 'Same number every day', 25],
  ['tiny', 'Small but hard', 25],
  ['onelang', 'Skills in one language', 15],
  ['surprise', 'Surprises', 15],
] as const)
  describe(`the ${title} card`, () => {
    it(`has ${length} medals in Craft, Surprises`, () => {
      expect(steps(card)).toHaveLength(length);
      expect(new Set(steps(card).map((a) => `${a.tab}/${a.group}/${a.title}`))).toEqual(new Set([`Craft/Surprises/${title}`]));
    });
    it('gives every medal a name of its own, a picture and a plain description', () => {
      const names = ACHIEVEMENTS.map((a) => a.name);
      expect(steps(card)).not.toHaveLength(0);
      for (const medal of steps(card)) {
        expect(
          names.filter((name) => name === medal.name),
          medal.id,
        ).toHaveLength(1);
        expect(ART[artOf(medal.id).key], medal.id).toBeDefined();
        expect(medal.what, medal.id).toMatch(/^[A-Z].*[a-z0-9)]$/);
      }
    });
  });

describe('a marathon day', () => {
  it('has right answers 12 hours or more apart', () => {
    expect(won([code(at('08:00')), code(at('20:00'))], 'marathon-1')).toBe(true);
    expect(won([code(at('08:00')), code(at('19:59'))], 'marathon-1')).toBe(false);
  });
  it('counts once, however many more come', () => {
    expect(have([code(at('08:00')), ...times(3, at('21:00'))], 'marathon-2')).toBe(1);
  });
  it('is one day, never an evening and the next morning', () => {
    expect(won([code(at('20:00')), code(at('09:00', '2026-12-15'))], 'marathon-1')).toBe(false);
  });
  it('leaves out wrong answers', () => {
    expect(won([code({ ...at('06:00'), ok: false }), code(at('10:00')), code(at('20:00'))], 'marathon-1')).toBe(false);
  });
});

describe('the same number every day', () => {
  it('counts days in a row with the same number right, once each is over', () => {
    expect(have(daily(2, 2, 2, 1), 'metronome-5')).toBe(3);
    expect(have(daily(2, 2, 2), 'metronome-5')).toBe(2);
  });
  it('starts again when the number changes or a day is missed, keeping the best', () => {
    expect(have(daily(2, 2, 3, 1), 'metronome-5')).toBe(2);
    expect(have(daily(2, 0, 2, 1), 'metronome-5')).toBe(1);
  });
});

describe('a one-line piece at a high difficulty', () => {
  // Three right at each difficulty: 75 reach difficulty 26.
  const high = times(75);
  it('counts from difficulty 26', () => {
    expect(won([...high, code({ lines: 1 })], 'tiny-1')).toBe(true);
    expect(won([...times(74), code({ lines: 1 })], 'tiny-1')).toBe(false);
  });
  it('leaves out a longer piece, and one whose answer was shown', () => {
    expect(won([...high, code({ lines: 2 })], 'tiny-1')).toBe(false);
    expect(won([...high, code({ lines: 1, given: true })], 'tiny-1')).toBe(false);
  });
});

describe('skills in one language', () => {
  const skills = TOPICS.map(([id]) => id);
  it('counts the most different skills right in any one language, up to every skill', () => {
    expect(have([code({ topics: skills.slice(0, 2) }), code({ topics: skills.slice(1, 3) })], 'onelang-4')).toBe(3);
    expect(steps('onelang').at(-1)?.goal).toBe(TOPICS.length);
  });
  it('never adds two languages together', () => {
    expect(have([code({ topics: skills.slice(0, 2) }), code({ language: 'Go', topics: skills.slice(2, 4) })], 'onelang-4')).toBe(2);
  });
});

describe('the Surprises card', () => {
  it('finds lucky sevens at 07:07 on the 7th only', () => {
    expect(won([code(at('07:07', '2027-01-07'))], 'lucky-sevens')).toBe(true);
    expect(won([code(at('07:07', '2027-01-08'))], 'lucky-sevens')).toBe(false);
    expect(won([code(at('07:08', '2027-01-07'))], 'lucky-sevens')).toBe(false);
  });
  for (const [id, first, second] of [
    ['turn-mar', '03-20', '03-21'],
    ['turn-jun', '06-20', '06-21'],
    ['turn-sep', '09-22', '09-23'],
    ['turn-dec', '12-21', '12-22'],
  ] as const)
    it(`gives ${id} on either day it can fall, ${first} or ${second}`, () => {
      expect(won([code(at('10:00', `2027-${first}`))], id)).toBe(true);
      expect(won([code(at('10:00', `2027-${second}`))], id)).toBe(true);
      expect(won([code(at('10:00', '2027-03-19'))], id)).toBe(false);
    });
  it('gives the whole turn of the sun for all four, on whichever days', () => {
    const three = ['2027-03-20', '2027-06-21', '2027-09-22'].map((day) => code(at('10:00', day)));
    expect(won(three, 'turn-all')).toBe(false);
    expect(won([...three, code(at('10:00', '2027-12-22'))], 'turn-all')).toBe(true);
  });
  it('counts landing exactly on a round XP total, by its size', () => {
    expect(won(actions(19), 'round-100')).toBe(false);
    expect(won(actions(20), 'round-100')).toBe(true);
    expect(won(actions(199), 'round-1000')).toBe(false);
    expect(won(actions(200), 'round-1000')).toBe(true);
    expect(won(actions(400), 'round-10000')).toBe(false);
  });
  it('counts XP totals of 3 digits or more that read the same both ways', () => {
    // Multiples of 5 up to 525: 505, 515 and 525.
    expect(won(actions(100), 'palindrome-1')).toBe(false);
    expect(won(actions(101), 'palindrome-1')).toBe(true);
    expect(won(actions(104), 'palindrome-3')).toBe(false);
    expect(won(actions(105), 'palindrome-3')).toBe(true);
  });
  it('never counts a total again for an answer that earned nothing', () => {
    expect(won([...actions(101), ...times(4, { ok: false })], 'palindrome-3')).toBe(false);
  });
  it('counts something right in a fully auto session, and in all three modes', () => {
    expect(won([code({ mode: 'auto' })], 'mode-auto')).toBe(true);
    expect(won([code({ mode: 'auto', ok: false }), code()], 'mode-auto')).toBe(false);
    expect(won([code({ mode: 'auto' }), code({ mode: 'partial' })], 'mode-all')).toBe(false);
    expect(won([code({ mode: 'auto' }), code({ mode: 'partial' }), code({ mode: 'full' })], 'mode-all')).toBe(true);
  });
});
