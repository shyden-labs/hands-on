import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { LANGUAGES } from '../../../game/list.ts';
import { SIGN_IN } from '../../../game/sign-in.ts';
import { record } from '../../../game/recorder.ts';
import type { Entry } from '../../../game/types.ts';
import { code, times } from './answers.ts';

const NOW = new Date(2026, 11, 14, 10, 30);
const PAGE =
  '<title>__NAME__</title><h1>__NAME__</h1>__ABOUT__<main>__PHOTO__</main><script type="application/json">__DATA__</script><script>/* __STREAK__ */</script><pre>__SKILL__</pre><script>/* __EARLY__ */</script>';

/** A player's folder: their results, and any other file they keep there. */
function player(log: Entry[] | undefined, files: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'recorder-'));
  const all = { 'page.html': PAGE, ...files, ...(log && { 'log.json': JSON.stringify(log) }) };
  for (const [name, text] of Object.entries(all)) writeFileSync(join(root, name), text);
  const run = (...args: string[]) => record({ root, args, now: NOW, logs: join(root, 'none'), search: () => '' });
  const read = (name: string) => readFileSync(join(root, name), 'utf8');
  return { root, run, read };
}
const answer = (over: Partial<Entry> = {}) => {
  const { at: _at, ...entry } = code(over);
  return JSON.stringify(entry);
};
/** What the built page was given to show. */
const shown = (html: string): unknown => JSON.parse(/json">(.*?)<\/script>/s.exec(html)?.[1] ?? '');

describe("the player's own line", () => {
  it('shows the line from the player file, made safe', () => {
    const p = player([], { 'player.json': '{"name":"Ada","about":"Builds <b>apps</b> & games"}' });
    p.run();
    expect(p.read('index.html')).toContain('<h1>Ada</h1><p class="lead">Builds &lt;b>apps&lt;/b> &amp; games</p>');
  });
  it('shows no line when the player has none', () => {
    const p = player([], { 'player.json': '{"name":"Ada"}' });
    p.run();
    expect(p.read('index.html')).toContain('<h1>Ada</h1><main>');
  });
});

describe('the rules to paste (shyden-labs/hands-on#28)', () => {
  it('are the skill file itself, made safe for the page', () => {
    const p = player([]);
    p.run();
    const skill = readFileSync('skills/hands-on/SKILL.md', 'utf8');
    const safe = skill.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
    expect(p.read('index.html')).toContain(`<pre>${safe}</pre>`);
  });
});

describe('a page that can be edited', () => {
  it('knows its repository, and how to save there', () => {
    const p = player([]);
    record({ root: p.root, args: [], now: NOW, logs: join(p.root, 'none'), search: () => '', repo: 'me/hands-on' });
    expect(shown(p.read('index.html'))).toMatchObject({ repo: 'me/hands-on' });
    expect(p.read('index.html')).toContain('function pageStore(');
  });
  // Sign in with GitHub (shyden-labs/hands-on#185): the Worker and the app the page signs in with, and the helpers.
  it('knows the sign-in Worker and app it is given, and carries the sign-in helpers', () => {
    const p = player([]);
    const signIn = { worker: 'https://sign-in.test', clientId: 'Iv1.test' };
    record({ root: p.root, args: [], now: NOW, logs: join(p.root, 'none'), search: () => '', repo: 'me/hands-on', signIn });
    expect(shown(p.read('index.html'))).toMatchObject({ signIn });
    for (const helper of ['startSignIn', 'finishSignIn', 'signOut', 'signedInAs', 'throughWorker', 'forgetOldKey'])
      expect(p.read('index.html')).toContain(`function ${helper}(`);
  });
  // Who is signed in is asked from the page's head, before anything else has arrived (shyden-labs/hands-on#230).
  it('asks its own sign-in Worker about its own copy from the head, with the cookie and nothing kept', async () => {
    const p = player([]);
    const signIn = { worker: 'https://sign-in.test', clientId: 'Iv1.test' };
    record({ root: p.root, args: [], now: NOW, logs: join(p.root, 'none'), search: () => '', repo: 'me/hands-on', signIn });
    const head = /<script>(const askedEarly[\s\S]*?)<\/script>/.exec(p.read('index.html'))?.[1] ?? '';
    const asked: [string, RequestInit][] = [];
    const locked: string[] = [];
    await runInNewContext(`${head}; askedEarly`, {
      URL,
      Headers,
      location: { href: 'https://me.github.io/hands-on/' },
      localStorage: { getItem: (name: string) => (name === 'hands-on-signed-in:me/hands-on' ? '1' : null) },
      navigator: { locks: { request: (name: string, run: () => unknown) => (locked.push(name), run()) } },
      fetch: (url: string, init: RequestInit) => (asked.push([url, init]), Promise.resolve(new Response('{}'))),
    });
    expect(asked.map(([url]) => url)).toEqual(['https://sign-in.test/me?repo=me/hands-on']);
    expect(asked[0]?.[1]).toMatchObject({ credentials: 'include', cache: 'no-store' });
    expect(new Headers(asked[0]?.[1].headers).get('X-Hands-On')).toBe('1');
    expect(locked, "waits its turn on the page's own lock").toEqual(['hands-on-worker:me/hands-on']);
  });
  it('signs in with the shared Hands-On app by default', () => {
    const p = player([]);
    p.run();
    expect(shown(p.read('index.html'))).toMatchObject({ signIn: SIGN_IN });
    expect(SIGN_IN.worker).toBe('https://sign-in.hands-on.shyden.co.uk');
  });
  // The version it runs, shown on the page and sent with a bug report (shyden-labs/hands-on#154).
  it('knows the Hands-On version it was built from', () => {
    const p = player([]);
    record({ root: p.root, args: [], now: NOW, logs: join(p.root, 'none'), search: () => '', version: 'v0.5.0' });
    expect(shown(p.read('index.html'))).toMatchObject({ version: 'v0.5.0' });
  });
  it('has no version when it was not built from a release', () => {
    const p = player([]);
    p.run();
    expect(shown(p.read('index.html'))).toMatchObject({ version: '' });
  });
  it('has no repository when it was built anywhere but there', () => {
    const p = player([]);
    p.run();
    expect(shown(p.read('index.html'))).toMatchObject({ repo: '' });
  });
});

describe('recording a result', () => {
  it('starts a log, stamped with the local time, and says what was earned', () => {
    const p = player(undefined);
    const said = p.run(answer({ title: 'First' }));
    expect(JSON.parse(p.read('log.json'))).toMatchObject([{ at: '2026-12-14T10:30', title: 'First' }]);
    expect(said).toContainEqual(expect.stringMatching(/^XP: \+10, total 10\. Medals won: .*Hello, World \(bronze\).* \(\d+ of \d+\)$/));
    expect(said).toContain('Combo: 1 in a row, so +2% XP on the next one');
    expect(said).toContain('Streak: 0 days, 1 of 3 right today, 0 of 2 freezes');
    expect(said).toContainEqual(expect.stringMatching(/^Coder level 1, Spark: 40 XP to level 2$/));
    expect(said).toContainEqual(expect.stringMatching(/^Difficulty 1 of 50, Copyist: up to 3 lines: 1 of 3 right towards the next\./));
  });
  it('keeps the log in order when a result is given its own time', () => {
    const p = player([code({ at: '2026-12-14T09:00' }), code({ at: '2026-12-14T09:00', title: 'Same minute' })]);
    p.run(JSON.stringify(code({ at: '2026-12-13T09:00', title: 'Earlier' })));
    expect((JSON.parse(p.read('log.json')) as Entry[]).map((e) => e.title)).toEqual(['Earlier', 'A piece', 'Same minute']);
    expect(existsSync(join(p.root, 'log.json.new'))).toBe(false);
  });
  it('celebrates the difficulty, the coder level, the day and a badge', () => {
    const said = player(times(2, { at: '2026-12-14T09:00' })).run(answer());
    expect(said).toContain('CELEBRATE, DIFFICULTY UP: 1 to 2 of 50');
    expect(said).toContain('CELEBRATE, TODAY COUNTS: 1-day streak');
    expect(player(times(3)).run(answer())).toContain('CELEBRATE, CODER LEVEL UP: 1 to 2, Spark');
    expect(player([]).run(answer()).join('\n')).toMatch(/CELEBRATE, BADGE UNLOCKED: .+\. .+/);
  });
  it('says when the difficulty drops', () => {
    expect(player(times(3)).run(answer({ ok: false }))).toContain('DIFFICULTY DOWN: 2 to 1 of 50');
  });
  it('says when no medal was won', () => {
    const said = player(times(3, { ok: false })).run(answer({ ok: false }));
    expect(said.join('\n')).toMatch(/XP: \+0, total \d+\. Medals won: none this time/);
  });
  it('accepts a check question', () => {
    expect(player([]).run('{"kind":"check","ok":true,"project":"demo","title":"What does await do?"}').join('\n')).toContain(
      'XP: +1, total 1',
    );
  });
  it('accepts a step run by hand', () => {
    expect(player([]).run('{"kind":"action","ok":true,"project":"demo","title":"Pushed it"}').join('\n')).toContain('XP: +5, total 5');
  });
  it.each([
    ['{"kind":"poem"}', 'kind is code, action or check'],
    ['[]', 'kind is code, action or check'],
    ['null', 'kind is code, action or check'],
    ['{"kind":"action","ok":"yes"}', 'ok is true or false'],
    ['{"kind":"action","ok":true,"project":"demo"}', 'project and title are needed'],
    [answer({ language: 'Klingon' }), `language is one of ${LANGUAGES.join(', ')}`],
    [answer({ topics: ['juggling'] }), 'topics are bugfix,'],
    [answer({ lines: 1.5 }), 'lines and blanks are whole numbers'],
    ['{"kind":"code","ok":true,"project":"a","title":"b","language":"CSS","lines":1}', 'lines and blanks are whole numbers'],
    [answer().replace(/}$/, ',"alternative":"both"}'), 'alternative is mine or claude'],
  ])('refuses %s', (entry, why) => {
    const p = player([]);
    expect(() => p.run(entry)).toThrow(why);
    expect(p.read('log.json')).toBe('[]');
  });
});

