// The hands-on game's rules: levels, XP and achievements, all worked out from log.json.
// Shyden's rules, 2026-12-11: there are two levels. The difficulty (1 to 50) goes up after a few right answers
// at it and down one after a miss. The coder level comes from XP, never drops and never ends, and each one takes
// longer than the last. XP is only for successes, and a different answer that works is a success.

import { BADGES } from './badges.ts';
import { HIDDEN, holds, type Facts } from './hidden.ts';
import { HOURS, LANGUAGES, medalsFor, ROUND } from './list.ts';
import { STAGES } from './stages.ts';
import type { Entry, Medal, Scored, Tally } from './types.ts';

export { STAGES };
export const LEVELS = STAGES.flatMap(([stage, about, steps], s) =>
  steps.map((step, i) => ({ n: s * 5 + i + 1, stage, about, what: `${stage}: ${step}`, step })),
);
export const TOP = LEVELS.length;

/** The medals that each unlock one badge. */
const UNLOCKS = new Set(BADGES.map((b) => b.needs));
/** Right answers needed at a difficulty before moving up. */
export const TO_MOVE_UP = 3;
const STEPS_PER_STAGE = 5;
/** From difficulty 26 only a function's first line and a description are shown. */
const HIGH = 26;
/** Minutes between a marathon day's first right answer and a later one. */
const MARATHON = 12 * 60;

const TITLES = ['Spark', 'Ember', 'Lantern', 'Beacon', 'Comet', 'Moon', 'Planet', 'Star', 'Nova', 'Constellation', 'Galaxy', 'Universe'];
const coderStart = (n: number) => (25 * (n - 1) * n * (n + 1)) / 3;
/** The coder level XP buys: 50 XP to reach level 2, then 150 more, 300 more, 500 more, and so on for ever. */
export function coderAt(xp: number) {
  let n = 1;
  while (coderStart(n + 1) <= xp) n++;
  return { n, title: String(TITLES[Math.min(TITLES.length - 1, Math.floor((n - 1) / 3))]), from: coderStart(n), next: coderStart(n + 1) };
}

/** A day counts once this many answers are right. */
export const DAY_TARGET = 3;
/** Right answers in a row add 2% XP each, up to 20%, counting from this moment. */
const COMBO_FROM = '2026-12-11T15:30';
export const dayNumber = (date: string): number => Date.parse(`${date.slice(0, 10)}T00:00Z`) / 86_400_000;
/** The weekday of a day number, Sunday 0: day 0, 1 January 1970, was a Thursday. */
const weekdayOf = (n: number): number => (((n + 4) % 7) + 7) % 7;

/** Right answers on each day, and suspended days with why: both by day number. */
export type Days = Record<number, number>;
export type Held = Record<number, string>;
/** A streak as worked out up to a day: see `streakOf`. */
export interface Streak {
  run: number;
  best: number;
  freezes: number;
  earned: number;
  used: number;
  broken: number;
  frozen: number[];
  held: number[];
}

/**
 * The streak on a given day, from the right answers on each day (both as day numbers). Every 7 days in a row earn
 * a freeze, at most 2 are held, and a missed day uses one. A day in `held` is suspended (the AI could not be used): it is
 * passed over, costing nothing, unless enough right answers were found on it. Today cannot break it until it is over.
 * The page runs this same function, so a streak that has ended shows as ended: it must use nothing from outside.
 * `carry` goes on from an earlier result instead of walking every day again: `from` is the day after the one it was for,
 * whose days must not have changed since.
 */
export function streakOf(days: Days, today: number, target = 3, held: Held = {}, carry?: { s: Streak; from: number }) {
  const s = carry?.s ?? { run: 0, best: 0, freezes: 0, earned: 0, used: 0, broken: 0, frozen: [] as number[], held: [] as number[] };
  const first = carry?.from ?? Math.min(today + 1, ...Object.keys(days).map(Number));
  for (let d = first; d <= today; d++) {
    if ((days[d] ?? 0) >= target) {
      s.run++;
      s.best = Math.max(s.best, s.run);
      if (s.run % 7 === 0 && s.freezes < 2) {
        s.freezes++;
        s.earned++;
      }
    } else if (held[d]) {
      s.held.push(d);
    } else if (d < today && s.run) {
      if (s.freezes) {
        s.freezes--;
        s.used++;
        s.frozen.push(d);
      } else {
        s.run = 0;
        s.broken++;
      }
    }
  }
  return s;
}
/** The suspended days, plus every day from `built` up to yesterday: nobody has checked those yet. */
export function heldUntilChecked(held: Held, built: number, today: number): Held {
  const all = { ...held };
  for (let d = built; d < today; d++) all[d] ??= 'waiting';
  return all;
}

