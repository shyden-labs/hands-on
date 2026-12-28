// One-off medals for keeping projects going side by side (shyden-labs/hands-on#55, acceptance criterion 2).
import { describe, expect, it } from 'vitest';
import { progress } from '../../../game/engine.ts';
import { ACHIEVEMENTS } from '../../../game/list.ts';
import { ART, artOf } from '../../../game/medals.ts';
import type { Entry } from '../../../game/types.ts';
import { code } from './answers.ts';

/** The date some days after Monday 2026-01-05. */
const on = (d: number) => new Date(Date.UTC(2026, 0, 5 + d)).toISOString().slice(0, 10);
/** A right answer in a project, on a day, at a time of day. */
const right = (d: number, time: string, project: string): Entry => code({ at: `${on(d)}T${time}`, project });
/** A wrong answer, on a day, at a time of day. */
const wrong = (d: number, time: string): Entry => code({ at: `${on(d)}T${time}`, project: 'any', ok: false });
/** Right answers in the projects named, one a minute from 10:00, on one day. */
const inProjects = (d: number, ...projects: string[]) =>
  projects.map((project, i) => right(d, `10:${String(i).padStart(2, '0')}`, project));
/** Whether a log has won one medal. */
const won = (log: Entry[], id: string) => {
  const medal = progress(log).achievements.find((a) => a.id === id);
  if (!medal) throw new Error(`no medal ${id}`);
  return medal.have === medal.goal;
};

const IDS = [
  'together-quick',
  'together-shifts',
  'together-back',
  'together-start',
  'together-circle',
  'together-three',
  'together-fair',
  'together-sweep',
  'together-home',
  'together-roll',
  'together-tour',
  'together-month',
  'together-week',
  'together-five',
  'together-year',
];

describe('the Projects side by side card', () => {
  const medals = ACHIEVEMENTS.filter((a) => a.card === 'together');
  it('holds 15 one-off medals in Craft, Projects, in order of how hard they are', () => {
    expect(medals.map((a) => a.id)).toEqual(IDS);
    expect(new Set(medals.map((a) => `${a.tab}/${a.group}/${a.title}`))).toEqual(new Set(['Craft/Projects/Projects side by side']));
    expect(medals.map((a) => a.grade)).toEqual([
      ...Array.from({ length: 10 }, () => 'bronze'),
      ...Array.from({ length: 4 }, () => 'silver'),
      'gold',
    ]);
    expect(medals.every((a) => a.goal === 1 && !a.rising && !a.hidden)).toBe(true);
  });
  it('gives every medal a name no other medal has, a picture of its own, a plain description and a short label', () => {
    const names = ACHIEVEMENTS.map((a) => a.name);
    for (const medal of medals) {
      expect(
        names.filter((n) => n === medal.name),
        medal.id,
      ).toHaveLength(1);
      expect(artOf(medal.id).key, medal.id).toBe(medal.id);
      expect(ART[medal.id], medal.id).toBeDefined();
      expect(medal.what, medal.id).toMatch(/^[A-Z][^.]*[^.\s]$/);
      expect(medal.label?.length, medal.id).toBeGreaterThan(0);
      expect(medal.label?.length ?? 99, medal.id).toBeLessThanOrEqual(8);
    }
  });
});

describe('Quick Change', () => {
  it('needs right answers in two projects at most 5 minutes apart', () => {
    expect(won([right(0, '10:00', 'a'), right(0, '10:05', 'b')], 'together-quick')).toBe(true);
    expect(won([right(0, '10:00', 'a'), right(0, '10:06', 'b')], 'together-quick')).toBe(false);
    expect(won([right(0, '10:00', 'a'), right(0, '10:03', 'a')], 'together-quick')).toBe(false);
  });
});

