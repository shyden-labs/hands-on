// The hands-on game's rules: levels, XP and achievements, all worked out from log.json.
// Shyden's rules, 2026-12-11: there are two levels. The difficulty (1 to 50) goes up after a few right answers
// at it and down one after a miss. The coder level comes from XP, never drops and never ends, and each one takes
// longer than the last. XP is only for successes, and a different answer that works is a success.

import { BADGES } from './badges.ts';
import { HIDDEN, holds, type Facts } from './hidden.ts';
import { ACHIEVEMENTS, HOURS } from './list.ts';
import type { Entry, Medal, Scored, Tally } from './types.ts';

export const STAGES: [stage: string, about: string, steps: string[]][] = [
  ['Copyist', 'Type the code exactly as shown.', ['up to 3 lines', 'up to 5 lines', 'up to 8 lines', 'up to 12 lines', 'up to 20 lines']],
  [
    'Gap filler',
    'Find the missing words inside a line.',
    ['one blank, with a hint', 'one blank, no hint', 'two blanks', 'three blanks', 'four blanks'],
  ],
  [
    'Line writer',
    'Write whole lines that have been taken out.',
    ['one line, with a hint', 'one line, no hint', 'two lines', 'three lines', 'four lines'],
  ],
  [
    'Block builder',
    'Write a run of missing lines.',
    ['a block of 5 lines', 'a block of 7 lines', 'a block of 9 lines', 'a block of 12 lines', 'two separate blocks'],
  ],
  [
    'Decision maker',
    'Work out what the code should check.',
    [
      'one condition',
      'both sides of a decision',
      'every condition in a function',
      'the error handling',
      'every condition and the error handling',
    ],
  ],
  [
    'Function writer',
    'Write a function from its first line and a description.',
    ['up to 8 lines', 'up to 12 lines', 'up to 18 lines', 'up to 25 lines', 'up to 35 lines'],
  ],
  [
    'Test reader',
    'Write a function with only its failing tests as a guide.',
    ['one test', 'two tests', 'three tests', 'five tests', 'a full set of tests'],
  ],
  [
    'Module maker',
    'Write a whole file from its failing tests.',
    ['two functions', 'three functions', 'four functions', 'functions that share data', 'a file other code relies on'],
  ],
  [
    'Engineer',
    'Write the tests as well as the code.',
    [
      'one test and its code',
      'a function and its tests',
      'a function, its tests and its edge cases',
      'a file and its tests',
      'a fix, starting from a bug report',
    ],
  ],
  [
    'Architect',
    'Start from the requirement alone.',
    ['a small change', 'a new function', 'a new file', 'a change across several files', 'a whole feature, start to finish'],
  ],
];
export const LEVELS = STAGES.flatMap(([stage, about, steps], s) =>
  steps.map((step, i) => ({ n: s * 5 + i + 1, stage, about, what: `${stage}: ${step}`, step })),
);
export const TOP = LEVELS.length;

/** Right answers needed at a difficulty before moving up. */
export const TO_MOVE_UP = 3;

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

/** Everything the page shows, from the log, oldest entry first. */
/**
 * Every medal still to win, in the list's order: each rising card as one group whose steps are won in turn, and every
 * other medal as a group of its own. Looking only at each group's next step keeps working out the medals quick.
 */
function lockedGroups(): { steps: Medal[]; next: number }[] {
  const groups: { steps: Medal[]; next: number }[] = [];
  for (const medal of ACHIEVEMENTS) {
    const last = groups.at(-1);
    if (medal.rising && last?.steps[0]?.rising && last.steps[0].card === medal.card) last.steps.push(medal);
    else groups.push({ steps: [medal], next: 0 });
  }
  return groups;
}

