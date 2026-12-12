import { describe, expect, it } from 'vitest';
import { RESULTS } from '../../../game/publish.ts';
import { setUp } from '../../../game/setup.ts';

interface Setting {
  answers?: string[];
  fails?: Record<string, string>;
  origin?: string;
}
/** A copy of the repository being set up: what was asked, run, written and said. */
function copy({ answers = ['Ada', ' Learning Rust ', '', '', '2'], fails = {}, origin = 'https://github.com/ada/hands-on' }: Setting = {}) {
  const ran: string[] = [];
  const asked: string[] = [];
  const said: string[] = [];
  const files: Record<string, string> = {};
  const replies = [...answers];
  const setting = setUp({
    zone: 'Europe/London',
    ask: (question) => {
      asked.push(question);
      return Promise.resolve(replies.shift() ?? '');
    },
    say: (line) => void said.push(line),
    write: (name, text) => void (files[name] = text),
    run: (command, args) => {
      const call = [command, ...args].join(' ');
      ran.push(call);
      const why = Object.entries(fails).find(([start]) => call.startsWith(start))?.[1];
      if (why) throw new Error(why);
      return call === 'git remote get-url origin' ? `${origin}\n` : '';
    },
  });
  return { asked, ran, said, files, done: setting };
}

/** What pressing Enter at every choice saves, for a player who picked OpenAI Codex. */
const DEFAULTS = {
  call: 'Ada',
  ai: 'codex',
  mode: 'ask',
  fullyHandsOn: 'read-and-check',
  notify: 'fully-auto',
  sound: true,
};
/** The player's choices: kept on their own machine for the AI, never published (they may include pronouns). */
const choices = (files: Record<string, string>) => JSON.parse(files['choices.json'] ?? '') as Record<string, unknown>;

