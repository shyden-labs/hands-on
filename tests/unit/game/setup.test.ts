import { describe, expect, it } from 'vitest';
import { setUp } from '../../../game/setup.ts';

interface Setting {
  answers?: string[];
  fails?: Record<string, string>;
  origin?: string;
}
/** A copy of the repository being set up: what was asked, run, written and said. */
function copy({ answers = ['Ada', ' Learning Rust '], fails = {}, origin = 'https://github.com/ada/hands-on' }: Setting = {}) {
  const ran: string[] = [];
  const said: string[] = [];
  const files: Record<string, string> = {};
  const replies = [...answers];
  const setting = setUp({
    zone: 'Europe/London',
    ask: () => Promise.resolve(replies.shift() ?? ''),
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
  return { ran, said, files, done: setting };
}

describe('setting up a copy', () => {
  it('makes the copy belong to its new owner, and publishes their page', async () => {
    const { done, files, ran, said } = copy();
    expect(await done).toBe(true);
    expect(JSON.parse(files['player.json'] ?? '')).toEqual({ name: 'Ada', zone: 'Europe/London', about: 'Learning Rust' });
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
    const { done, files } = copy({ answers: ['Ada', ' '] });
    await done;
    expect(JSON.parse(files['player.json'] ?? '')).toEqual({ name: 'Ada', zone: 'Europe/London' });
  });
  it('asks again until it has a name', async () => {
    const { done, files } = copy({ answers: ['', '   ', ' Grace ', ''] });
    await done;
    expect(JSON.parse(files['player.json'] ?? '')).toEqual({ name: 'Grace', zone: 'Europe/London' });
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
});
