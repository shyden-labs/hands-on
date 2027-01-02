// Small histories that between them earn every medal but the top collector steps and platinum, which need nearly every
// medal in one history, and coder level 100, which needs about 13,900 right answers in one: those are proven by their
// rule instead (shyden-labs/hands-on#61: one history of 36,243 answers took 554 to 1,027 ms on CI; Shyden ruled "split
// the test", each under 300 ms on CI; and for coder 100, shyden-labs/hands-on#228, "By its rule alone").
import { HIDDEN_PROOF } from '../../../game/hidden.ts';
import { LANGUAGES, TOPICS } from '../../../game/list.ts';
import type { Entry, Medal, Tally } from '../../../game/types.ts';
import { code } from './answers.ts';

const date = (d: number) => new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10);
const pick = <T>(list: readonly T[], i: number): T[] => list.slice(i % list.length, (i % list.length) + 1);

/** Languages a player's GitHub projects can add beyond the first 16 (shyden-labs/hands-on#40), enough for Languages used's
 * top step of 50. */
const SCANNED = [
  ...['C', 'C++', 'C#', 'PHP', 'Dart', 'Scala', 'Elixir', 'Lua', 'R', 'Zig', 'HCL', 'Dockerfile', 'GraphQL', 'Haskell'],
  ...['Clojure', 'Erlang', 'OCaml', 'F#', 'Perl', 'Objective-C', 'Groovy', 'Julia', 'Nim', 'Crystal', 'Elm', 'Svelte'],
  ...['Vue', 'SCSS', 'PowerShell', 'Makefile', 'Nix', 'Solidity', 'Fortran', 'MATLAB'],
];

/** Two years of everyday play: one language and one skill a day, busy days, quiet days, misses, the hidden medals' proof. */
function breadth(): Entry[] {
  const log: Entry[] = [];
  const right = (day: string, time: string, over: Partial<Entry> = {}) =>
    log.push(code({ at: `${day}T${time}`, lines: 12, blanks: 4, ...over }));
  const kept = (d: number): Partial<Entry> => (d % 3 ? { alternative: d % 3 === 1 ? 'mine' : 'claude' } : {});
  for (let d = 0; d < 730; d++) {
    const day = date(d);
    if (d > 480 && (d % 60 < 3 || d % 60 === 30)) continue;
    const n = d === 500 ? 2 : d % 100 === 0 ? 100 : d % 8 === 0 ? 7 : d % 3 === 0 ? 6 : 3;
    for (const [on, time, over, count] of HIDDEN_PROOF) if (on === d) for (let i = 0; i < count; i++) right(day, time, over);
    for (let i = 0; i < n; i++)
      for (const language of pick(LANGUAGES, d))
        right(day, `${String((d * 7 + i) % 24).padStart(2, '0')}:10`, {
          project: `p${d % 110}`,
          language,
          topics: pick(TOPICS, d).map(([id]) => id),
          ...kept(d),
          lines: d === 311 ? 1000 : 12,
        });
    if (d === 5) for (const t of ['00:00', '04:04', '10:10', '11:11', '12:34', '13:37', '15:15', '20:20', '22:22']) right(day, t);
    if (d === 34) for (const language of LANGUAGES) right(day, '08:25', { language });
    if (d === 6) for (const [t] of TOPICS) right(day, '09:00', { topics: [t] });
    log.push(code({ at: `${day}T12:30`, kind: 'action' }));
    if (d > 400 && d % 2 === 0) log.push(code({ at: `${day}T13:00`, ok: false }));
  }
  // The proof that falls after the two years: each answer on its own day, in order of day.
  const later = HIDDEN_PROOF.filter(([on]) => on >= 730).sort((a, b) => a[0] - b[0]);
  for (const [on, time, over, count] of later) for (let i = 0; i < count; i++) right(date(on), time, over);
  return log;
}

/**
 * One answer, a year and more away, then ten years and more of the daily target met every day, then one answer 25 years
 * after the first: the long runs and the anniversaries.
 */
function calendar(): Entry[] {
  const log: Entry[] = [code({ at: `${date(0)}T10:00` })];
  for (let d = 400; d <= 4200; d++) for (let i = 0; i < 3; i++) log.push(code({ at: `${date(d)}T10:0${i}` }));
  log.push(code({ at: '2052-01-01T10:00' }));
  return log;
}

/** The daily target met twice over, 1,000 days running: the doubles, kept apart so neither history is slow (shyden-labs/hands-on#228). */
function doubles(): Entry[] {
  const log: Entry[] = [];
  for (let d = 0; d < 1000; d++) for (let i = 0; i < 6; i++) log.push(code({ at: `${date(d)}T10:0${i}` }));
  return log;
}