/** The extra XP, in percent, that a combo adds to the next right answer. */
const comboBonus = (combo: number) => Math.min(combo, 10) * 2;
const add = (counts: Record<string, number>, key: string | number) => (counts[key] = (counts[key] ?? 0) + 1);

/** A rising card's steps, won in turn, or one other medal on its own; `next` is the first step still to win. */
interface Group {
  steps: Medal[];
  next: number;
}
/**
 * Every medal still to win, by the tally it reads, in the list's order: each rising card as one group whose steps are
 * won in turn, and every other medal as a group of its own. Looking only at each group's next step, and only once its
 * tally has changed, keeps working out the medals quick.
 */
function lockedGroups(medals: readonly Medal[]): { tally: keyof Tally; key: string | undefined; groups: Group[] }[] {
  // A medal naming a key of its tally is grouped with that key alone, so only that key's count is watched for it.
  const byTally = new Map<string, { tally: keyof Tally; key: string | undefined; groups: Group[] }>();
  let last: Group | undefined;
  for (const medal of medals) {
    if (medal.rising && last?.steps[0]?.rising && last.steps[0].card === medal.card) {
      last.steps.push(medal);
      continue;
    }
    last = { steps: [medal], next: 0 };
    const id = medal.key === undefined ? medal.tally : `${medal.tally}:${medal.key}`;
    const watched = byTally.get(id) ?? { tally: medal.tally, key: medal.key, groups: [] };
    watched.groups.push(last);
    byTally.set(id, watched);
  }
  return [...byTally.values()];
}
/** The tallies that count how often each of their keys was seen. */
type RecordTally = 'language' | 'topic' | 'perMonth' | 'perDay';
/** The mark of a tally not looked at yet. */
const UNSEEN = Symbol('unseen');

/**
 * Everything the page shows, from the log, oldest entry first. `languages` are the ones the player's projects use
 * (languages.json), each with its own card; without a scan, the built-in ones.
 */
