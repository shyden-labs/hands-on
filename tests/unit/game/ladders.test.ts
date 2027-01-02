// Every number ladder climbs 25 steps, the 10 new ones far higher (shyden-labs/hands-on#37).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, LANGUAGES, TOPICS } from '../../../game/list.ts';
import { ART, artOf } from '../../../game/medals.ts';

/** Every visible medal as it was before the ladders grew. */
const BEFORE = JSON.parse(readFileSync('tests/unit/game/medals-before-37.json', 'utf8')) as Record<string, unknown>[];

/** Cards that count something with no ceiling. */
const LADDERS = [
  ...['wins', 'coder', 'xp', 'collector', 'daily', 'active', 'weekly', 'monthly', 'double', 'flawless', 'freeze', 'frozen'],
  ...['again', 'run', 'days', 'burst', 'comeback', 'miss', 'lines', 'biggest', 'blanks', 'alt', 'actions', 'projects'],
  ...['weekend', 'kept', 'kind', 'morning'],
  // Languages used: the player's scanned languages have no ceiling (ruled 2026-12-12 on shyden-labs/hands-on#40).
  'languages',
  ...LANGUAGES.map((l) => `lang-${l}`),
  // The skills there were before shyden-labs/hands-on#37; the 16 added in shyden-labs/hands-on#40 start with all 25 steps.
  ...TOPICS.slice(0, 16).map(([id]) => `topic-${id}`),
];
/** Cards whose count has a ceiling the 15 steps already reach or that later tickets raise, and sets of particular things. */
const KEPT = ['level', 'badges', 'skills', 'mix', 'langday', 'hours', 'hour', 'day', 'month', 'date', 'fun'];

const steps = (card: string) => ACHIEVEMENTS.filter((a) => a.card === card);

describe('the number ladders', () => {
  for (const card of LADDERS)
    it(`${card} climbs 25 rising steps, the last 10 all gold`, () => {
      const goals = steps(card).map((a) => a.goal);
      expect(goals).toHaveLength(25);
      expect(goals.every((g, i) => i === 0 || g > (goals[i - 1] ?? 0))).toBe(true);
      expect(
        new Set(
          steps(card)
            .slice(15)
            .map((a) => a.grade),
        ),
      ).toEqual(new Set(['gold']));
    });
  it('go far higher, such as 10,000 right answers or a 1,000-day streak', () => {
    expect(steps('wins').at(-1)?.goal).toBe(10_000);
    expect(steps('daily').at(-1)?.goal).toBe(1000);
  });
  it('never ask for more medals than there are to win', () => {
    expect(steps('collector').at(-1)?.goal).toBeLessThan(ACHIEVEMENTS.length - 1);
  });
  for (const card of KEPT)
    it(`${card} keeps its 15 steps`, () => {
      expect(steps(card)).toHaveLength(15);
    });
});

describe('every new medal', () => {
  const old = new Set(BEFORE.map((m) => m['id']));
  // Cards that came later are checked in their own tests: mastery.test.ts (shyden-labs/hands-on#38), seasons.test.ts
  // (shyden-labs/hands-on#39) and, for the 16 skills added in shyden-labs/hands-on#40, the skill tests.
  const later = new Set([
    'mastery',
    'perfect',
    'first',
    'weekrun',
    'monthrun',
    'nofreeze',
    'anniversary',
    'seasons',
    // The play-style ladders of shyden-labs/hands-on#41: play-style.test.ts.
    'combo',
    'bests',
    'partialdays',
    'fulldays',
    // Surprises (shyden-labs/hands-on#42): surprises.test.ts.
    'marathon',
    'metronome',
    'tiny',
    'onelang',
    'surprise',
    // Projects in one day and one week (shyden-labs/hands-on#40): projects-at-once.test.ts.
    'projday',
    'projweek',
    // Many projects at once (shyden-labs/hands-on#55): many-projects.test.ts.
    'multiday',
    'switches',
    'keptgoing',
    'solid',
    // Projects side by side (shyden-labs/hands-on#55): projects-side-by-side.test.ts.
    'together',
    ...TOPICS.slice(16).map(([id]) => `topic-${id}`),
  ]);
  const added = ACHIEVEMENTS.filter((a) => !a.hidden && !old.has(a.id) && !later.has(a.card));
  it('is one of the 10 new steps of a number ladder', () => {
    expect(added).toHaveLength(LADDERS.length * 10);
  });
  it('has a name of its own, a picture and a plain description', () => {
    const names = new Set(ACHIEVEMENTS.map((a) => a.name));
    expect(names.size).toBe(ACHIEVEMENTS.length);
    for (const medal of added) {
      expect(medal.name, medal.id).toMatch(/^\S.*\S$/);
      expect(ART[artOf(medal.id).key], medal.id).toBeDefined();
      expect(medal.what, medal.id).toMatch(/\d/);
    }
  });
});

it('leaves every medal that was already there unchanged', () => {
  const now = new Map(
    ACHIEVEMENTS.map(({ id, name, what, grade, goal, card, tab, group, title }) => [
      id,
      { id, name, what, grade, goal, card, tab, group, title },
    ]),
  );
  for (const medal of BEFORE) {
    // The platinum asks for every other medal but the per-language add-ons (shyden-labs/hands-on#40), so its goal grows
    // with them; nothing else about it changes.
    const was = medal['grade'] === 'platinum' ? { ...medal, goal: ACHIEVEMENTS.filter((a) => !a.addOn).length - 1 } : medal;
    expect(now.get(String(medal['id'])), String(medal['id'])).toEqual(was);
  }
});

describe('cards that climb one count', () => {
  const rising = new Set(ACHIEVEMENTS.filter((a) => a.rising).map((a) => a.card));
  it('are marked, so working out the medals looks only at the next step of each', () => {
    for (const card of [...LADDERS, 'level', 'badges', 'languages', 'skills', 'mix', 'langday', 'hours'])
      expect(rising, card).toContain(card);
    for (const card of ['hour', 'day', 'month', 'date', 'fun', 'hidden1', 'hidden2', 'platinum']) expect(rising, card).not.toContain(card);
  });
  it('rise at every step, with every step marked', () => {
    for (const card of rising) {
      const all = steps(card);
      expect(
        all.every((a) => a.rising),
        card,
      ).toBe(true);
      expect(
        all.every((a, i) => i === 0 || a.goal > (all[i - 1]?.goal ?? 0)),
        card,
      ).toBe(true);
    }
  });
});