/** 10,000 right answers spread evenly over every language and skill, with a fall to difficulty 1 and the climb back. */
function volume(): Entry[] {
  const log: Entry[] = [];
  for (let i = 0; i < 10_000; i++) {
    if (i === 9600) for (let j = 0; j < 60; j++) log.push(code({ at: `${date(96)}T06:00`, ok: false }));
    const k = i % LANGUAGES.length;
    const [language = 'TypeScript'] = pick(LANGUAGES, k);
    log.push(
      code({
        at: `${date(Math.floor(i / 100))}T${String(8 + (i % 10)).padStart(2, '0')}:00`,
        language,
        // Two skills each, so every skill reaches its top step (500) in 10,000 answers (shyden-labs/hands-on#40).
        topics: [...pick(TOPICS, i), ...pick(TOPICS, i + TOPICS.length / 2)].map(([id]) => id),
        lines: 15,
        blanks: 2,
        ...(i < 1000 && { alternative: 'claude' }),
      }),
    );
  }
  return log;
}

/** Every day starts with a miss: weeks met then a day off (a freeze earned, then used), then streaks lost and rebuilt. */
function misses(): Entry[] {
  const log: Entry[] = [];
  let d = 0;
  const day = () => {
    log.push(code({ at: `${date(d)}T08:00`, ok: false }));
    for (let i = 0; i < 3; i++) log.push(code({ at: `${date(d)}T09:0${i}` }));
    for (let i = 0; i < 8; i++) log.push(code({ at: `${date(d)}T20:0${i}`, kind: 'action' }));
    d++;
  };
  for (let round = 0; round < 90; round++) {
    for (let i = 0; i < 7; i++) day();
    d++;
  }
  for (let round = 0; round < 26; round++) {
    d += 3;
    for (let i = 0; i < 7; i++) day();
  }
  return log;
}

/**
 * How the player plays (shyden-labs/hands-on#41): 26 days each busier than the last (a personal best broken on each
 * after the first), then 500 runs of 10 right in a row, each ended by a miss (the top combo reached 500 times), then
 * one day in 30 projects.
 */
function playStyle(): Entry[] {
  const log: Entry[] = [];
  for (let d = 0; d < 26; d++) for (let i = 0; i <= d; i++) log.push(code({ at: `${date(d)}T10:${String(i).padStart(2, '0')}` }));
  for (let run = 0; run < 500; run++) {
    const at = `${date(30 + Math.floor(run / 20))}T${String(run % 20).padStart(2, '0')}:`;
    for (let i = 0; i < 10; i++) log.push(code({ at: `${at}${String(i).padStart(2, '0')}` }));
    log.push(code({ at: `${at}30`, ok: false }));
  }
  // A day in 30 projects: the top of projects in one day and in one week (shyden-labs/hands-on#40).
  for (let p = 0; p < 30; p++) log.push(code({ at: `${date(60)}T10:${String(p).padStart(2, '0')}`, project: `busy${p}` }));
  // A day of 50 switches between two projects, then 500 days in two projects each (shyden-labs/hands-on#55).
  for (let i = 0; i <= 50; i++)
    log.push(code({ at: `${date(61)}T${String(Math.floor(i / 6)).padStart(2, '0')}:${String(i % 6)}0`, project: `sw${i % 2}` }));
  for (let d = 62; d < 562; d++) for (const project of ['left', 'right']) log.push(code({ at: `${date(d)}T10:00`, project }));
  return log;
}

/**
 * The surprises (shyden-labs/hands-on#42). It starts before combos, so XP is exact: 119 steps by hand at 5 XP pass 505 to
 * 595, then three pieces at each difficulty to 49 (36,750 XP), 125 at 50 (62,500) and 31 steps land on 100,000. After
 * that, every skill in one language, then 500 days with one-line answers 12 hours apart, one at 07:07 on a 7th.
 */
function surprises(): Entry[] {
  const start = { at: '2026-12-01T10:00' };
  const log: Entry[] = [];
  const add = (n: number, over: Partial<Entry>) => {
    for (let i = 0; i < n; i++) log.push(code({ ...start, ...over }));
  };
  add(119, { kind: 'action' });
  add(49 * 3 + 125, {});
  add(31, { kind: 'action' });
  for (const [topic] of TOPICS) add(1, { topics: [topic] });
  for (const mode of ['auto', 'partial', 'full'] as const) add(1, { mode });
  for (let d = 0; d < 500; d++) for (const time of ['07:07', '19:07']) log.push(code({ at: `${date(d)}T${time}`, lines: 1 }));
  return log;
}

/** 500 days, each played once in each hands-on mode (shyden-labs/hands-on#41). */
/**
 * Projects side by side (shyden-labs/hands-on#55): five projects in one morning hour and a sixth to tenth two days later,
 * two projects every day for a week, three back after a fortnight, one back after a month and one after a year.
 */
