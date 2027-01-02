import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BADGES } from '../../../game/badges.ts';
import { coderAt, dayNumber, heldUntilChecked, LEVELS, progress, streakOf } from '../../../game/engine.ts';
import { ACHIEVEMENTS } from '../../../game/list.ts';
import type { Entry, Tally } from '../../../game/types.ts';
import { code, times } from './answers.ts';
import AWARD_DAYS from './award-days.json' with { type: 'json' };
import { BY_RULE, HISTORIES } from './histories.ts';

const miss = code({ ok: false });
const met = (...days: number[]) => Object.fromEntries(days.map((d) => [d, 3]));

describe('difficulty and XP', () => {
  it('starts at difficulty 1 with no XP and no medals', () => {
    const p = progress([]);
    expect([p.level, p.xp, p.unlocked]).toEqual([1, 0, 0]);
  });
  it('moves up one after three right, each earning ten XP times the difficulty', () => {
    expect(progress(times(2))).toMatchObject({ level: 1, here: 2 });
    expect(progress(times(3))).toMatchObject({ level: 2, here: 0 });
    expect(progress(times(4)).xp).toBe(10 + 10 + 10 + 21);
  });
  it('drops one after a miss and starts its count again, never touching XP or the coder level', () => {
    const before = progress(times(7));
    const after = progress([...times(7), miss]);
    expect([before.level, before.here, after.level, after.here]).toEqual([3, 1, 2, 0]);
    expect([after.xp, after.coder]).toEqual([before.xp, before.coder]);
  });
  it('stops at 1 and at 50', () => {
    expect(progress([miss]).level).toBe(1);
    expect(progress(times(400)).level).toBe(50);
  });
  it('keeps the difficulty a piece from the first rules reached, when one success was enough', () => {
    expect(progress([code({ up: true })]).level).toBe(2);
  });
  it('gives a different but working answer the same as any success, whichever version is kept', () => {
    expect(progress([code({ alternative: 'mine' })]).xp).toBe(10);
    expect(progress([code({ alternative: 'claude' })]).xp).toBe(10);
  });
  it('gives an answer that had to be shown after a miss a tenth of the XP', () => {
    expect(progress([code({ given: true })]).xp).toBe(1);
    expect(progress([...times(3), code({ given: true })]).xp).toBe(30 + 2);
  });
  it('gives a successful action five XP and leaves the difficulty alone; a failed one earns nothing', () => {
    expect(progress([code({ kind: 'action' })])).toMatchObject({ xp: 5, level: 1 });
    expect(progress([code({ kind: 'action', ok: false })]).xp).toBe(0);
  });
  it('has 50 difficulties, each described differently', () => {
    expect(LEVELS).toHaveLength(50);
    expect(new Set(LEVELS.map((l) => l.what)).size).toBe(50);
  });
  it('breaks a run on a miss, and still counts the best run', () => {
    expect(progress([...times(3), miss, code()])).toMatchObject({ run: 1, bestRun: 3 });
  });
  it('says what each entry changed, so it can be celebrated', () => {
    const { entries } = progress(times(5));
    expect(entries.map((x) => [x.before, x.after])).toEqual([
      [1, 1],
      [1, 1],
      [1, 2],
      [2, 2],
      [2, 2],
    ]);
    expect(entries.map((x) => [x.coderBefore, x.coderAfter])).toEqual([
      [1, 1],
      [1, 1],
      [1, 1],
      [1, 2],
      [2, 2],
    ]);
  });
  it('accepts an entry that leaves out its lines, blanks, language and skills', () => {
    const bare = (over: Partial<Entry>): Entry => ({
      at: '2026-12-14T10:00',
      kind: 'code',
      ok: true,
      project: 'demo',
      title: 'A piece',
      ...over,
    });
    expect(progress([bare({}), bare({ at: '2026-12-15T10:00' })])).toMatchObject({ wins: 2, xp: 20 });
  });
});