describe('Two Shifts', () => {
  it('needs one project before noon and another from 18:00 the same day', () => {
    expect(won([right(0, '11:59', 'a'), right(0, '18:00', 'b')], 'together-shifts')).toBe(true);
    expect(won([right(0, '12:00', 'a'), right(0, '18:00', 'b')], 'together-shifts')).toBe(false);
    expect(won([right(0, '11:00', 'a'), right(0, '17:59', 'b')], 'together-shifts')).toBe(false);
    expect(won([right(0, '11:00', 'a'), right(0, '19:00', 'a')], 'together-shifts')).toBe(false);
    expect(won([right(0, '11:00', 'a'), right(1, '19:00', 'b')], 'together-shifts')).toBe(false);
  });
});

describe('Back and Forth', () => {
  it('needs four right in a row going back and forth between two projects', () => {
    expect(won(inProjects(0, 'a', 'b', 'a', 'b'), 'together-back')).toBe(true);
    expect(won(inProjects(0, 'a', 'b', 'a', 'c'), 'together-back')).toBe(false);
    expect(won(inProjects(0, 'a', 'b', 'b', 'a'), 'together-back')).toBe(false);
  });
  it('starts again after a miss', () => {
    expect(won([...inProjects(0, 'a', 'b'), wrong(0, '10:30'), right(0, '10:31', 'a'), right(0, '10:32', 'b')], 'together-back')).toBe(
      false,
    );
  });
});

describe('Double Start', () => {
  it('needs two projects started on the same day', () => {
    expect(won(inProjects(0, 'a', 'b'), 'together-start')).toBe(true);
    expect(won([...inProjects(0, 'a'), ...inProjects(1, 'a', 'b')], 'together-start')).toBe(false);
  });
});

describe('Full Circle', () => {
  it('needs four right in a row through three projects and back to the first', () => {
    expect(won(inProjects(0, 'a', 'b', 'c', 'a'), 'together-circle')).toBe(true);
    expect(won(inProjects(0, 'a', 'b', 'c', 'b'), 'together-circle')).toBe(false);
    expect(won(inProjects(0, 'a', 'b', 'a', 'c'), 'together-circle')).toBe(false);
  });
  it('starts again after a miss', () => {
    expect(won([...inProjects(0, 'a', 'b'), wrong(0, '10:30'), right(0, '10:31', 'c'), right(0, '10:32', 'a')], 'together-circle')).toBe(
      false,
    );
  });
});

describe('Three Ring Circus', () => {
  it('needs right answers in three projects within one hour', () => {
    expect(won([right(0, '10:00', 'a'), right(0, '10:30', 'b'), right(0, '11:00', 'c')], 'together-three')).toBe(true);
    expect(won([right(0, '10:00', 'a'), right(0, '10:30', 'b'), right(0, '11:01', 'c')], 'together-three')).toBe(false);
  });
});

describe('Fair Share', () => {
  const five = (d: number, project: string, n = 5) => Array.from({ length: n }, (_, i) => right(d, `1${i}:00`, project));
  it('needs 5 right in each of two projects on one day', () => {
    expect(won([...five(0, 'a'), ...five(0, 'b')], 'together-fair')).toBe(true);
    expect(won([...five(0, 'a'), ...five(0, 'b', 4)], 'together-fair')).toBe(false);
    expect(won([...five(0, 'a'), ...five(1, 'b')], 'together-fair')).toBe(false);
  });
});

describe('Clean Sweep', () => {
  it('needs three projects in one day with no miss before them that day', () => {
    expect(won(inProjects(0, 'a', 'b', 'c'), 'together-sweep')).toBe(true);
    expect(won([wrong(0, '09:00'), ...inProjects(0, 'a', 'b', 'c')], 'together-sweep')).toBe(false);
    expect(won([...inProjects(0, 'a', 'b', 'c'), wrong(0, '11:00')], 'together-sweep')).toBe(true);
    expect(won([wrong(0, '09:00'), ...inProjects(1, 'a', 'b', 'c')], 'together-sweep')).toBe(true);
    expect(won(inProjects(0, 'a', 'b'), 'together-sweep')).toBe(false);
  });
});