function together(): Entry[] {
  const log: Entry[] = [];
  const right = (d: number, time: string, project: string) => log.push(code({ at: `${date(d)}T${time}`, project }));
  for (const [time, project] of [
    ['09:00', 'a'],
    ['09:03', 'b'],
    ['09:30', 'c'],
    ['09:40', 'd'],
    ['09:50', 'e'],
    ['10:00', 'a'],
    ['10:01', 'b'],
    ['10:02', 'a'],
    ['10:03', 'b'],
    ['10:10', 'a'],
    ['10:11', 'b'],
    ['10:12', 'c'],
    ['10:13', 'a'],
    ['10:20', 'b'],
    ['18:00', 'c'],
  ] as const)
    right(0, time, project);
  for (const project of ['a', 'b', 'c', 'd', 'e']) right(1, '10:00', project);
  for (const project of ['f', 'g', 'h', 'i', 'j']) right(2, '10:00', project);
  for (let d = 2; d < 7; d++) for (const project of ['a', 'b']) right(d, '11:00', project);
  for (const project of ['c', 'd', 'e']) right(20, '10:00', project);
  right(40, '10:00', 'f');
  right(400, '10:00', 'a');
  return log;
}

/** One day with a right answer in each of 50 languages: the first 16 and 34 a player's projects can add. */
function scanned(): Entry[] {
  return [...LANGUAGES, ...SCANNED].map((language, i) =>
    code({ at: `${date(0)}T${String(8 + Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`, language }),
  );
}

function modes(): Entry[] {
  const log: Entry[] = [];
  for (let d = 0; d < 500; d++) for (const mode of ['partial', 'full'] as const) log.push(code({ at: `${date(d)}T10:00`, mode }));
  return log;
}

type Share = (medal: Medal) => boolean;
const tallies =
  (...names: (keyof Tally)[]): Share =>
  (medal) =>
    names.includes(medal.tally);
const either =
  (...shares: Share[]): Share =>
  (medal) =>
    shares.some((share) => share(medal));
const ids =
  (...names: string[]): Share =>
  (medal) =>
    names.includes(medal.id);

/**
 * The top steps of the medals-won ladder and platinum (too many medals for one small history), and coder level 100 (too
 * many right answers for one).
 */
export const BY_RULE: Share = (medal) =>
  (medal.tally === 'unlocked' && medal.goal > 1400) || medal.tally === 'coreUnlocked' || (medal.tally === 'coder' && medal.goal >= 100);

/** Each history, and the medals it must earn. */
export const HISTORIES: Record<string, { build: () => Entry[]; share: Share }> = {
  breadth: {
    build: breadth,
    share: either(
      tallies(
        'alternatives',
        'bestDay',
        'langDay',
        'mornings',
        'perfectDay',
        'skillMix',
        'skills',
        'dates',
        'friday13',
        'months',
        'perDay',
        'perMonth',
        'seasons',
        'bestLevel',
        'bestRun',
        'cleared',
        'firstHigh',
        'xp',
        'weekdays',
        'badges',
        'biggest',
        'clock',
        'hours',
        'keptMine',
        'solid',
        'projects',
        'times',
      ),
      (medal) => medal.tally === 'unlocked' && !BY_RULE(medal),
      (medal) => medal.tally === 'found' && !['hidden-17', 'hidden-26', 'hidden-23', 'hidden-24'].includes(medal.id),
      (medal) => medal.tally === 'mastered' && medal.id !== 'mastery-reclaim',
    ),
  },
  calendar: {
    build: calendar,
    share: (medal) =>
      either(
        tallies(
          'active',
          'coder',
          'days',
          'flawless',
          'fullMonths',
          'keptGoing',
          'longestBreak',
          'metronome',
          'monthRun',
          'noFreeze',
          'streak',
          'weekRun',
          'weekends',
          'weeks',
          'years',
        ),
        ids('hidden-17', 'hidden-26'),
      )(medal) && !BY_RULE(medal),
  },
  doubles: { build: doubles, share: tallies('doubles') },
  volume: {
    build: volume,
    share: either(tallies('wins', 'blanks', 'keptClaude', 'language', 'lines', 'topic'), ids('hidden-23', 'hidden-24', 'mastery-reclaim')),
  },
  surprises: {
    build: surprises,
    share: tallies('marathons', 'tiny', 'oneLanguage', 'roundest', 'palindromes', 'modes', 'luckySevens'),
  },
  modes: { build: modes, share: tallies('partialDays', 'fullDays') },
  scanned: { build: scanned, share: tallies('languages') },
  playStyle: {
    build: playStyle,
    share: tallies('topCombos', 'bests', 'projDay', 'projWeek', 'multiDays', 'switches'),
  },
  together: { build: together, share: tallies('together') },
  misses: {
    build: misses,
    share: tallies('actions', 'again', 'comebacks', 'freezesEarned', 'freezesUsed', 'misses'),
  },
};