describe('the built page', () => {
  it('carries the progress and the functions it runs, and cannot be broken out of', () => {
    const p = player([code({ title: '</script><b>' })]);
    p.run();
    const html = p.read('index.html');
    expect(shown(html)).toMatchObject({
      xp: 10,
      worn: '',
      held: {},
      updated: expect.stringMatching(/^14 December 2026 at 10:30 \S+$/) as string,
    });
    for (const name of ['streakOf', 'heldUntilChecked', 'addResult', 'dayDetail']) expect(html).toContain(`function ${name}(`);
    expect(html).toContain('aria-label="Player"');
    expect(html).not.toContain('</script><b>');
  });
  it('gives no hidden medal away until it is won', () => {
    const p = player([code()]);
    p.run();
    const { achievements } = shown(p.read('index.html')) as { achievements: { id: string; on: string; hidden?: boolean; name: string }[] };
    const secret = achievements.filter((a) => a.hidden && !a.on);
    expect(secret.length).toBeGreaterThan(20);
    expect(new Set(secret.map((a) => a.name))).toEqual(new Set(['Hidden']));
  });
  it('shows the saved picture and the badge being worn', () => {
    const p = player([], { 'photo.jpg': 'x', 'badge.txt': 'galaxy\n' });
    p.run();
    expect(p.read('index.html')).toContain('src="data:image/jpeg;base64,eA=="');
    expect(shown(p.read('index.html'))).toMatchObject({ worn: 'galaxy' });
  });
});

