// Ladders for working on many projects in one day and in one week (shyden-labs/hands-on#40).
import { describe, expect, it } from 'vitest';
import { progress } from '../../../game/engine.ts';
import { ACHIEVEMENTS } from '../../../game/list.ts';
import { ART, artOf } from '../../../game/medals.ts';
import type { Entry } from '../../../game/types.ts';
import { code } from './answers.ts';

// 2026-12-14 is a Monday, 2026-12-20 the Sunday that ends its week, and 2026-12-21 the Monday after.
const MONDAY = '2026-12-14';
const SUNDAY = '2026-12-20';
const NEXT_MONDAY = '2026-12-21';
/** One right answer in each project named, on one day. */
const inProjects = (day: string, ...projects: string[]) =>
  projects.map((project, i): Entry => code({ at: `${day}T10:${String(i).padStart(2, '0')}`, project }));
/** Whether a log has won one medal: its count has reached the medal's goal. */
const won = (log: Entry[], id: string) => {
  const medal = progress(log).achievements.find((a) => a.id === id);
  return medal !== undefined && medal.have === medal.goal;
};
const steps = (card: string) => ACHIEVEMENTS.filter((a) => a.card === card);

for (const [card, title] of [
  ['projday', 'Projects in one day'],
  ['projweek', 'Projects in one week'],
] as const)
  describe(`the ${title} card`, () => {
    const medals = steps(card);
    it('climbs 15 rising steps in Craft, Projects, from 2 projects up', () => {
      const goals = medals.map((a) => a.goal);
      expect(goals).toHaveLength(15);
      expect(goals[0]).toBe(2);
      expect(goals.every((g, i) => i === 0 || g > (goals[i - 1] ?? 0))).toBe(true);
      expect(new Set(medals.map((a) => `${a.tab}/${a.group}/${a.title}`))).toEqual(new Set([`Craft/Projects/${title}`]));
    });
    it('gives every step a name of its own, a picture and a plain description', () => {
      for (const medal of medals) {
        expect(medal.name, medal.id).toMatch(/^\S.*\S$/);
        expect(ART[artOf(medal.id).key], medal.id).toBeDefined();
        expect(medal.what, medal.id).toMatch(/\d/);
      }
    });
  });

describe('projects in one day', () => {
  it('counts the different projects with a right answer on the same day', () => {
    expect(won(inProjects(MONDAY, 'a', 'b', 'c'), 'projday-3')).toBe(true);
    expect(won(inProjects(MONDAY, 'a', 'b', 'a', 'b'), 'projday-3')).toBe(false);
  });
  it('starts again each day', () => {
    expect(won([...inProjects(MONDAY, 'a', 'b'), ...inProjects(SUNDAY, 'c')], 'projday-3')).toBe(false);
  });
  it('counts only right answers', () => {
    expect(won([...inProjects(MONDAY, 'a', 'b'), code({ at: `${MONDAY}T11:00`, project: 'c', ok: false })], 'projday-3')).toBe(false);
  });
});

describe('projects in one week', () => {
  it('counts the different projects from Monday to Sunday', () => {
    expect(won([...inProjects(MONDAY, 'a', 'b'), ...inProjects(SUNDAY, 'c', 'd')], 'projweek-4')).toBe(true);
  });
  it('starts again each Monday', () => {
    expect(won([...inProjects(SUNDAY, 'a', 'b'), ...inProjects(NEXT_MONDAY, 'c', 'd')], 'projweek-4')).toBe(false);
  });
});
