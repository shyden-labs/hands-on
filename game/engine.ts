// The hands-on game's rules: levels, XP and achievements, all worked out from log.json.
// Shyden's rules, 2026-12-11: there are two levels. The difficulty (1 to 50) goes up after a few right answers
// at it and down one after a miss. The coder level comes from XP, never drops and never ends, and each one takes
// longer than the last. XP is only for successes, and a different answer that works is a success.

import { BADGES } from './badges.ts';
import { HIDDEN, holds, type Facts } from './hidden.ts';
import { ACHIEVEMENTS, HOURS } from './list.ts';
import type { Entry, Scored, Tally } from './types.ts';

const STAGES: [stage: string, about: string, steps: string[]][] = [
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

/**
 * The streak on a given day, from the right answers on each day (both as day numbers). Every 7 days in a row earn
 * a freeze, at most 2 are held, and a missed day uses one. A day in `held` is suspended (the AI could not be used): it is
 * passed over, costing nothing, unless enough right answers were found on it. Today cannot break it until it is over.
 * The page runs this same function, so a streak that has ended shows as ended: it must use nothing from outside.
 */
export function streakOf(days: Days, today: number, target = 3, held: Held = {}) {
  const s = { run: 0, best: 0, freezes: 0, earned: 0, used: 0, broken: 0, frozen: [] as number[], held: [] as number[] };
  let first = today + 1;
  for (const d of Object.keys(days).map(Number)) if (d < first) first = d;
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
  // Only what has not been won yet is looked at again.
  let locked = ACHIEVEMENTS;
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

  /** Counts a right answer. Returns whether it is the one that makes the day count. */
  const win = (e: Entry, day: string, facts: Facts): boolean => {
    // `up` marks a piece from the first rules, when one right answer was enough.
    if (level < TOP && (++here === TO_MOVE_UP || e.up)) {
      level++;
      here = 0;
    }
    const { lines = 0, blanks = 0, topics = [] } = e;
    m.bestLevel = Math.max(m.bestLevel, level);
    m.wins++;
    m.run++;
    m.bestRun = Math.max(m.bestRun, m.run);
    if (missed) m.comebacks++;
    missed = false;
    m.lines += lines;
    m.blanks += blanks;
    add(m.language, String(e.language));
    m.languages = Object.keys(m.language).length;
    projects.add(e.project);
    m.projects = projects.size;
    for (const t of topics) add(m.topic, t);
    if (e.alternative) m.alternatives++;
    if (e.alternative === 'mine') m.keptMine++;
    if (e.alternative === 'claude') m.keptClaude++;
    const date = new Date(`${day}T00:00Z`);
    const hour = Number(e.at.slice(11, 13));
    const weekday = date.getUTCDay();
    const n = dayNumber(day);
    if (day !== lastDay) {
      m.days++;
      mixToday = new Set();
      langToday = new Set();
      add(m.perMonth, date.getUTCMonth());
      if (lastDay) {
        facts['gap'] = n - dayNumber(lastDay);
        facts['dayBefore'] = days[dayNumber(lastDay)];
      }
      add(m.perDay, weekday);
      today = 0;
      lastDay = day;
    }
    m.bestDay = Math.max(m.bestDay, ++today);
    days[n] = today;
    m.biggest = Math.max(m.biggest, lines);
    m.skills = Object.keys(m.topic).length;
    langToday.add(e.language);
    m.langDay = Math.max(m.langDay, langToday.size);
    if (hour < 9) m.mornings++;
    const minute = Date.parse(`${e.at.slice(0, 16)}Z`) / 60_000;
    hoursToday.push(hour);
    first ||= day;
    const sameLines = add(lineCounts, String(e.lines));
    recent.push(e.language);
    if (recent.length > 10) recent.shift();
    const mix = (k: number) => (recent.length >= k ? new Set(recent.slice(-k)).size : undefined);
    Object.assign(facts, {
      clock: e.at.slice(11, 16),
      hour,
      weekday,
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
    if (e.alternative) lastAlt = e.alternative;
    prev = minute;
    missRun = 0;
    clock.add(hour);
    m.clock = clock.size;
    for (const t of topics) mixToday.add(t);
    m.skillMix = Math.max(m.skillMix, mixToday.size);
    m.times.add(e.at.slice(11, 16));
    for (const [id, , , within] of HOURS) if (within(hour)) m.hours.add(id);
    m.weekdays.add(weekday);
    m.months.add(date.getUTCMonth());
    m.dates.add(day.slice(5));
    if (weekday === 5 && day.endsWith('-13')) m.friday13 = true;
    if (today === 1 && weekday === 0 && days[n - 1]) m.weekends++;
    if (today === DAY_TARGET * 2) m.doubles++;
    if (today !== DAY_TARGET) return false;
    m.active++;
    if (missDay !== day) m.flawless++;
    const hit = (d: number) => (days[d] ?? 0) >= DAY_TARGET;
    if (weekday === 0 && [1, 2, 3, 4, 5, 6].every((k) => hit(n - k))) m.weeks++;
    const dom = date.getUTCDate();
    const lastOfMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), dom + 1)).getUTCDate() === 1;
    if (lastOfMonth && Array.from({ length: dom }, (_, k) => n - k).every(hit)) m.fullMonths++;
    const st = streakOf(days, n, DAY_TARGET, held);
    m.streak = Math.max(m.streak, st.run);
    m.freezesEarned = st.earned;
    m.freezesUsed = st.used;
    if (st.broken && st.run === 7) m.again++;
    return true;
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
    const counts = coded && e.at >= COMBO_FROM;
    const bonus = counts && !e.given ? comboBonus(combo) : 0;
    const worth = coded ? Math.round((e.given ? 1 : 10) * level * (1 + bonus / 100)) : 5;
    const xp = e.ok ? worth : 0;
    if (counts) combo = e.ok ? combo + (e.given ? 0 : 1) : 0;
    m.xp += xp;
    m.coder = coderAt(m.xp).n;
    let streakDay = false;
    if (!coded) {
      if (e.ok) m.actions++;
    } else if (e.ok) {
      streakDay = win(e, day, facts);
    } else {
      level = Math.max(1, level - 1);
      here = 0;
      m.misses++;
      m.run = 0;
      missed = true;
      missDay = day;
      missRun++;
      missesToday++;
    }
    if (coded && level !== before) moved.add(Math.sign(level - before));
    Object.assign(facts, { to: level, best: m.bestLevel, xp, xpTotal: m.xp, moves: moved.size, earned: 0 });
    const find = () => {
      for (const { when } of secret) if (holds(when, facts)) m.found.add(when);
      secret = secret.filter(({ when }) => !m.found.has(when));
    };
    find();
    // Collecting medals earns medals, so look again until nothing more unlocks.
    const earned: typeof ACHIEVEMENTS = [];
    for (let more = ACHIEVEMENTS; more.length;) {
      more = locked.filter((a) => a.read(m) >= a.goal);
      for (const a of more) on.set(a.id, day);
      if (more.length) locked = locked.filter((a) => !on.has(a.id));
      earned.push(...more);
      m.unlocked = on.size;
      facts['earned'] = earned.length;
      find();
      m.badges = BADGES.filter((b) => on.has(b.needs)).length;
    }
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