describe('Homecoming', () => {
  it('needs a project’s first right answer in 30 days or more', () => {
    expect(won([right(0, '10:00', 'a'), right(30, '10:00', 'a')], 'together-home')).toBe(true);
    expect(won([right(0, '10:00', 'a'), right(29, '10:00', 'a')], 'together-home')).toBe(false);
    expect(won([right(0, '10:00', 'a'), right(40, '10:00', 'b')], 'together-home')).toBe(false);
  });
});

describe('Roll Call', () => {
  it('needs every project with a right answer in the last 7 days again today, three at least', () => {
    expect(won([...inProjects(0, 'a', 'b', 'c'), ...inProjects(1, 'a', 'b', 'c')], 'together-roll')).toBe(true);
    expect(won([...inProjects(0, 'a', 'b', 'c'), ...inProjects(7, 'c', 'b', 'a')], 'together-roll')).toBe(true);
    expect(won([...inProjects(0, 'a', 'b', 'c'), ...inProjects(8, 'a', 'b', 'c')], 'together-roll')).toBe(false);
    expect(won([...inProjects(0, 'a', 'b', 'c'), ...inProjects(1, 'a', 'b')], 'together-roll')).toBe(false);
    expect(won([...inProjects(0, 'a', 'b'), ...inProjects(1, 'a', 'b')], 'together-roll')).toBe(false);
  });
});

describe('Comeback Tour', () => {
  it('needs three projects in one day, each its first right answer in 7 days or more', () => {
    expect(won([...inProjects(0, 'a', 'b', 'c'), ...inProjects(7, 'a', 'b', 'c')], 'together-tour')).toBe(true);
    expect(won([...inProjects(0, 'a', 'b', 'c'), ...inProjects(6, 'a', 'b', 'c')], 'together-tour')).toBe(false);
    expect(won([...inProjects(0, 'a', 'b', 'c'), ...inProjects(7, 'a', 'b', 'd')], 'together-tour')).toBe(false);
  });
});

describe('Busy Month', () => {
  const ten = (n: number) => Array.from({ length: n }, (_, i) => right(i, '10:00', `p${i}`));
  it('needs right answers in 10 projects in one calendar month', () => {
    expect(won(ten(10), 'together-month')).toBe(true);
    expect(won([...ten(9), right(27, '10:00', 'p9')], 'together-month')).toBe(false);
  });
});

describe('Twin Week', () => {
  const days = (...list: number[]) => list.flatMap((d) => inProjects(d, 'a', 'b'));
  it('needs two or more projects every day for 7 days in a row', () => {
    expect(won(days(0, 1, 2, 3, 4, 5, 6), 'together-week')).toBe(true);
    expect(won(days(0, 1, 2, 3, 4, 5, 7), 'together-week')).toBe(false);
    expect(won([...days(0, 1, 2, 4, 5, 6), ...inProjects(3, 'a', 'a')], 'together-week')).toBe(false);
  });
});

describe('Plate Spinner', () => {
  const at = (...times: string[]) => times.map((t, i) => right(0, t, `p${i}`));
  it('needs right answers in five projects within one hour', () => {
    expect(won(at('10:00', '10:15', '10:30', '10:45', '11:00'), 'together-five')).toBe(true);
    expect(won(at('10:00', '10:15', '10:30', '10:45', '11:01'), 'together-five')).toBe(false);
    expect(won(at('10:00', '10:15', '10:30', '10:45'), 'together-five')).toBe(false);
  });
});

describe('Long Haul', () => {
  it('needs a right answer in a project a year or more after its first', () => {
    expect(won([right(0, '10:00', 'a'), right(365, '10:00', 'a')], 'together-year')).toBe(true);
    expect(won([right(0, '10:00', 'a'), right(364, '10:00', 'a')], 'together-year')).toBe(false);
    expect(won([right(0, '10:00', 'a'), right(400, '10:00', 'b')], 'together-year')).toBe(false);
  });
});