describe('the check question', () => {
  const check = (ok: boolean) => code({ kind: 'check', ok });
  it('gives a right answer a tenth of a right piece at the difficulty, and a wrong one nothing', () => {
    expect(progress([...times(3), check(true)]).xp).toBe(30 + 2);
    expect(progress([...times(3), check(false)]).xp).toBe(30);
  });
  it('leaves the difficulty, its count, the combo and the run alone, right or wrong', () => {
    const pick = ({ level, here, combo, run }: ReturnType<typeof progress>) => [level, here, combo, run];
    const before = pick(progress(times(4)));
    expect(pick(progress([...times(4), check(true)]))).toEqual(before);
    expect(pick(progress([...times(4), check(false)]))).toEqual(before);
  });
  it("never counts towards the day's three right", () => {
    const { entries } = progress([...times(2), check(true)]);
    expect(entries.at(-1)?.streakDay).toBe(false);
    expect(progress([...times(2), check(true)]).days).toEqual(progress(times(2)).days);
  });
});

describe('the combo', () => {
  it('adds 2% XP for each right in a row, up to 20%, until a miss', () => {
    const earned = (log: Entry[]) => progress(log).entries.map((e) => e.xp);
    expect(earned(times(5))).toEqual([10, 10, 10, 21, 22]);
    expect(earned(times(14)).at(-1)).toBe(60);
    expect(earned([...times(9), miss, code({ given: true }), code()]).slice(-3)).toEqual([0, 3, 30]);
    expect(earned(times(5, { at: '2026-12-11T10:00' }))).toEqual([10, 10, 10, 20, 20]);
  });
  it('is reported with the bonus waiting on the next answer, so both can be shown', () => {
    expect(progress([])).toMatchObject({ combo: 0, bonus: 0 });
    expect(progress(times(5))).toMatchObject({ combo: 5, bonus: 10 });
    expect(progress(times(14))).toMatchObject({ bonus: 20 });
    expect(progress([...times(5), miss])).toMatchObject({ combo: 0, bonus: 0 });
  });
});

describe('the coder level', () => {
  it('follows XP', () => {
    expect([0, 49, 50, 199, 200].map((xp) => coderAt(xp).n)).toEqual([1, 1, 2, 2, 3]);
  });
  it('takes longer each time, and has no top', () => {
    let last = 0;
    for (let xp = 0, n = 1; n < 200; n++) {
      const c = coderAt(xp);
      expect(c.n).toBe(n);
      expect(c.next - c.from).toBeGreaterThan(last);
      last = c.next - c.from;
      xp = c.next;
    }
    expect(coderAt(1e9).title).toBe('Universe');
  });
});

