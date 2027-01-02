// Records results, rebuilds the page and says what to announce. record.mjs, which every session runs, calls this.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BADGES } from './badges.ts';
import { playerCard, safe } from './card.ts';
import { addResult, dayDetail } from './day.ts';
import { DAY_TARGET, dayNumber, heldUntilChecked, LEVELS, progress, streakOf, TOP } from './engine.ts';
import { isMode } from './hooks.ts';
import { localTime, markChecked, suspendedDays } from './limits.ts';
import { LANGUAGES, TOPICS } from './list.ts';
import { ART, artOf } from './medals.ts';
import { pick } from './pick.ts';
import { reportLink } from './report.ts';
import { askEarly, finishSignIn, forgetOldKey, SIGN_IN, signedInAs, signInCheck, signOut, startSignIn, throughWorker } from './sign-in.ts';
import { pageStore } from './store.ts';
import type { Entry, Grade, Mode, Scored } from './types.ts';

const isOneOf = (list: readonly unknown[], value: unknown) => list.includes(value);

/** The result to record, or an error saying what is wrong with it. */
function parseResult(json: string, at: string, languages: readonly string[], mode?: Mode): Entry {
  const given: unknown = JSON.parse(json);
  const e = { ...(given as Record<string, unknown> | null) };
  const topics = e['topics'] ?? [];
  const topicIds = TOPICS.map(([id]) => id);
  const need = (ok: boolean, why: string) => {
    if (!ok) throw new Error(why);
  };
  need(isOneOf(['code', 'action', 'check'], e['kind']), 'kind is code, action or check');
  need(typeof e['ok'] === 'boolean', 'ok is true or false');
  need(Boolean(e['project'] && e['title']), 'project and title are needed');
  if (e['kind'] === 'code') {
    need(isOneOf(languages, e['language']), `language is one of ${languages.join(', ')}`);
    need(Array.isArray(topics) && topics.every((t) => isOneOf(topicIds, t)), `topics are ${topicIds.join(', ')}`);
    need(Number.isInteger(e['lines']) && Number.isInteger(e['blanks']), 'lines and blanks are whole numbers');
  }
  need(isOneOf([undefined, 'mine', 'claude'], e['alternative']), 'alternative is mine or claude');
  need(e['mode'] === undefined || isMode(e['mode']), 'mode is auto, partial or full');
  return { at, ...(mode && { mode }), ...e } as Entry;
}

type Change = Pick<Scored, 'before' | 'after' | 'coderBefore' | 'coderAfter' | 'streakDay' | 'medals'>;

/** What one result is worth celebrating for. */
export function celebrations(last: Change, now: { title: string; streak: number }): string[] {
  const said: string[] = [];
  if (last.coderAfter > last.coderBefore) {
    said.push(`CELEBRATE, CODER LEVEL UP: ${last.coderBefore} to ${last.coderAfter}, ${now.title}`);
  }
  if (last.after > last.before) said.push(`CELEBRATE, DIFFICULTY UP: ${last.before} to ${last.after} of ${TOP}`);
  if (last.after < last.before) said.push(`DIFFICULTY DOWN: ${last.before} to ${last.after} of ${TOP}`);
  if (last.streakDay) said.push(`CELEBRATE, TODAY COUNTS: ${now.streak}-day streak`);
  if (last.medals.some((medal) => medal.endsWith('(platinum)'))) {
    said.push('CELEBRATE, THE PLATINUM MEDAL: every other medal has been won');
  }
  return said;
}

/** What to say about suspended days: to ask about work on those gone by, or that today's streak is safe. */
function aboutSuspended(waiting: string[], today: string): string[] {
  const past = waiting.filter((day) => day < today).sort((a, b) => a.localeCompare(b));
  if (past.length) {
    return [
      `CHECK FOR WORK DONE WITHOUT THE AI: suspended on ${past.join(', ')}. Ask, review and record it (with its own "at"), then run record.mjs --checked`,
    ];
  }
  return waiting.includes(today) ? ['Suspended today: the usage limit was reached, so the streak is safe'] : [];
}

/** The date and time the page was built, in the player's own zone. */
function updatedAt(now: Date): string {
  const zone = String(now.toLocaleTimeString('en-GB', { timeZoneName: 'short' }).split(' ').at(-1));
  const date = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return `${date} at ${localTime(now).slice(11)} ${zone.replace(/^GMT\+7$/, 'WIB')}`;
}