it('only rebuilds the page when asked to publish', () => {
  const p = player([code()]);
  p.run('--publish');
  expect(JSON.parse(p.read('log.json'))).toHaveLength(1);
});

describe('choosing a badge', () => {
  const chosen = () => player([code()]);
  it('wears one that has been won', () => {
    const p = chosen();
    expect(p.run('--badge', 'first-light')).toContain('Wearing First Light');
    expect(shown(p.read('index.html'))).toMatchObject({ worn: 'first-light' });
  });
  it('takes it off again', () => {
    const p = chosen();
    p.run('--badge', 'first-light');
    expect(p.run('--badge')).toContain('Wearing no badge');
    expect(shown(p.read('index.html'))).toMatchObject({ worn: '' });
  });
  it.each(['crown', 'nonsense'])('refuses %s, which has not been won', (id) => {
    const p = chosen();
    expect(() => p.run('--badge', id)).toThrow('badges won so far: first-light');
    expect(existsSync(join(p.root, 'badge.txt'))).toBe(false);
  });
});

it.each([
  [{ 'player.json': '{"name":"Ada <3"}' }, 'Ada &lt;3'],
  [{}, 'Player'],
])('names the player on the page and the card: %j', (files, name) => {
  const p = player([], files);
  p.run();
  expect(p.read('index.html')).toContain(`<title>${name}</title><h1>${name}</h1>`);
  expect(p.read('index.html')).toContain(`aria-label="${name}"`);
  expect(p.read('card.svg')).toContain(`>${name}<`);
});

it('draws the player card, with the picture, the badge and the medals won', () => {
  const p = player(times(3), { 'photo.jpg': 'x', 'badge.txt': 'first-light' });
  p.run();
  const card = p.read('card.svg');
  expect(card).toContain('data:image/jpeg;base64,eA==');
  expect(card).toContain('data:image/svg+xml;base64,');
  expect(card).toContain('>2 of 50, Copyist<');
});