export function progress(log: Entry[], held: Held = {}, languages: readonly string[] = LANGUAGES) {
  const medals = medalsFor(languages);
  /** Each medal's place in the list, to put medals won together back in the list's order. */
  const place = new Map(medals.map((a, i) => [a, i]));
  /** Each day's number, worked out once, as a log holds many answers a day. */
  const dayNumbers = new Map<string, number>();
  const dayNo = (day: string): number => {
    const known = dayNumbers.get(day);
    if (known !== undefined) return known;
    const n = dayNumber(day);
    dayNumbers.set(day, n);
    return n;
  };
  const m: Tally = {
    wins: 0,
    xp: 0,
    coder: 1,
    bestLevel: 1,
    run: 0,
    bestRun: 0,
    days: 0,
    bestDay: 0,
    streak: 0,
    active: 0,
    weeks: 0,
    fullMonths: 0,
    doubles: 0,
    flawless: 0,
    freezesEarned: 0,
    freezesUsed: 0,
    again: 0,
    biggest: 0,
    skills: 0,
    weekends: 0,
    unlocked: 0,
    coreUnlocked: 0,
    badges: 0,
    skillMix: 0,
    langDay: 0,
    mornings: 0,
    clock: 0,
    lines: 0,
    blanks: 0,
    comebacks: 0,
    misses: 0,
    alternatives: 0,
    keptMine: 0,
    keptClaude: 0,
    topCombos: 0,
    partialDays: 0,
    fullDays: 0,
    marathons: 0,
    metronome: 0,
    tiny: 0,
    oneLanguage: 0,
    roundest: 0,
    palindromes: 0,
    modes: new Set(),
    luckySevens: false,
    bests: 0,
    projDay: 0,
    projWeek: 0,
    multiDays: 0,
    switches: 0,
    keptGoing: 0,
    solid: 0,
    actions: 0,
    languages: 0,
    projects: 0,
    perfectDay: 0,
    firstHigh: 0,
    cleared: 0,
    mastered: new Set(),
    together: new Set(),
    weekRun: 0,
    monthRun: 0,
    noFreeze: 0,
    years: 0,
    seasons: new Set(),
    longestBreak: 0,
    language: {},
    topic: {},
    perMonth: {},
    perDay: {},
    hours: new Set(),
    weekdays: new Set(),
    months: new Set(),
    dates: new Set(),
    times: new Set(),
    found: new Set(),
    friday13: false,
  };
  // Each record tally's total, kept as it grows: a record only grows by one at a time, so its total changes whenever it
  // does, and summing it again for every look cost about an eighth of the time (shyden-labs/hands-on#228).
  const totals: Record<RecordTally, number> = { language: 0, topic: 0, perMonth: 0, perDay: 0 };
  // The keys counted since the medals were last looked at, as `tally:key`: a medal naming its key is looked at again only
  // when that key is counted (shyden-labs/hands-on#228).
  const touched = new Set<string>();
  /** Counts one more of the key in a record tally. Returns whether the key is new to it. */
  const count = (tally: RecordTally, key: string | number): boolean => {
    totals[tally]++;
    touched.add(`${tally}:${key}`);
    return add(m[tally], key) === 1;
  };
  /** A mark that changes whenever a tally does: sets and records only grow, so a set's size and a record's total do. */
  const markOf = (tally: keyof Tally): unknown => {
    const value = m[tally];
    if (value instanceof Set) return value.size;
    return typeof value === 'object' ? totals[tally as RecordTally] : value;
  };
  const projects = new Set<string>();
  const clock = new Set<number>();
  const days: Days = {};
  const on = new Map<string, string>();
  // Only what has not been won yet is looked at again: on a rising card, only its lowest step still locked.
  // With each tally, its mark when its medals were last looked at. The medals naming a key are kept by that key instead.
  const watched = lockedGroups(medals);
  let locked = watched
    .filter((w) => w.key === undefined)
    .map((w): { tally: keyof Tally; groups: Group[]; mark: unknown } => ({ tally: w.tally, groups: w.groups, mark: UNSEEN }));
  const keyed = new Map<string, Group[]>(watched.flatMap((w) => (w.key === undefined ? [] : [[`${w.tally}:${w.key}`, w.groups] as const])));
  let secret = HIDDEN;
  let level = 1;
  let here = 0;
  let combo = 0;
  let lastDay = '';
  let today = 0;
  // The best day before today began, and the day a best was last broken, for the personal-best medals.
  let bestBefore = 0;
  // The projects with a right answer today and this week, and the Monday this week began on.
  let projectsToday = new Set<string>();
  let projectsThisWeek = new Set<string>();
  let weekOf = Number.NaN;
  // Today's last project and switches between projects, and each project's days and right answers.
  let lastProject: string | undefined;
  let switchesToday = 0;
  let twoToday = false;
  const projectDays = new Map<string, { last: string; n: number }>();
  const projectWins = new Map<string, number>();
  // For the projects side by side card (shyden-labs/hands-on#55): each project's first day and its latest right answer in
  // minutes, kept only for the last hour; the last four projects right in a row; and, for the day in hand, each
  // project's right answers, the projects right before noon, how many projects are new, back after a week or at 5 right,
  // and the projects due back. Then this month's projects and the run of days in two or more projects.
  const projectFirst = new Map<string, number>();
  const lastHour = new Map<string, number>();
  let row: string[] = [];
  let sideDay = Number.NaN;
  let winsIn = new Map<string, number>();
  let morning = new Set<string>();
  let newToday = 0;
  let backToday = 0;
  let fiveToday = 0;
  let due = new Set<string>();
  let monthOf = '';
  let monthProjects = new Set<string>();
  let twinDay = Number.NaN;
  let twinRun = 0;
  let beatOn = '';
  let missed = false;
  let missDay = '';
  let mixToday = new Set<string>();
  let langToday = new Set<string | undefined>();
  // Facts the hidden medals may ask about, whether or not any does.
  let missRun = 0;
  let prev: number | undefined;
  let lastAlt = '';
  let first = '';
  let entryDay = '';
  let partialDay = '';
  let fullDay = '';
  // For the surprises (shyden-labs/hands-on#42): the minute of today's first right answer and whether today is a marathon
  // yet, the run of days with the same number right, and the skills right in each language.
  let firstMinute = 0;
  let marathonToday = false;
  let sameRun = 0;
  const skillsIn = new Map<string | undefined, Set<string>>();
  let moved = new Set<number>();
  // Today's earliest and latest hour with a right answer, kept as they come rather than found again for every answer.
  let earliestToday = Infinity;
  let latestToday = -Infinity;
  let missesToday = 0;
  const recent: (string | undefined)[] = [];
  // For the mastery medals: whether the stage in hand was entered at its first difficulty and on which day ('' if not),
  // whether it has gone without a miss since, which difficulties a miss took today and which stage starts one ever took.
  let enteredDay: string | undefined;
  let clean = true;
  let lostToday = new Set<number>();
  const lostStages = new Set<number>();
  let topRun = 0;
  // For the time medals: the last perfect week's Sunday and month, how long each run of them is, and where the stretch
  // of the streak with no freeze began.
  let lastWeek = 0;
  let weekRun = 0;
  let lastMonth = 0;
  let monthRun = 0;
  let seen = { used: 0, broken: 0 };
  let unfrozenFrom = 0;
  let firstDay = '';
  let highRun = 0;
  const lineCounts: Record<string, number> = {};

  /** Moves the difficulty up after enough right answers at it. `up` marks a piece from the first rules, when one was enough. */
  const climb = (e: Entry, day: string) => {
    const from = level;
    if (level < TOP && (++here === TO_MOVE_UP || e.up)) {
      level++;
      here = 0;
    }
    m.bestLevel = Math.max(m.bestLevel, level);
    if (level > from) arrive(day);
    // The last stage has no difficulty past it: three right in a row at the top clear it.
    topRun = from === TOP ? topRun + 1 : 0;
    if (topRun === TO_MOVE_UP) clearStage(STAGES.length, day);
  };

  /** Counts reaching a difficulty by climbing to it. */
  const arrive = (day: string) => {
    if (lostToday.has(level)) m.mastered.add('mastery-back');
    if (level % STEPS_PER_STAGE !== 1) return;
    if (lostStages.has(level)) m.mastered.add('mastery-reclaim');
    clearStage((level - 1) / STEPS_PER_STAGE, day);
    enteredDay = day;
    clean = true;
  };

  /** Counts a stage cleared, and how well it went. */
  const clearStage = (stage: number, day: string) => {
    m.cleared = Math.max(m.cleared, stage);
    if (clean) m.mastered.add('mastery-clean');
    if (enteredDay === day) m.mastered.add('mastery-sprint');
  };

  /** Counts how well one right answer went, at the difficulty it was set at. */
  const countMastery = (e: Entry) => {
    if (level < HIGH) return;
    m.firstHigh += Number(!missed && !e.given);
    m.tiny += Number(e.lines === 1 && !e.given);
    if (++highRun === 10) m.mastered.add('mastery-unshaken');
  };

  /** Counts what one right answer was made of. */
  const countAnswer = (e: Entry) => {
    const { lines = 0, blanks = 0, topics = [] } = e;
    m.wins++;
    m.run++;
    m.bestRun = Math.max(m.bestRun, m.run);
    m.comebacks += Number(missed);
    missed = false;
    m.lines += lines;
    m.blanks += blanks;
    m.biggest = Math.max(m.biggest, lines);
    m.languages += Number(count('language', String(e.language)));
    projects.add(e.project);
    m.projects = projects.size;
    for (const t of topics) m.skills += Number(count('topic', t));
    const skills = skillsIn.get(e.language) ?? new Set();
    skillsIn.set(e.language, skills);
    for (const t of topics) skills.add(t);
    m.oneLanguage = Math.max(m.oneLanguage, skills.size);
    m.alternatives += Number(Boolean(e.alternative));
    m.keptMine += Number(e.alternative === 'mine');
    m.keptClaude += Number(e.alternative === 'claude');
  };

  /** Starts a day's counts at its first right answer. */
  const startDay = (day: string, facts: Facts) => {
    if (day === lastDay) return;
    bestBefore = m.bestDay;
    projectsToday = new Set();
    lastProject = undefined;
    switchesToday = 0;
    twoToday = false;
    const date = new Date(`${day}T00:00Z`);
    m.days++;
    mixToday = new Set();
    langToday = new Set();
    count('perMonth', date.getUTCMonth());
    count('perDay', date.getUTCDay());
    firstDay ||= day;
    const past = day.slice(5) < firstDay.slice(5) ? 1 : 0;
    m.years = Math.max(m.years, Number(day.slice(0, 4)) - Number(firstDay.slice(0, 4)) - past);
    m.seasons.add(Math.floor(((date.getUTCMonth() + 1) % 12) / 3));
    marathonToday = false;
    if (lastDay) {
      // The day before this one is over, so its number of right answers is final.
      const over = dayNo(lastDay);
      sameRun = days[over] === days[over - 1] ? sameRun + 1 : 1;
      m.metronome = Math.max(m.metronome, sameRun);
      m.longestBreak = Math.max(m.longestBreak, dayNo(day) - dayNo(lastDay) - 1);
      facts['gap'] = dayNo(day) - dayNo(lastDay);
      facts['dayBefore'] = days[dayNo(lastDay)];
    }
    today = 0;
    lastDay = day;
  };

  /** Counts what one right answer in a project adds to the many-projects medals (shyden-labs/hands-on#55). */
  const countProject = (project: string, day: string) => {
    // A day counts once, when its second project comes.
    if (projectsToday.size === 2 && !twoToday) {
      twoToday = true;
      m.multiDays++;
    }
    if (lastProject !== undefined && lastProject !== project) m.switches = Math.max(m.switches, ++switchesToday);
    lastProject = project;
    const was = projectDays.get(project) ?? { last: '', n: 0 };
    const kept = was.last === day ? was : { last: day, n: was.n + 1 };
    projectDays.set(project, kept);
    m.keptGoing = Math.max(m.keptGoing, kept.n);
    const wins = (projectWins.get(project) ?? 0) + 1;
    projectWins.set(project, wins);
    m.solid += Number(wins === 10);
  };

  /** Starts the day in hand for the projects side by side card: the projects with a right answer in the last 7 days are due. */
  const startSideBySide = (n: number) => {
    sideDay = n;
    winsIn = new Map();
    morning = new Set();
    newToday = 0;
    backToday = 0;
    fiveToday = 0;
    due = new Set();
    for (const [project, { last }] of projectDays) if (dayNo(last) >= n - 7) due.add(project);
  };

  /** Counts the projects right within the last hour, and whether another was right within the last 5 minutes. */
  const countLastHour = (project: string, at: number) => {
    lastHour.set(project, at);
    let inHour = 0;
    let quick = false;
    for (const [other, t] of lastHour) {
      if (at - t > 60) lastHour.delete(other);
      else inHour++;
      quick ||= other !== project && at - t <= 5;
    }
    if (quick) m.together.add('together-quick');
    if (inHour >= 3) m.together.add('together-three');
    if (inHour >= 5) m.together.add('together-five');
  };

  /** Counts what one right answer in a project adds to the projects side by side card, before its project's days move on. */
  const countSideBySide = (project: string, day: string, n: number, hour: number, minute: number) => {
    const won = m.together;
    if (n !== sideDay) startSideBySide(n);
    const last = projectDays.get(project)?.last;
    const gap = last === undefined ? 0 : n - dayNo(last);
    if (gap >= 30) won.add('together-home');
    if (gap >= 7 && ++backToday === 3) won.add('together-tour');
    if (last === undefined && ++newToday === 2) won.add('together-start');
    const wins = (winsIn.get(project) ?? 0) + 1;
    winsIn.set(project, wins);
    if (wins === 5 && ++fiveToday === 2) won.add('together-fair');
    if (hour < 12) morning.add(project);
    else if (hour >= 18 && (morning.size > 1 || (morning.size === 1 && !morning.has(project)))) won.add('together-shifts');
    countLastHour(project, n * 1440 + hour * 60 + minute);
    row = [...row.slice(-3), project];
    const [w, x, y, z] = row;
    if (row.length === 4 && w === y && x === z && w !== x) won.add('together-back');
    if (row.length === 4 && w === z && new Set(row).size === 3) won.add('together-circle');
    if (projectsToday.size >= 3 && missesToday === 0) won.add('together-sweep');
    if (due.size >= 3 && [...due].every((p) => projectsToday.has(p))) won.add('together-roll');
    const month = day.slice(0, 7);
    if (month !== monthOf) {
      monthOf = month;
      monthProjects = new Set();
    }
    monthProjects.add(project);
    if (monthProjects.size >= 10) won.add('together-month');
    if (projectsToday.size >= 2 && twinDay !== n) {
      twinRun = twinDay === n - 1 ? twinRun + 1 : 1;
      twinDay = n;
      if (twinRun >= 7) won.add('together-week');
    }
    const first = projectFirst.get(project) ?? n;
    projectFirst.set(project, first);
    if (n - first >= 365) won.add('together-year');
  };

  /** Counts when one right answer came. */
  const countWhen = (e: Entry, day: string) => {
    const hour = Number(e.at.slice(11, 13));
    const n = dayNo(day);
    const weekday = weekdayOf(n);
    m.bestDay = Math.max(m.bestDay, ++today);
    const monday = n - ((weekday + 6) % 7);
    if (monday !== weekOf) {
      weekOf = monday;
      projectsThisWeek = new Set();
    }
    projectsToday.add(e.project);
    projectsThisWeek.add(e.project);
    countSideBySide(e.project, day, n, hour, Number(e.at.slice(14, 16)));
    countProject(e.project, day);
    m.projDay = Math.max(m.projDay, projectsToday.size);
    m.projWeek = Math.max(m.projWeek, projectsThisWeek.size);
    if (bestBefore > 0 && today > bestBefore && beatOn !== day) {
      m.bests++;
      beatOn = day;
    }
    days[n] = today;
    langToday.add(e.language);
    m.langDay = Math.max(m.langDay, langToday.size);
    for (const t of e.topics ?? []) mixToday.add(t);
    m.skillMix = Math.max(m.skillMix, mixToday.size);
    m.mornings += Number(hour < 9);
    const minute = hour * 60 + Number(e.at.slice(14, 16));
    if (today === 1) firstMinute = minute;
    if (!marathonToday && minute - firstMinute >= MARATHON) {
      marathonToday = true;
      m.marathons++;
    }
    m.luckySevens ||= day.endsWith('-07') && e.at.slice(11, 16) === '07:07';
    earliestToday = Math.min(earliestToday, hour);
    latestToday = Math.max(latestToday, hour);
    clock.add(hour);
    m.clock = clock.size;
    m.times.add(e.at.slice(11, 16));
    for (const [id, , , within] of HOURS) if (within(hour)) m.hours.add(id);
    m.weekdays.add(weekday);
    m.months.add(Number(day.slice(5, 7)) - 1);
    m.dates.add(day.slice(5));
    m.friday13 ||= weekday === 5 && day.endsWith('-13');
    m.weekends += Number(today === 1 && weekday === 0 && Boolean(days[n - 1]));
  };

  /** Gathers the facts of one right answer that the hidden medals may ask about. */
  const gather = (e: Entry, day: string, facts: Facts) => {
    const minute = dayNo(day) * 1440 + Number(e.at.slice(11, 13)) * 60 + Number(e.at.slice(14, 16));
    const sameLines = add(lineCounts, String(e.lines));
    first ||= day;
    recent.push(e.language);
    if (recent.length > 10) recent.shift();
    /** How many languages the last k answers were in, counted without building a set for each answer. */
    const mix = (k: number) => {
      if (recent.length < k) return undefined;
      let distinct = 0;
      for (let i = recent.length - k; i < recent.length; i++) distinct += Number(recent.indexOf(recent[i], recent.length - k) === i);
      return distinct;
    };
    // Written one by one, as building an object to copy them from cost more than the writes (shyden-labs/hands-on#228).
    facts['clock'] = e.at.slice(11, 16);
    facts['hour'] = Number(e.at.slice(11, 13));
    facts['weekday'] = weekdayOf(dayNo(day));
    facts['date'] = day.slice(5);
    facts['today'] = today;
    facts['missesToday'] = missesToday;
    facts['missRun'] = missRun;
    facts['run'] = m.run;
    facts['wins'] = m.wins;
    facts['lines'] = e.lines;
    facts['sameLines'] = sameLines;
    facts['blanks'] = e.blanks;
    facts['topics'] = e.topics?.length;
    facts['mix5'] = mix(5);
    facts['mix10'] = mix(10);
    facts['earliest'] = earliestToday;
    facts['latest'] = latestToday;
    facts['sinceLast'] = prev === undefined ? undefined : minute - prev;
    facts['kept'] = e.alternative && `${lastAlt} ${e.alternative}`;
    facts['years'] = day.slice(5) === first.slice(5) ? Number(day.slice(0, 4)) - Number(first.slice(0, 4)) : undefined;
    lastAlt = e.alternative ?? lastAlt;
    prev = minute;
    missRun = 0;
  };

  let carry: { s: Streak; from: number } | undefined;
  /** Counts a day whose target has just been met. */
  const meetTarget = (day: string) => {
    const date = new Date(`${day}T00:00Z`);
    const n = dayNo(day);
    const dom = date.getUTCDate();
    const hit = (d: number) => (days[d] ?? 0) >= DAY_TARGET;
    const allHit = (length: number) => Array.from({ length }, (_, k) => n - k).every(hit);
    const tomorrow = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), dom + 1));
    m.active++;
    m.flawless += Number(missDay !== day);
    if (date.getUTCDay() === 0 && allHit(7)) {
      m.weeks++;
      weekRun = lastWeek === n - 7 ? weekRun + 1 : 1;
      lastWeek = n;
      m.weekRun = Math.max(m.weekRun, weekRun);
    }
    if (tomorrow.getUTCDate() === 1 && allHit(dom)) {
      const month = date.getUTCFullYear() * 12 + date.getUTCMonth();
      m.fullMonths++;
      monthRun = lastMonth === month - 1 ? monthRun + 1 : 1;
      lastMonth = month;
      m.monthRun = Math.max(m.monthRun, monthRun);
    }
    // Days are met in order, so each goes on from the last; a log out of order is worked out afresh.
    const st = streakOf(days, n, DAY_TARGET, held, carry && n >= carry.from ? carry : undefined);
    carry = { s: st, from: n + 1 };
    m.streak = Math.max(m.streak, st.run);
    // A freeze used or a streak lost since the last day met starts the stretch with no freeze again, from today.
    if (st.used > seen.used || st.broken > seen.broken) unfrozenFrom = st.run - 1;
    seen = { used: st.used, broken: st.broken };
    m.noFreeze = Math.max(m.noFreeze, st.run - unfrozenFrom);
    m.freezesEarned = st.earned;
    m.freezesUsed = st.used;
    m.again += Number(st.broken > 0 && st.run === 7);
  };

  /** Counts a right answer. Returns whether it is the one that makes the day count. */
  const win = (e: Entry, day: string, facts: Facts): boolean => {
    countMastery(e);
    climb(e, day);
    countAnswer(e);
    startDay(day, facts);
    countWhen(e, day);
    m.perfectDay = Math.max(m.perfectDay, missesToday ? 0 : today);
    gather(e, day, facts);
    m.doubles += Number(today === DAY_TARGET * 2);
    if (today === DAY_TARGET) meetTarget(day);
    return today === DAY_TARGET;
  };

  /** Counts a wrong answer. */
  const miss = (day: string) => {
    const from = level;
    level = Math.max(1, level - 1);
    if (level < from) lostToday.add(from);
    if (level < from && from % STEPS_PER_STAGE === 1) {
      lostStages.add(from);
      enteredDay = '';
    }
    clean = false;
    topRun = 0;
    highRun = 0;
    here = 0;
    m.misses++;
    m.run = 0;
    row = [];
    missed = true;
    missDay = day;
    missRun++;
    missesToday++;
  };

  /** The XP one entry earns. A combo adds to it, and only ever to an answer that was not shown. */
  const earn = (e: Entry): number => {
    if (e.kind === 'action') return e.ok ? 5 : 0;
    // A tenth of a right piece at this difficulty: a small bonus, and nothing lost when wrong.
    if (e.kind === 'check') return e.ok ? level : 0;
    const counts = e.at >= COMBO_FROM;
    const bonus = counts && !e.given ? comboBonus(combo) : 0;
    const base = e.given ? 1 : 10;
    const was = combo;
    if (counts) combo = e.ok ? combo + Number(!e.given) : 0;
    // The top combo is 10 in a row, where the bonus stops growing: a run counts once, when it gets there.
    if (was < 10 && combo === 10) m.topCombos++;
    return e.ok ? Math.round(base * level * (1 + bonus / 100)) : 0;
  };

  /** Counts an XP total just reached when it is a round number, or reads the same both ways. */
  const countTotal = (total: number) => {
    if (total < 100) return;
    for (const size of ROUND) if (total % size === 0) m.roundest = Math.max(m.roundest, size);
    const digits = String(total);
    m.palindromes += Number(digits === Array.from(digits).reverse().join(''));
  };

  /** Counts a day once for each hands-on mode something was right in. The log is in order, so the last day is enough. */
  const countMode = ({ mode }: Entry, day: string) => {
    if (mode) m.modes.add(mode);
    if (mode === 'partial' && partialDay !== day) {
      partialDay = day;
      m.partialDays++;
    }
    if (mode === 'full' && fullDay !== day) {
      fullDay = day;
      m.fullDays++;
    }
  };

  /** Notes the hidden medals these facts find. */
  const find = (facts: Facts) => {
    const before = m.found.size;
    for (const { when } of secret) if (holds(when, facts)) m.found.add(when);
    if (m.found.size > before) secret = secret.filter(({ when }) => !m.found.has(when));
  };
  /**
   * The medals now won, among those whose tally has changed since they were last looked at (for a medal naming a key,
   * that key's count: shyden-labs/hands-on#228). They come grouped by tally and key, in the order each first appears in
   * the list. For every answer of a 36,243-answer log this was compared and
   * found to be the list's order, as before (shyden-labs/hands-on#61).
   */
  /** Adds to `won` each group's steps now reached, and returns the groups with a step still to win. */
  const reach = (groups: Group[], won: Medal[]): Group[] => {
    const before = won.length;
    for (const group of groups)
      for (let next = group.steps[group.next]; next && next.read(m) >= next.goal; next = group.steps[++group.next]) won.push(next);
    return won.length > before ? groups.filter((group) => group.next < group.steps.length) : groups;
  };
  const look = (): Medal[] => {
    const won: Medal[] = [];
    let done = false;
    for (const still of locked) {
      const mark = markOf(still.tally);
      if (mark === still.mark) continue;
      still.mark = mark;
      still.groups = reach(still.groups, won);
      done ||= !still.groups.length;
    }
    for (const id of touched) {
      const groups = keyed.get(id);
      if (!groups) continue;
      const left = reach(groups, won);
      if (left.length) keyed.set(id, left);
      else keyed.delete(id);
    }
    touched.clear();
    // Medals from the keys come after the rest, so put them back in the list's order.
    if (won.length > 1) won.sort((a, b) => (place.get(a) ?? 0) - (place.get(b) ?? 0));
    // A tally with every medal won is not looked at again.
    if (done) locked = locked.filter((still) => still.groups.length);
    return won;
  };

  /** The medals won by what has just been counted. */
  const award = (day: string, facts: Facts): Medal[] => {
    find(facts);
    // Collecting medals earns medals, so look again until nothing more unlocks.
    const earned: Medal[] = [];
    for (let more = look(); more.length; more = look()) {
      for (const a of more) {
        on.set(a.id, day);
        m.badges += Number(UNLOCKS.has(a.id));
        m.coreUnlocked += Number(!a.addOn);
      }
      earned.push(...more);
      m.unlocked = on.size;
      facts['earned'] = earned.length;
      find(facts);
    }
    return earned;
  };

  const entries = log.map((e): Scored => {
    const before = level;
    const coderBefore = m.coder;
    const day = e.at.slice(0, 10);
    const coded = e.kind === 'code';
    // Every fact is set here, unknown until counted, so each answer's facts keep one shape: a fact left undefined holds
    // nothing (holds in hidden.ts), as one never set would.
    const facts: Facts = {
      right: coded ? e.ok : undefined,
      from: before,
      gap: undefined,
      dayBefore: undefined,
      clock: undefined,
      hour: undefined,
      weekday: undefined,
      date: undefined,
      today: undefined,
      missesToday: undefined,
      missRun: undefined,
      run: undefined,
      wins: undefined,
      lines: undefined,
      sameLines: undefined,
      blanks: undefined,
      topics: undefined,
      mix5: undefined,
      mix10: undefined,
      earliest: undefined,
      latest: undefined,
      sinceLast: undefined,
      kept: undefined,
      years: undefined,
      to: undefined,
      best: undefined,
      xp: undefined,
      xpTotal: undefined,
      moves: undefined,
      earned: undefined,
    };
    if (day !== entryDay) {
      entryDay = day;
      moved = new Set();
      earliestToday = Infinity;
      latestToday = -Infinity;
      missesToday = 0;
      lostToday = new Set();
      enteredDay ??= day;
    }
    const xp = earn(e);
    m.xp += xp;
    if (xp) countTotal(m.xp);
    // XP never drops, so the coder level only climbs from where it is.
    while (coderStart(m.coder + 1) <= m.xp) m.coder++;
    const streakDay = coded && e.ok && win(e, day, facts);
    if (coded && !e.ok) miss(day);
    if (e.kind === 'action' && e.ok) m.actions++;
    if (e.ok) countMode(e, day);
    if (coded && level !== before) moved.add(Math.sign(level - before));
    facts['to'] = level;
    facts['best'] = m.bestLevel;
    facts['xp'] = xp;
    facts['xpTotal'] = m.xp;
    facts['moves'] = moved.size;
    facts['earned'] = 0;
    const earned = award(day, facts);
    return {
      ...e,
      xp,
      before,
      after: level,
      coderBefore,
      coderAfter: m.coder,
      streakDay,
      earned: earned.map((a) => a.name),
      medals: earned.map((a) => `${a.name} (${a.grade})`),
    };
  });
  return {
    level,
    here,
    combo,
    bonus: comboBonus(combo),
    toMoveUp: TO_MOVE_UP,
    xp: m.xp,
    coder: coderAt(m.xp),
    run: m.run,
    bestRun: m.bestRun,
    bestLevel: m.bestLevel,
    wins: m.wins,
    unlocked: on.size,
    entries,
    days,
    dayTarget: DAY_TARGET,
    achievements: medals.map(({ read, ...a }) => ({ ...a, have: Math.min(read(m), a.goal), on: on.get(a.id) ?? '' })),
  };
}