/** Saves the log in order: work done without the AI is recorded later, with its own time in `at`. */
function saveLog(file: string, log: Entry[]): void {
  log.sort((a, b) => a.at.localeCompare(b.at));
  writeFileSync(`${file}.new`, `[\n${log.map((entry) => JSON.stringify(entry)).join(',\n')}\n]\n`);
  renameSync(`${file}.new`, file);
}

/** Wears a badge that has been won, or none. Returns what to say. */
function wearBadge(file: string, id: string, badges: { id: string; name: string; on: string }[]): string {
  const won = badges.filter((badge) => badge.on);
  const chosen = won.find((badge) => badge.id === id);
  if (id && !chosen) throw new Error(`badges won so far: ${won.map((badge) => badge.id).join(', ')}`);
  writeFileSync(file, id);
  return `Wearing ${chosen?.name ?? 'no badge'}`;
}

/**
 * Records the result in `args`, if there is one, then rebuilds the page. `root` holds the player's log and the page's
 * template; `logs` and `search` are where the AI keeps its own logs, and how to find the errors in one. Returns what to say.
 */
export function record(to: {
  root: string;
  args: string[];
  now: Date;
  logs: string;
  search: (path: string) => string;
  repo?: string;
  /** The hands-on mode of the session recording it, kept with the result (shyden-labs/hands-on#41). */
  mode?: Mode;
  /** The Hands-On version the page is built from, such as v0.5.0; none outside a release. */
  version?: string;
  /** The sign-in Worker and the GitHub App's client id the page signs in with (shyden-labs/hands-on#185). */
  signIn?: { worker: string; clientId: string };
}): string[] {
  const at = (name: string) => join(to.root, name);
  const read = (name: string) => (existsSync(at(name)) ? readFileSync(at(name), 'utf8') : '');
  const stamp = localTime(to.now);
  const today = stamp.slice(0, 10);
  const [arg, choice = ''] = to.args;
  const checked = arg === '--checked';
  const wearing = arg === '--badge';
  const adding = arg !== undefined && !checked && !wearing && arg !== '--publish';
  const log = JSON.parse(read('log.json') || '[]') as Entry[];
  // The game's languages (shyden-labs/hands-on#40): the saved list of the player's projects, else the built-in one.
  // Recording never scans: the player refreshes the list on request (npm run languages).
  const languages = (JSON.parse(read('languages.json') || 'null') as string[] | null) ?? LANGUAGES;
  const added = adding ? parseResult(arg, stamp, languages, to.mode) : undefined;
  if (added) {
    log.push(added);
    saveLog(at('log.json'), log);
  }

  const { name, about: line = '' } = JSON.parse(read('player.json') || '{"name":"Player"}') as { name: string; about?: string };
  const logDays = [...new Set(log.map((entry) => entry.at.slice(0, 10)))];
  if (checked) markChecked(at('limits.json'), today);
  const suspended = suspendedDays({ ...to, file: at('limits.json'), since: logDays[0] ?? today, today, logDays });
  const held = Object.fromEntries(Object.entries(suspended).map(([day, state]) => [dayNumber(day), state]));
  const p = progress(log, held, languages);
  const streak = streakOf(p.days, dayNumber(stamp), DAY_TARGET, held);
  // A badge whose medal is on a language card the player's projects do not use is left out with that card.
  const medals = new Map(p.achievements.map((a) => [a.id, a]));
  const badges = BADGES.flatMap((badge) => {
    const medal = medals.get(badge.needs);
    if (!medal) return [];
    const { name, on, what, have, goal, tab } = medal;
    return [{ ...badge, on, what, have, goal, tab, medal: name }];
  });

  const said: string[] = [];
  if (wearing) said.push(wearBadge(at('badge.txt'), choice, badges));

  const signIn = to.signIn ?? SIGN_IN;
  const data = JSON.stringify({
    ...p,
    achievements: p.achievements.map((a) =>
      // A hidden medal gives nothing away until it is won: not on the page, and not in its source.
      a.hidden && !a.on
        ? { ...a, name: 'Hidden', what: 'A secret. It shows itself once it is won.', have: 0, label: '?', art: { key: 'hidden' } }
        : { ...a, art: artOf(a.id) },
    ),
    art: ART,
    levels: LEVELS,
    topics: Object.fromEntries(TOPICS.map(([id, title]) => [id, title])),
    updated: updatedAt(to.now),
    badges: badges.map(({ medal: _medal, ...badge }) => badge),
    // The badge being worn and the profile picture, saved here for visitors who are not signed in.
    worn: read('badge.txt').trim(),
    held,
    built: dayNumber(stamp),
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    name,
    // Where the page saves what its owner changes. A page built anywhere else cannot be edited.
    repo: to.repo ?? '',
    // The Hands-On version it runs, shown beside the bug link and sent with a report (shyden-labs/hands-on#154).
    version: to.version ?? '',
    // The sign-in Worker and app its owner signs in with (shyden-labs/hands-on#185).
    signIn,
  }).replaceAll('<', String.raw`\u003c`);
  const picture = existsSync(at('photo.jpg')) ? `data:image/jpeg;base64,${readFileSync(at('photo.jpg')).toString('base64')}` : undefined;
  const photo = picture
    ? `<img alt="${safe(name)}" src="${picture}">`
    : `<svg viewBox="0 0 100 100" role="img" aria-label="${safe(name)}"><text x="50" y="66" text-anchor="middle">${safe(name.slice(0, 1))}</text></svg>`;
  // Run in the page's head (shyden-labs/hands-on#230). It asks the way the rest of the page does, so both wait their turn
  // on the same lock.
  const early = `const askedEarly = (() => {
        ${[throughWorker, askEarly].map(String).join('\n')}
        const { worker, repo } = ${JSON.stringify({ worker: signIn.worker, repo: to.repo ?? '' }).replaceAll('<', String.raw`\u003c`)};
        const ask = (url, o) => throughWorker(repo, (at, so) => fetch(at, { ...so, cache: 'no-store' }), navigator.locks)(url, o);
        return askEarly({ worker, repo, href: location.href, share: () => localStorage, ask });
      })();`;
  const page = read('page.html')
    .replaceAll('__NAME__', () => safe(name))
    .replace('__ABOUT__', () => (line ? `<p class="lead">${safe(line)}</p>` : ''))
    .replace('__DATA__', () => data)
    .replace('/* __EARLY__ */', () => early)
    .replace('/* __STREAK__ */', () =>
      [
        streakOf,
        heldUntilChecked,
        addResult,
        dayDetail,
        pageStore,
        reportLink,
        startSignIn,
        finishSignIn,
        signOut,
        signedInAs,
        signInCheck,
        throughWorker,
        forgetOldKey,
      ]
        .map(String)
        .join('\n'),
    )
    .replace('__PHOTO__', () => photo)
    // Last, so nothing in the rules is taken for a placeholder: the text to paste is SKILL.md itself (shyden-labs/hands-on#28).
    .replace('__SKILL__', () => safe(readFileSync(new URL('../skills/hands-on/SKILL.md', import.meta.url), 'utf8')));
  writeFileSync(at('index.html'), page);
  const wonOf = (grade: Grade) => p.achievements.filter((a) => a.on && a.grade === grade).length;
  const card = playerCard({
    name,
    photo: picture,
    badge: badges.find((badge) => badge.id === read('badge.txt').trim()),
    coder: p.coder,
    xp: p.xp,
    level: p.level,
    stage: pick(LEVELS, p.level - 1).stage,
    streak: streak.run,
    medals: { bronze: wonOf('bronze'), silver: wonOf('silver'), gold: wonOf('gold'), platinum: wonOf('platinum') },
  });
  writeFileSync(at('card.svg'), card);

  const last = p.entries.at(-1);
  if (added && last) {
    said.push(...celebrations(last, { title: p.coder.title, streak: streak.run }));
    for (const b of badges) if (last.earned.includes(b.medal)) said.push(`CELEBRATE, BADGE UNLOCKED: ${b.name}. ${b.says}`);
    const won = last.medals.join('; ') || 'none this time';
    said.push(`XP: +${last.xp}, total ${p.xp}. Medals won: ${won} (${p.unlocked} of ${p.achievements.length})`);
  }
  const { what, about } = pick(LEVELS, p.level - 1);
  said.push(
    `Coder level ${p.coder.n}, ${p.coder.title}: ${p.coder.next - p.xp} XP to level ${p.coder.n + 1}`,
    `Difficulty ${p.level} of ${TOP}, ${what}: ${p.here} of ${p.toMoveUp} right towards the next. ${about}`,
    `Streak: ${streak.run} days, ${p.days[dayNumber(stamp)] ?? 0} of ${DAY_TARGET} right today, ${streak.freezes} of 2 freezes`,
    `Combo: ${p.combo} in a row, so +${p.bonus}% XP on the next one`,
  );
  const waiting = Object.keys(suspended).filter((day) => suspended[day] === 'waiting');
  return [...said, ...aboutSuspended(waiting, today)];
}