describe('suspended days', () => {
  const limits = (...days: string[]) => ({
    'limits.json': JSON.stringify({ looked: 0, days: Object.fromEntries(days.map((day) => [day, 'waiting'])) }),
  });
  it('asks about work done without the AI on a day before today', () => {
    const p = player([code({ at: '2026-12-11T10:00' })], limits('2026-12-13', '2026-12-12', '2026-12-14'));
    expect(p.run().join('\n')).toMatch(/^CHECK FOR WORK DONE WITHOUT THE AI: suspended on 2026-12-12, 2026-12-13\. /m);
    expect(p.run('--checked').join('\n')).not.toContain('CHECK FOR WORK');
  });
  it('says the streak is safe when today is suspended', () => {
    expect(player([], limits('2026-12-14')).run()).toContain('Suspended today: the usage limit was reached, so the streak is safe');
  });
});

describe('the platinum medal', () => {
  it('is celebrated when a result wins it', async () => {
    const { celebrations } = await import('../../../game/recorder.ts');
    const won = { before: 1, after: 1, coderBefore: 1, coderAfter: 1, streakDay: false, medals: ['The Whole Sky (platinum)'] };
    expect(celebrations(won, { title: 'Spark', streak: 0 })).toEqual(['CELEBRATE, THE PLATINUM MEDAL: every other medal has been won']);
  });
});

describe('the whole history (shyden-labs/hands-on#64)', () => {
  it('keeps every answer, in the log and in what the page is given, however long it grows', () => {
    const log = Array.from({ length: 100 }, (_, i) => code({ title: `Answer ${i + 1}` }));
    const p = player(log);
    p.run();
    expect(JSON.parse(p.read('log.json'))).toHaveLength(100);
    const { entries } = shown(p.read('index.html')) as { entries: { title: string }[] };
    expect(entries.map((entry) => entry.title)).toEqual(log.map((entry) => entry.title));
  });
});

describe("the languages come from the player's saved list (shyden-labs/hands-on#40)", () => {
  const saved = ['Kotlin', 'Markdown', 'TypeScript'];
  it('takes a language from the saved list', () => {
    const p = player([], { 'languages.json': JSON.stringify(saved) });
    p.run(answer({ language: 'Kotlin' }));
    expect((JSON.parse(p.read('log.json')) as Entry[]).map((e) => e.language)).toEqual(['Kotlin']);
  });
  it('refuses a language the projects do not use, naming the ones they do, and records nothing', () => {
    const p = player([], { 'languages.json': JSON.stringify(saved) });
    expect(() => p.run(answer({ language: 'CSS' }))).toThrow('language is one of Kotlin, Markdown, TypeScript');
    expect(JSON.parse(p.read('log.json'))).toEqual([]);
  });
  it('never scans on its own: recording needs no network (Shyden, 2026-12-13: refresh on request)', () => {
    const p = player([], { 'languages.json': JSON.stringify(saved) });
    p.run(answer({ language: 'Markdown' }));
    expect(JSON.parse(p.read('languages.json'))).toEqual(saved);
  });
});

describe("a result's hands-on mode (shyden-labs/hands-on#41)", () => {
  const recorded = (mode: 'auto' | 'partial' | 'full' | undefined, result: string) => {
    const p = player([]);
    record({ root: p.root, args: [result], now: NOW, logs: join(p.root, 'none'), search: () => '', ...(mode && { mode }) });
    return (JSON.parse(p.read('log.json')) as Entry[])[0]?.mode;
  };
  it('is the mode of the session that records it', () => {
    expect(recorded('full', answer())).toBe('full');
    expect(recorded('partial', answer())).toBe('partial');
  });
  it('is left out when no mode is known', () => {
    expect(recorded(undefined, answer())).toBeUndefined();
  });
  it('can be named by the result itself, such as for work done on another day', () => {
    expect(recorded('full', answer({ mode: 'partial' }))).toBe('partial');
  });
  it('is refused when it is no mode', () => {
    const p = player([]);
    expect(() => p.run(JSON.stringify({ ...(JSON.parse(answer()) as object), mode: 'half' }))).toThrow('mode is auto, partial or full');
  });
});

describe('recording a result (shyden-labs/hands-on#331)', () => {
  // MDN, Number.prototype.toLocaleString: for many numbers, one Intl.NumberFormat and its format() are faster than
  // toLocaleString, which sets its formatting up again on every call (about 150 calls a recording, measured).
  it('formats no number with toLocaleString, so a recording stays fast on a busy laptop', () => {
    const p = player([]);
    const each = vi.spyOn(Number.prototype, 'toLocaleString');
    try {
      p.run(answer());
      expect(each).not.toHaveBeenCalled();
    } finally {
      each.mockRestore();
    }
  });
});
