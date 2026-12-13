// Medals for working on many projects at once (shyden-labs/hands-on#55).
import { describe, expect, it } from 'vitest';
import { progress } from '../../../game/engine.ts';
import { ACHIEVEMENTS } from '../../../game/list.ts';
import { ART, artOf } from '../../../game/medals.ts';
import type { Entry } from '../../../game/types.ts';
import { code } from './answers.ts';

const DAY1 = '2026-12-14';
const DAY2 = '2026-12-15';
const DAY3 = '2026-12-16';
/** Right answers in the projects named, in order, on one day. */
const inProjects = (day: string, ...projects: string[]) =>
  projects.map((project, i): Entry => code({ at: `${day}T10:${String(i).padStart(2, '0')}`, project }));
/** Whether a log has won one medal: its count has reached the medal's goal. */
const won = (log: Entry[], id: string) => {
  const medal = progress(log).achievements.find((a) => a.id === id);
  return medal !== undefined && medal.have === medal.goal;
};
const steps = (card: string) => ACHIEVEMENTS.filter((a) => a.card === card);

for (const [card, title, length] of [
  ['multiday', 'Days in two projects', 25],
  ['switches', 'Switches in one day', 15],
  ['keptgoing', 'One project kept going', 25],
  ['solid', 'Projects with 10 right', 25],
] as const)
  describe(`the ${title} card`, () => {
    const medals = steps(card);
    it(`climbs ${length} rising steps in Craft, Projects`, () => {
      const goals = medals.map((a) => a.goal);
      expect(goals).toHaveLength(length);
      expect(goals.every((g, i) => i === 0 || g > (goals[i - 1] ?? 0))).toBe(true);
      expect(new Set(medals.map((a) => `${a.tab}/${a.group}/${a.title}`))).toEqual(new Set([`Craft/Projects/${title}`]));
      if (length === 25) expect(new Set(medals.slice(15).map((a) => a.grade))).toEqual(new Set(['gold']));
    });
    it('gives every step a name of its own, a picture and a plain description', () => {
      for (const medal of medals) {
        expect(medal.name, medal.id).toMatch(/^\S.*\S$/);
        expect(ART[artOf(medal.id).key], medal.id).toBeDefined();
        expect(medal.what, medal.id).toMatch(/\d/);
      }
    });
  });

describe('days in two or more projects', () => {
  it('counts each day with right answers in at least two projects, once', () => {
    expect(won([...inProjects(DAY1, 'a', 'b', 'c'), ...inProjects(DAY2, 'a', 'b')], 'multiday-2')).toBe(true);
    expect(won([...inProjects(DAY1, 'a', 'a'), ...inProjects(DAY2, 'a', 'b', 'c')], 'multiday-2')).toBe(false);
  });
});

describe('project switches in one day', () => {
  it('counts a right answer in a different project from the one before, and starts again each day', () => {
    expect(won(inProjects(DAY1, 'a', 'b', 'a', 'b'), 'switches-3')).toBe(true);
    expect(won(inProjects(DAY1, 'a', 'a', 'b', 'b'), 'switches-2')).toBe(false);
    expect(won([...inProjects(DAY1, 'a', 'b'), ...inProjects(DAY2, 'a', 'b')], 'switches-2')).toBe(false);
  });
  it('leaves out wrong answers', () => {
    expect(
      won([...inProjects(DAY1, 'a'), code({ at: `${DAY1}T11:00`, project: 'b', ok: false }), ...inProjects(DAY1, 'a')], 'switches-1'),
    ).toBe(false);
  });
});

describe('one project kept going', () => {
  it('counts the most different days one project has had a right answer', () => {
    expect(won([...inProjects(DAY1, 'a'), ...inProjects(DAY2, 'b'), ...inProjects(DAY3, 'a')], 'keptgoing-2')).toBe(true);
    expect(won([...inProjects(DAY1, 'a', 'a'), ...inProjects(DAY2, 'b')], 'keptgoing-2')).toBe(false);
  });
});

describe('projects with 10 right answers', () => {
  it('counts the projects that have reached 10 right answers', () => {
    const ten = (project: string, day: string) => inProjects(day, ...Array.from({ length: 10 }, () => project));
    expect(won([...ten('a', DAY1), ...ten('b', DAY2)], 'solid-2')).toBe(true);
    expect(won([...ten('a', DAY1), ...inProjects(DAY2, ...Array.from({ length: 9 }, () => 'b'))], 'solid-2')).toBe(false);
  });
});
