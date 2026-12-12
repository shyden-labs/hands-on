import { expect, it } from 'vitest';
import { dayDetail } from '../../../game/day.ts';
import { progress } from '../../../game/engine.ts';
import { code } from './answers.ts';

const right = code({ language: 'JavaScript' });
const missed = code({ language: 'JavaScript', project: 'other', ok: false });
const sums = (s: { right: number; missed: number; xp: number; up: number; down: number }) => [s.right, s.missed, s.xp, s.up, s.down];

it('adds a day up for each project and in total', () => {
  const day = dayDetail(progress([right, right, right, missed]).entries);
  expect(day.projects.map((p) => [p.name, ...sums(p)])).toEqual([
    ['demo', 3, 0, 30, 1, 0],
    ['other', 0, 1, 0, 0, 1],
  ]);
  expect(sums(day.total)).toEqual([3, 1, 30, 1, 1]);
});

it('adds the XP of a step run by hand to the day, as neither right nor missed', () => {
  const step = (ok: boolean) => code({ kind: 'action', ok });
  const { total } = dayDetail(progress([right, step(true), step(false)]).entries);
  expect([total.right, total.missed, total.xp]).toEqual([1, 0, 15]);
});

it('adds the XP of a check question to the day, as neither right nor missed', () => {
  const check = (ok: boolean) => code({ kind: 'check', ok });
  const { total } = dayDetail(progress([right, check(true), check(false)]).entries);
  expect([total.right, total.missed, total.xp]).toEqual([1, 0, 11]);
});

it("lists each project's pieces, languages and skills, and what was won", () => {
  const piece = (over: Parameters<typeof code>[0]) => code({ language: 'JavaScript', topics: ['tests'], ...over });
  const log = [
    piece({ title: 'One' }),
    piece({ title: 'Two', language: 'CSS', topics: ['tests', 'styling'] }),
    piece({ kind: 'action', title: 'Ran it', language: 'Shell', topics: ['shell'] }),
    ...Array.from({ length: 3 }, () => piece({ title: 'More' })),
  ];
  const { entries } = progress(log);
  const { projects, total } = dayDetail(entries);
  expect(projects.map((p) => p.pieces.map((e) => e.title))).toEqual([['One', 'Two', 'Ran it', 'More', 'More', 'More']]);
  expect(projects.map((p) => [p.languages, p.topics])).toEqual([
    [
      ['JavaScript', 'CSS'],
      ['tests', 'styling'],
    ],
  ]);
  expect([total.coderFrom, total.coderTo]).toEqual([1, entries.at(-1)?.coderAfter]);
  expect(total.coderTo).toBeGreaterThan(1);
  expect(total.medals).toEqual(entries.flatMap((e) => e.medals));
});

it('copes with a step recorded without skills, and with an empty day', () => {
  const entry = code();
  delete entry.topics;
  delete entry.language;
  expect(dayDetail(progress([entry]).entries).projects.map((p) => [p.languages, p.topics])).toEqual([[[], []]]);
  expect(dayDetail([]).total).toMatchObject({ coderFrom: undefined, coderTo: undefined, medals: [] });
});
