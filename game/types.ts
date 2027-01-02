/** How hands-on a session is: the AI does it all, the player writes the key pieces, or the player does everything. */
export type Mode = 'auto' | 'partial' | 'full';

/** One result in the log. `at` is the player's local time, YYYY-MM-DDTHH:MM. */
export interface Entry {
  at: string;
  /** A piece of code, a step run by hand, or the optional check question after a right piece. */
  kind: 'code' | 'action' | 'check';
  ok: boolean;
  project: string;
  title: string;
  language?: string;
  topics?: string[];
  lines?: number;
  blanks?: number;
  /** Which version was kept, when a different answer worked. */
  alternative?: 'mine' | 'claude';
  /** A retry after the answer was shown. */
  given?: boolean;
  /** The hands-on mode of the session that recorded it; none on results from before modes were kept (shyden-labs/hands-on#41). */
  mode?: Mode;
  /** A piece from the first rules, when one right answer was enough to move up. */
  up?: boolean;
}

/** A result with what it changed. */
export interface Scored extends Entry {
  xp: number;
  before: number;
  after: number;
  coderBefore: number;
  coderAfter: number;
  streakDay: boolean;
  earned: string[];
  medals: string[];
}

export type Grade = 'bronze' | 'silver' | 'gold' | 'platinum';

/** Everything the medals count. */
export interface Tally {
  wins: number;
  xp: number;
  coder: number;
  bestLevel: number;
  run: number;
  bestRun: number;
  days: number;
  bestDay: number;
  streak: number;
  active: number;
  weeks: number;
  fullMonths: number;
  doubles: number;
  flawless: number;
  freezesEarned: number;
  freezesUsed: number;
  again: number;
  biggest: number;
  skills: number;
  weekends: number;
  unlocked: number;
  /** Medals won outside the per-language cards: what Platinum counts. */
  coreUnlocked: number;
  badges: number;
  skillMix: number;
  langDay: number;
  mornings: number;
  clock: number;
  lines: number;
  blanks: number;
  comebacks: number;
  misses: number;
  alternatives: number;
  keptMine: number;
  keptClaude: number;
  /** Times a run of right answers reached the top combo, 10 in a row (shyden-labs/hands-on#41). */
  topCombos: number;
  /** Days with more right answers than any day before them (shyden-labs/hands-on#41). */
  bests: number;
  /** Days with something right in a partially, and in a fully, hands-on session (shyden-labs/hands-on#41). */
  partialDays: number;
  fullDays: number;
  /** Surprises (shyden-labs/hands-on#42): days with right answers 12 hours or more apart; the longest run of finished days
   * with the same number right; one-line pieces right at difficulty 26 or higher, not shown; and the most different
   * skills right in one language. */
  marathons: number;
  metronome: number;
  tiny: number;
  oneLanguage: number;
  /** The largest of 100, 1,000, 10,000 and 100,000 that an XP total landed on exactly or on a multiple of, else 0. */
  roundest: number;
  /** XP totals of 3 digits or more that read the same both ways. */
  palindromes: number;
  /** The hands-on modes something was right in. */
  modes: Set<Mode>;
  luckySevens: boolean;
  /** The most projects with a right answer in one day, and in one week from Monday to Sunday (shyden-labs/hands-on#40). */
  projDay: number;
  projWeek: number;
  /** Days with right answers in two or more projects; the most switches between projects in a day; the most days one
   * project has had a right answer on; and the projects with 10 right answers (shyden-labs/hands-on#55). */
  multiDays: number;
  switches: number;
  keptGoing: number;
  solid: number;
  actions: number;
  languages: number;
  projects: number;
  /** The most right in one day with no miss that day. */
  perfectDay: number;
  /** Right answers at difficulty 26 or higher that were neither a second try nor shown. */
  firstHigh: number;
  /** How many of the 10 stages have been cleared. */
  cleared: number;
  /** The one-off mastery medals won, by id. */
  mastered: Set<string>;
  /** The one-off medals for projects side by side won, by id (shyden-labs/hands-on#55). */
  together: Set<string>;
  /** The most perfect weeks, Monday to Sunday, one after another. */
  weekRun: number;
  /** The most perfect months one after another. */
  monthRun: number;
  /** The longest stretch of a streak with no freeze used. */
  noFreeze: number;
  /** Whole years since the first right answer. */
  years: number;
  /** The seasons with a right answer: 0 is December to February, 3 is September to November. */
  seasons: Set<number>;
  /** The most days in a row with no right answer, between two that had one. */
  longestBreak: number;
  language: Record<string, number>;
  topic: Record<string, number>;
  /** Days of coding in each month of the year, and on each day of the week. */
  perMonth: Record<number, number>;
  perDay: Record<number, number>;
  hours: Set<string>;
  weekdays: Set<number>;
  months: Set<number>;
  dates: Set<string>;
  times: Set<string>;
  /** The hidden medals' conditions that have been met. */
  found: Set<unknown>;
  friday13: boolean;
}

/** The names of the plain counts in the tally. */
export type Count = { [K in keyof Tally]: Tally[K] extends number ? K : never }[keyof Tally];

export interface Medal {
  id: string;
  name: string;
  what: string;
  goal: number;
  tab: string;
  group: string;
  card: string;
  title: string;
  grade: Grade;
  label?: string;
  hidden?: boolean;
  /** On a card whose steps all count one thing, in rising goals: a step can only be won after the one before it. */
  rising?: boolean;
  /** A per-language card's medal (shyden-labs/hands-on#40): an add-on, which Platinum does not count. */
  addOn?: boolean;
  /** The one tally `read` looks at: a medal is looked at again only once that tally has changed. */
  tally: keyof Tally;
  /** For a medal counting one key of a record tally (one language, one skill): that key, so the medal is looked at again
   * only when that key's count changes (shyden-labs/hands-on#228). */
  key?: string;
  read: (m: Tally) => number;
}