describe('the streak', () => {
  it('counts a day once three answers are right, whatever was missed or run by hand', () => {
    const today = dayNumber('2026-12-14');
    expect(streakOf(progress([code(), code(), miss, code({ kind: 'action' })]).days, today).run).toBe(0);
    expect(streakOf(progress(times(3)).days, today).run).toBe(1);
  });
  it('reports reaching three for the day, so it can be celebrated', () => {
    expect(progress(times(4)).entries.map((e) => e.streakDay)).toEqual([false, false, true, false]);
  });
  it('is never broken by today before it is over; a missed yesterday breaks it', () => {
    expect(streakOf(met(1, 2), 3).run).toBe(2);
    expect(streakOf(met(1, 2), 4).run).toBe(0);
    expect(streakOf({}, 4)).toMatchObject({ run: 0, best: 0 });
  });
  it('earns a freeze for seven days in a row, holds two, and uses one on a missed day', () => {
    const week = met(1, 2, 3, 4, 5, 6, 7);
    expect(streakOf(week, 7).freezes).toBe(1);
    expect(streakOf({ ...week, 9: 3 }, 9)).toMatchObject({ run: 8, freezes: 0, frozen: [8], used: 1 });
    expect(streakOf({ ...week, 10: 3 }, 10).run).toBe(1);
    expect(streakOf(met(...Array.from({ length: 30 }, (_, i) => i + 1)), 30).freezes).toBe(2);
  });
  it('keeps the longest after one breaks, and starts from the earliest day whatever the order', () => {
    expect(streakOf(met(1, 2, 3, 9), 9)).toMatchObject({ run: 1, best: 3, broken: 1 });
    expect(streakOf({ '-1': 3, '-2': 3 }, -1).run).toBe(2);
  });
  it('is neither broken, grown nor frozen by a suspended day', () => {
    const held = { 8: 'limit', 9: 'limit' };
    const week = met(1, 2, 3, 4, 5, 6, 7);
    expect(streakOf(week, 10, 3, held)).toMatchObject({ run: 7, freezes: 1, used: 0, held: [8, 9] });
    expect(streakOf({ ...week, 10: 3 }, 10, 3, held).run).toBe(8);
  });
  it('counts a suspended day with three right answers found on it like any other', () => {
    expect(streakOf(met(1, 2, 3), 3, 3, { 2: 'limit' })).toMatchObject({ run: 3, held: [] });
  });
  it('carries on from where an earlier day left it, without walking those days again', () => {
    const week = met(1, 2, 3, 4, 5, 6, 7);
    const before = streakOf(week, 7);
    const later: Record<number, number> = { 9: 3 };
    expect(streakOf(later, 9, 3, {}, { s: before, from: 8 })).toMatchObject({ run: 8, freezes: 0, used: 1, frozen: [8] });
  });
  it('still has to be earned on the days after a suspension', () => {
    expect(streakOf(met(1), 5, 3, { 2: 'limit' }).run).toBe(0);
  });
  it('suspends the days nobody has checked yet, up to yesterday', () => {
    expect(heldUntilChecked({ 8: 'checked' }, 7, 10)).toEqual({ 7: 'waiting', 8: 'checked', 9: 'waiting' });
    expect(heldUntilChecked({}, 10, 10)).toEqual({});
  });
});

