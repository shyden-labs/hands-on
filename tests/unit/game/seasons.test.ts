// Time and season medals (shyden-labs/hands-on#39).
import { describe, expect, it } from 'vitest';
import { dayNumber, progress } from '../../../game/engine.ts';
import { ACHIEVEMENTS } from '../../../game/list.ts';
import { ART, artOf } from '../../../game/medals.ts';
import type { Entry } from '../../../game/types.ts';
import { code, times } from './answers.ts';

const have = (log: Entry[], id: string) => progress(log).achievements.find((a) => a.id === id)?.have;
const won = (log: Entry[], id: string) => have(log, id) === 1;
const steps = (card: string) => ACHIEVEMENTS.filter((a) => a.card === card);
/** The date `n` days after `from`, as YYYY-MM-DD. */
const plus = (from: string, n: number) => new Date((dayNumber(from) + n) * 86_400_000).toISOString().slice(0, 10);
/** The daily target met on each of `n` days in a row from `from`, skipping the days in `skip`. */
const daily = (from: string, n: number, skip: number[] = []) =>
  Array.from({ length: n }, (_, i) => i)
    .filter((i) => !skip.includes(i))
    .flatMap((i) => times(3, { at: `${plus(from, i)}T10:00` }));
const SEASONS = ['season-winter', 'season-spring', 'season-summer', 'season-autumn', 'season-all'];
const BREAKS = [7, 14, 21, 30, 45, 60, 90, 180, 270, 365];
const NEW_CARDS = ['weekrun', 'monthrun', 'nofreeze', 'anniversary', 'seasons'];

describe('the new cards', () => {
  it('are in Calendar or Streaks, each 15 or 25 medals, every one with a picture and a plain description', () => {
    for (const card of NEW_CARDS) {
      const medals = steps(card);
      expect([15, 25], card).toContain(medals.length);
      for (const medal of medals) {
        expect(['Calendar', 'Streaks'], medal.id).toContain(medal.tab);
        expect(ART[artOf(medal.id).key], medal.id).toBeDefined();
        expect(medal.what, medal.id).toMatch(/^[A-Z].*[a-z0-9)]$/);
      }
    }
  });
  it('give every medal a name no other medal has', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.name)).size).toBe(ACHIEVEMENTS.length);
  });
  it('leave the special days that were already there: New Year, leap day, Friday the 13th and Pi Day', () => {
    for (const id of ['date-01-01', 'date-02-29', 'friday-13', 'date-03-14']) expect(ACHIEVEMENTS.map((a) => a.id)).toContain(id);
  });
});

describe('weeks and months in a row', () => {
  // 2026-12-14 is a Monday.
  it('counts perfect weeks, Monday to Sunday, that follow one another', () => {
    expect(steps('weekrun')).toHaveLength(25);
    expect(have(daily('2026-12-14', 14), 'weekrun-2')).toBe(2);
    expect(have(daily('2026-12-14', 21, [9]), 'weekrun-2')).toBe(1);
    expect(have(daily('2026-12-14', 13), 'weekrun-2')).toBe(1);
  });
  it('counts perfect months that follow one another', () => {
    expect(have(daily('2027-01-01', 31 + 28), 'monthrun-2')).toBe(2);
    expect(have(daily('2027-01-01', 31 + 28 + 31, [40]), 'monthrun-2')).toBe(1);
  });
});

describe('streaks with no freeze used', () => {
  it('count only the days since the last freeze, or since the streak began', () => {
    expect(steps('nofreeze')).toHaveLength(25);
    expect(have(daily('2026-12-14', 10), 'nofreeze-30')).toBe(10);
    // A freeze earned on day 7 covers day 10; the run goes on, but the clean stretch starts again on day 11.
    expect(have(daily('2026-12-14', 16, [9]), 'nofreeze-30')).toBe(9);
    expect(progress(daily('2026-12-14', 16, [9])).achievements.find((a) => a.id === 'daily-14')?.have).toBe(14);
  });
});

describe('Hands-On anniversaries', () => {
  it('climb a year at a time, from 1 to 25, counted from the first right answer', () => {
    expect(steps('anniversary').map((a) => a.goal)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    expect(have([code({ at: '2026-12-14T10:00' }), code({ at: '2027-12-13T10:00' })], 'anniversary-1')).toBe(0);
    expect(have([code({ at: '2026-12-14T10:00' }), code({ at: '2027-12-14T10:00' })], 'anniversary-1')).toBe(1);
    expect(have([code({ at: '2026-12-14T10:00' }), code({ at: '2029-12-20T10:00' })], 'anniversary-5')).toBe(3);
  });
});

describe('the Seasons and breaks card', () => {
  it('holds the four seasons, all four, then coming back after 10 lengths of break', () => {
    expect(steps('seasons').map((a) => a.id)).toEqual([...SEASONS, ...BREAKS.map((n) => `break-${n}`)]);
  });
  it('names the seasons by their months, so they hold anywhere in the world', () => {
    expect(steps('seasons')[0]?.what).toBe('Get one right in December, January or February');
    expect(won([code({ at: '2027-01-10T10:00' })], 'season-winter')).toBe(true);
    expect(won([code({ at: '2027-03-10T10:00' })], 'season-winter')).toBe(false);
    expect(won([code({ at: '2026-12-01T10:00' })], 'season-winter')).toBe(true);
  });
  it('gives all four for one right answer in each', () => {
    const four = ['2027-01-10', '2027-04-10', '2027-07-10'].map((d) => code({ at: `${d}T10:00` }));
    expect(won(four, 'season-all')).toBe(false);
    expect(won([...four, code({ at: '2027-10-10T10:00' })], 'season-all')).toBe(true);
  });
  it('gives a break medal for coming back after at least that many days away', () => {
    const away = (n: number) => [code({ at: '2027-01-01T10:00' }), code({ at: `${plus('2027-01-01', n + 1)}T10:00` })];
    expect(won(away(6), 'break-7')).toBe(false);
    expect(won(away(7), 'break-7')).toBe(true);
    expect(won(away(30), 'break-30')).toBe(true);
    expect(won(away(30), 'break-45')).toBe(false);
  });
});