export function progress(log: Entry[], held: Held = {}) {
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
    actions: 0,
    languages: 0,
    projects: 0,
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
  const projects = new Set<string>();
  const clock = new Set<number>();
  const days: Days = {};
  const on = new Map<string, string>();
  // Only what has not been won yet is looked at again: on a rising card, only its lowest step still locked.
  let locked = lockedGroups();
  let secret = HIDDEN;
  let level = 1;
  let here = 0;
  let combo = 0;
  let lastDay = '';
  let today = 0;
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
  let moved = new Set<number>();
  let hoursToday: number[] = [];
  let missesToday = 0;
  const recent: (string | undefined)[] = [];
  const lineCounts: Record<string, number> = {};

  /** Moves the difficulty up after enough right answers at it. `up` marks a piece from the first rules, when one was enough. */
  const climb = (e: Entry) => {
    if (level < TOP && (++here === TO_MOVE_UP || e.up)) {
      level++;
      here = 0;
    }
    m.bestLevel = Math.max(m.bestLevel, level);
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
    add(m.language, String(e.language));
    m.languages = Object.keys(m.language).length;
    projects.add(e.project);
    m.projects = projects.size;
    for (const t of topics) add(m.topic, t);
    m.skills = Object.keys(m.topic).length;
    m.alternatives += Number(Boolean(e.alternative));
    m.keptMine += Number(e.alternative === 'mine');
    m.keptClaude += Number(e.alternative === 'claude');
  };

  /** Starts a day's counts at its first right answer. */
  const startDay = (day: string, facts: Facts) => {
    if (day === lastDay) return;
    const date = new Date(`${day}T00:00Z`);
    m.days++;
    mixToday = new Set();
    langToday = new Set();
    add(m.perMonth, date.getUTCMonth());
    add(m.perDay, date.getUTCDay());
    if (lastDay) {
      facts['gap'] = dayNumber(day) - dayNumber(lastDay);
      facts['dayBefore'] = days[dayNumber(lastDay)];
    }
    today = 0;
    lastDay = day;
  };

  /** Counts when one right answer came. */
  const countWhen = (e: Entry, day: string) => {
    const date = new Date(`${day}T00:00Z`);
    const hour = Number(e.at.slice(11, 13));
    const weekday = date.getUTCDay();
    const n = dayNumber(day);
    m.bestDay = Math.max(m.bestDay, ++today);
    days[n] = today;
    langToday.add(e.language);
    m.langDay = Math.max(m.langDay, langToday.size);
    for (const t of e.topics ?? []) mixToday.add(t);
    m.skillMix = Math.max(m.skillMix, mixToday.size);
    m.mornings += Number(hour < 9);
    hoursToday.push(hour);
    clock.add(hour);
    m.clock = clock.size;
    m.times.add(e.at.slice(11, 16));
    for (const [id, , , within] of HOURS) if (within(hour)) m.hours.add(id);
    m.weekdays.add(weekday);
    m.months.add(date.getUTCMonth());
    m.dates.add(day.slice(5));
    m.friday13 ||= weekday === 5 && day.endsWith('-13');
    m.weekends += Number(today === 1 && weekday === 0 && Boolean(days[n - 1]));
  };

  /** Gathers the facts of one right answer that the hidden medals may ask about. */
  const gather = (e: Entry, day: string, facts: Facts) => {
    const minute = Date.parse(`${e.at.slice(0, 16)}Z`) / 60_000;
    const sameLines = add(lineCounts, String(e.lines));
    first ||= day;
    recent.push(e.language);
    if (recent.length > 10) recent.shift();
    const mix = (k: number) => (recent.length >= k ? new Set(recent.slice(-k)).size : undefined);
    Object.assign(facts, {
      clock: e.at.slice(11, 16),
      hour: Number(e.at.slice(11, 13)),
      weekday: new Date(`${day}T00:00Z`).getUTCDay(),
      date: day.slice(5),
      today,
      missesToday,
      missRun,
      run: m.run,
      wins: m.wins,
      lines: e.lines,
      sameLines,
      blanks: e.blanks,
      topics: e.topics?.length,
      mix5: mix(5),
      mix10: mix(10),
      earliest: Math.min(...hoursToday),
      latest: Math.max(...hoursToday),
      sinceLast: prev === undefined ? undefined : minute - prev,
      kept: e.alternative && `${lastAlt} ${e.alternative}`,
      years: day.slice(5) === first.slice(5) ? Number(day.slice(0, 4)) - Number(first.slice(0, 4)) : undefined,
    });
    lastAlt = e.alternative ?? lastAlt;
    prev = minute;
    missRun = 0;
  };

  let carry: { s: Streak; from: number } | undefined;
  /** Counts a day whose target has just been met. */
  const meetTarget = (day: string) => {
    const date = new Date(`${day}T00:00Z`);
    const n = dayNumber(day);
    const dom = date.getUTCDate();
    const hit = (d: number) => (days[d] ?? 0) >= DAY_TARGET;
    const allHit = (length: number) => Array.from({ length }, (_, k) => n - k).every(hit);
    const tomorrow = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), dom + 1));
    m.active++;
    m.flawless += Number(missDay !== day);
    m.weeks += Number(date.getUTCDay() === 0 && allHit(7));
    m.fullMonths += Number(tomorrow.getUTCDate() === 1 && allHit(dom));
    // Days are met in order, so each goes on from the last; a log out of order is worked out afresh.
    const st = streakOf(days, n, DAY_TARGET, held, carry && n >= carry.from ? carry : undefined);
    carry = { s: st, from: n + 1 };
    m.streak = Math.max(m.streak, st.run);
    m.freezesEarned = st.earned;
    m.freezesUsed = st.used;
    m.again += Number(st.broken > 0 && st.run === 7);
  };

  /** Counts a right answer. Returns whether it is the one that makes the day count. */
  const win = (e: Entry, day: string, facts: Facts): boolean => {
    climb(e);
    countAnswer(e);
    startDay(day, facts);
    countWhen(e, day);
    gather(e, day, facts);
    m.doubles += Number(today === DAY_TARGET * 2);
    if (today === DAY_TARGET) meetTarget(day);
    return today === DAY_TARGET;
  };

  /** Counts a wrong answer. */
  const miss = (day: string) => {
    level = Math.max(1, level - 1);
    here = 0;
    m.misses++;
    m.run = 0;
    missed = true;
    missDay = day;
    missRun++;
    missesToday++;
  };

  /** The XP one entry earns. A combo adds to it, and only ever to an answer that was not shown. */
  const earn = (e: Entry): number => {
    if (e.kind === 'action') return e.ok ? 5 : 0;
    const counts = e.at >= COMBO_FROM;
    const bonus = counts && !e.given ? comboBonus(combo) : 0;
    const base = e.given ? 1 : 10;
    if (counts) combo = e.ok ? combo + Number(!e.given) : 0;
    return e.ok ? Math.round(base * level * (1 + bonus / 100)) : 0;
  };

  /** The medals won by what has just been counted. */
  const award = (day: string, facts: Facts): typeof ACHIEVEMENTS => {
    const find = () => {
      for (const { when } of secret) if (holds(when, facts)) m.found.add(when);
      secret = secret.filter(({ when }) => !m.found.has(when));
    };
    find();
    // Collecting medals earns medals, so look again until nothing more unlocks.
    const earned: typeof ACHIEVEMENTS = [];
    for (let more = ACHIEVEMENTS; more.length;) {
      more = [];
      for (const group of locked)
        for (let next = group.steps[group.next]; next && next.read(m) >= next.goal; next = group.steps[++group.next]) more.push(next);
      for (const a of more) on.set(a.id, day);
      if (more.length) locked = locked.filter((group) => group.next < group.steps.length);
      earned.push(...more);
      m.unlocked = on.size;
      facts['earned'] = earned.length;
      find();
      m.badges = BADGES.filter((b) => on.has(b.needs)).length;
    }
    return earned;
  };

  const entries = log.map((e): Scored => {
    const before = level;
    const coderBefore = m.coder;
    const day = e.at.slice(0, 10);
    const coded = e.kind !== 'action';
    const facts: Facts = { right: coded ? e.ok : undefined, from: before };
    if (day !== entryDay) {
      entryDay = day;
      moved = new Set();
      hoursToday = [];
      missesToday = 0;
    }
    const xp = earn(e);
    m.xp += xp;
    m.coder = coderAt(m.xp).n;
    const streakDay = coded && e.ok && win(e, day, facts);
    if (coded && !e.ok) miss(day);
    if (!coded && e.ok) m.actions++;
    if (coded && level !== before) moved.add(Math.sign(level - before));
    Object.assign(facts, { to: level, best: m.bestLevel, xp, xpTotal: m.xp, moves: moved.size, earned: 0 });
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
    achievements: ACHIEVEMENTS.map(({ read, ...a }) => ({ ...a, have: Math.min(read(m), a.goal), on: on.get(a.id) ?? '' })),
  };
}