describe('medals', () => {
  it('number over 1,000, with no id or name used twice', () => {
    expect(ACHIEVEMENTS.length).toBeGreaterThan(1000);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    const names = ACHIEVEMENTS.map((a) => a.name);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });
  it('unlock on the day they are earned and stay after a miss', () => {
    const p = progress([code(), code({ ok: false, at: '2026-12-15T10:00' })]);
    expect(p.achievements.find((a) => a.id === 'wins-1')?.on).toBe('2026-12-14');
  });
  it('come 15 or 25 to a card: ten bronze, four silver, the rest gold; and there is one platinum', () => {
    const cards = new Map<string, string[]>();
    for (const a of ACHIEVEMENTS) if (a.grade !== 'platinum') cards.set(a.card, [...(cards.get(a.card) ?? []), a.grade]);
    const want = (n: number) => [
      ...Array.from({ length: 10 }, () => 'bronze'),
      ...Array.from({ length: 4 }, () => 'silver'),
      ...Array.from({ length: n - 14 }, () => 'gold'),
    ];
    for (const [card, grades] of cards) expect(grades, card).toEqual(want(grades.length === 25 ? 25 : 15));
    expect(ACHIEVEMENTS.filter((a) => a.grade === 'platinum')).toHaveLength(1);
  });
  it('name nobody, as every copy has the same ones', () => {
    expect(ACHIEVEMENTS.filter((a) => /Shyden|Claude/.test(a.title + a.what)).map((a) => a.id)).toEqual([]);
  });
  // A medal counting one language or one skill names it as its key, so only an answer in that language or skill makes the
  // engine look at it again (shyden-labs/hands-on#228).
  it('of one language or one skill read only that key of their tally', () => {
    const keyed = ACHIEVEMENTS.filter((a) => a.tally === 'language' || a.tally === 'topic');
    expect(keyed.length).toBeGreaterThan(0);
    for (const a of keyed) {
      const counts = new Proxy({}, { get: (_, key) => (key === String(a.key) ? 7 : 3) });
      expect(a.key, a.id).toBeDefined();
      expect(a.read({ language: counts, topic: counts } as unknown as Tally), a.id).toBe(7);
    }
  });
  it('need every other one for platinum', () => {
    expect(progress(times(3)).achievements.find((a) => a.grade === 'platinum')).toMatchObject({
      on: '',
      goal: ACHIEVEMENTS.filter((a) => !a.addOn).length - 1,
    });
  });
  // Four small histories between them earn every medal but those proven by their rule (shyden-labs/hands-on#61).
  for (const [name, { build, share }] of Object.entries(HISTORIES))
    it(`are all earned that the ${name} history must earn`, () => {
      const won = new Set(
        progress(build())
          .achievements.filter((a) => a.on)
          .map((a) => a.id),
      );
      expect(ACHIEVEMENTS.filter((a) => share(a) && !won.has(a.id)).map((a) => a.id)).toEqual([]);
    });

  // Each history's medals keep the day they were won (recorded 2026-12-16, before shyden-labs/hands-on#228 changed how
  // the engine looks for them). The hidden medals are kept as one fingerprint, so this file names none of them.
  for (const [name, { build }] of Object.entries(HISTORIES))
    it(`are each won on the same day as before in the ${name} history`, () => {
      const won = progress(build()).achievements.filter((a) => a.on);
      const hidden = won
        .filter((a) => a.hidden)
        .map((a) => [a.id, a.on])
        .sort();
      expect({
        shown: Object.fromEntries(won.filter((a) => !a.hidden).map((a) => [a.id, a.on])),
        hidden: createHash('sha256').update(JSON.stringify(hidden)).digest('hex'),
      }).toEqual(AWARD_DAYS[name as keyof typeof AWARD_DAYS]);
    });
  it('each fall to some history to earn, or to their rule', () => {
    const shares = [...Object.values(HISTORIES).map((h) => h.share), BY_RULE];
    expect(ACHIEVEMENTS.filter((a) => !shares.some((share) => share(a))).map((a) => a.id)).toEqual([]);
  });
  it('at the top of the medals-won ladder, coder level 100 and platinum, are won exactly at their goal', () => {
    const top = ACHIEVEMENTS.filter(BY_RULE);
    expect(top.map((a) => `${a.tally} ${a.goal}`).sort()).toEqual(
      [
        'coder 100',
        'unlocked 1500',
        'unlocked 1600',
        'unlocked 1650',
        'unlocked 1700',
        `coreUnlocked ${ACHIEVEMENTS.filter((a) => !a.addOn).length - 1}`,
      ].sort(),
    );
    const at = (tally: keyof Tally, n: number) => ({ [tally]: n }) as unknown as Tally;
    for (const medal of top) {
      expect(medal.read(at(medal.tally, medal.goal)), medal.id).toBeGreaterThanOrEqual(medal.goal);
      expect(medal.read(at(medal.tally, medal.goal - 1)), medal.id).toBeLessThan(medal.goal);
    }
  });
});

describe('badges', () => {
  it('have their own name and picture, and unlock with a real medal', () => {
    const ids = new Set(ACHIEVEMENTS.map((a) => a.id));
    expect(BADGES.length).toBeGreaterThanOrEqual(25);
    expect(new Set(BADGES.map((b) => b.name)).size).toBe(BADGES.length);
    expect(new Set(BADGES.map((b) => b.svg)).size).toBe(BADGES.length);
    expect(BADGES.filter((b) => !ids.has(b.needs)).map((b) => b.id)).toEqual([]);
    for (const b of BADGES) expect(b.svg, b.id).not.toMatch(/NaN|undefined/);
  });
});