describe('setting up a copy', () => {
  it('makes the copy belong to its new owner, and publishes their page', async () => {
    const { done, files, ran, said } = copy();
    expect(await done).toBe(true);
    expect(JSON.parse(files['player.json'] ?? '')).toEqual({ name: 'Ada', zone: 'Europe/London', about: 'Learning Rust' });
    expect(choices(files)).toEqual(DEFAULTS);
    expect(ran).toEqual([
      'git remote get-url origin',
      'gh auth status',
      'gh api --method POST repos/{owner}/{repo}/pages -f build_type=workflow',
      'gh release view v0.1.0',
      'git config hands-on.publish true',
      'node record.mjs --publish',
    ]);
    expect(said.at(-1)).toContain('Ready, Ada');
  });
  it.each(['https://github.com/shyden-labs/hands-on.git', 'git@github.com:shyden-labs/hands-on.git'])(
    'changes nothing in the original, %s',
    async (origin) => {
      const { done, files, ran, said } = copy({ origin });
      expect(await done).toBe(false);
      expect(ran).toEqual(['git remote get-url origin']);
      expect(files).toEqual({});
      expect(said).toEqual(['This is the original, not a copy of it. Run this in your copy.']);
    },
  );
  it('makes the first release when there is none', async () => {
    const { done, ran } = copy({ fails: { 'gh release view': 'release not found' } });
    await done;
    expect(ran).toContain('gh release create v0.1.0 --title v0.1.0 --notes The first version of this copy.');
  });
  it('needs no line about the player', async () => {
    const { done, files } = copy({ answers: ['Ada', ' ', '', '', '2'] });
    await done;
    expect(JSON.parse(files['player.json'] ?? '')).toEqual({ name: 'Ada', zone: 'Europe/London' });
  });
  it('asks again until it has a name', async () => {
    const { done, files } = copy({ answers: ['', '   ', ' Grace ', '', '', '', '2'] });
    await done;
    expect(JSON.parse(files['player.json'] ?? '')).toEqual({ name: 'Grace', zone: 'Europe/London' });
    expect(choices(files)['call']).toBe('Grace');
  });
  it('carries on when Pages is already on', async () => {
    const { done } = copy({ fails: { 'gh api': 'gh: GitHub Pages is already enabled. (HTTP 409)' } });
    expect(await done).toBe(true);
  });
  it.each([
    ['gh auth status', 'not logged in', 'Sign in to GitHub first'],
    ['gh api', 'HTTP 403', 'Turning on GitHub Pages'],
    ['node record.mjs', 'no network', 'Publishing the page'],
  ])('stops and says what to do when "%s" fails', async (start, why, says) => {
    const { done, said } = copy({ fails: { [start]: why } });
    expect(await done).toBe(false);
    expect(said.at(-1)).toContain(says);
    expect(said.at(-1)).toContain(why);
  });

  it('asks every personal choice, in order, saying what Enter does', async () => {
    const { asked, done } = copy();
    await done;
    expect(asked).toEqual([
      'What name should your page show? ',
      'A line about you, shown under your name (press Enter for none): ',
      'What should the AI call you? (press Enter for Ada) ',
      'Your pronouns, such as she/her, he/him or they/them (press Enter to skip; the AI then uses they/them): ',
      'Which coding AI do you use?\n  1. Claude Code\n  2. OpenAI Codex\n  3. Cursor\n  4. Gemini CLI\n  5. GitHub Copilot\n  6. Another coding AI\n  7. A chat AI that reads no files\nType its number: ',
      'How hands-on by default?\n  1. Ask me at the start of every session (press Enter)\n  2. Always fully auto: the AI does the work\n  3. Always partially hands-on: I type the code that makes each test pass\n  4. Always fully hands-on: the AI only teaches and checks\nType its number: ',
      'In fully hands-on, what may the AI still do itself?\n  1. Read and run checks (press Enter)\n  2. Only read\n  3. Run checks, and handle tickets, commits and pull requests\nType its number: ',
      'When should the AI notify you that it needs you?\n  1. Only in fully auto, when you may be away (press Enter)\n  2. In every mode\n  3. Never\nType its number: ',
      'Play a sound when the AI needs you? (Y/n) ',
    ]);
  });
  it('saves every choice the player makes', async () => {
    const { done, files } = copy({ answers: ['Ada', '', ' Addy ', ' she/her ', '1', '3', '3', '2', 'n'] });
    expect(await done).toBe(true);
    expect(choices(files)).toEqual({
      call: 'Addy',
      pronouns: 'she/her',
      ai: 'claude-code',
      mode: 'partial',
      fullyHandsOn: 'checks-and-paperwork',
      notify: 'always',
      sound: false,
    });
  });
  it.each([
    ['3', 'cursor'],
    ['4', 'gemini-cli'],
    ['5', 'copilot'],
    ['6', 'other'],
    ['7', 'chat'],
  ])('knows AI number %s as %s', async (pick, ai) => {
    const { done, files } = copy({ answers: ['Ada', '', '', '', pick] });
    await done;
    expect(choices(files)['ai']).toBe(ai);
  });
  it.each([
    ['2', 'auto'],
    ['4', 'full'],
  ])('knows mode number %s as %s', async (pick, mode) => {
    const { done, files } = copy({ answers: ['Ada', '', '', '', '2', pick] });
    await done;
    expect(choices(files)['mode']).toBe(mode);
  });
  it('knows the read-only limit and never notifying', async () => {
    const { done, files } = copy({ answers: ['Ada', '', '', '', '2', '', '2', '3', 'yes'] });
    await done;
    expect(choices(files)).toMatchObject({ fullyHandsOn: 'read', notify: 'never', sound: true });
  });
  it('asks again until the AI is chosen, and when a number is not on the list', async () => {
    const { asked, done, files } = copy({ answers: ['Ada', '', '', '', '', '9', 'two', ' 2 ', '0', ''] });
    await done;
    expect(asked.filter((q) => q.startsWith('Which coding AI'))).toHaveLength(4);
    expect(asked.filter((q) => q.startsWith('How hands-on'))).toHaveLength(2);
    expect(choices(files)).toMatchObject({ ai: 'codex', mode: 'ask' });
  });
  it.each(['no', ' NO ', 'n'])('takes %j as no sound', async (answer) => {
    const { done, files } = copy({ answers: ['Ada', '', '', '', '2', '', '', '', answer] });
    await done;
    expect(choices(files)['sound']).toBe(false);
  });
  it('asks again when the sound answer is neither yes nor no', async () => {
    const { asked, done, files } = copy({ answers: ['Ada', '', '', '', '2', '', '', '', 'maybe', 'N'] });
    await done;
    expect(asked.filter((q) => q.startsWith('Play a sound'))).toHaveLength(2);
    expect(choices(files)['sound']).toBe(false);
  });
  it('never publishes the choices', () => {
    expect(RESULTS).not.toContain('choices.json');
  });
});
