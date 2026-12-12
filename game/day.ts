import type { Scored } from './types.ts';

interface Sum {
  right: number;
  missed: number;
  xp: number;
  up: number;
  down: number;
}

/** Adds one result to a sum. A step run by hand or a check question is neither right nor missed; only its XP counts. */
export function addResult(to: Sum, e: Scored): void {
  to.xp += e.xp;
  if (e.kind === 'code') to[e.ok ? 'right' : 'missed']++;
  to.up += Number(e.after > e.before);
  to.down += Number(e.after < e.before);
}

/** One day's results, added up for each project and in total. The page runs this too, with addResult and nothing else. */
export function dayDetail(entries: Scored[]) {
  const start = (name: string) => ({ name, right: 0, missed: 0, xp: 0, up: 0, down: 0 });
  const total = {
    ...start('Total'),
    coderFrom: entries[0]?.coderBefore,
    coderTo: entries.at(-1)?.coderAfter,
    medals: entries.flatMap((e) => e.medals),
  };
  for (const e of entries) addResult(total, e);
  const projects = [...new Set(entries.map((e) => e.project))].map((name) => {
    const pieces = entries.filter((e) => e.project === name);
    const coded = pieces.filter((e) => e.kind === 'code');
    const project = {
      ...start(name),
      pieces,
      languages: [...new Set(coded.flatMap((e) => (e.language ? [e.language] : [])))],
      topics: [...new Set(coded.flatMap((e) => e.topics ?? []))],
    };
    for (const e of pieces) addResult(project, e);
    return project;
  });
  return { projects, total };
}
