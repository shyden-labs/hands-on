import type { Scored } from './types.ts';

/** One day's results, added up for each project and in total. The page runs this too, so it uses nothing from outside. */
export function dayDetail(entries: Scored[]) {
  const sum = (name: string) => ({ name, right: 0, missed: 0, xp: 0, up: 0, down: 0 });
  const start = (name: string) => ({ ...sum(name), pieces: [] as Scored[], languages: [] as string[], topics: [] as string[] });
  const total = {
    ...sum('Total'),
    coderFrom: entries[0]?.coderBefore,
    coderTo: entries.at(-1)?.coderAfter,
    medals: entries.flatMap((e) => e.medals),
  };
  const projects = new Map<string, ReturnType<typeof start>>();
  for (const e of entries) {
    const project = projects.get(e.project) ?? start(e.project);
    projects.set(e.project, project);
    project.pieces.push(e);
    if (e.kind !== 'action') {
      project.languages = [...new Set([...project.languages, ...(e.language ? [e.language] : [])])];
      project.topics = [...new Set([...project.topics, ...(e.topics ?? [])])];
    }
    for (const s of [project, total]) {
      s.xp += e.xp;
      // A step run by hand is neither right nor missed; only its XP counts.
      if (e.kind !== 'action') s[e.ok ? 'right' : 'missed']++;
      if (e.after > e.before) s.up++;
      if (e.after < e.before) s.down++;
    }
  }
  return { projects: [...projects.values()], total };
}
