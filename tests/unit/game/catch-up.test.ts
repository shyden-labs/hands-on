import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { catchUp } from '../../../game/catch-up.ts';
import { withoutTsComments } from '../source-text.ts';

/**
 * Before recording, the copy on the laptop takes what was merged into its main on GitHub (shyden-labs/hands-on#77): the
 * answers each command gives, and what was run and said. An Error answer is a command that failed.
 */
function laptop(replies: Record<string, string | Error> = {}) {
  const ran: string[] = [];
  const said: string[] = [];
  const answers: Record<string, string | Error> = {
    'git remote get-url origin': 'https://github.com/ada/my-game.git\n',
    'git rev-parse --abbrev-ref HEAD': 'main\n',
    'git status --porcelain --untracked-files=no': '',
    'git fetch': '',
    'git rev-parse HEAD': 'aaaaaaa1111111\n',
    'git rev-parse origin/main': 'bbbbbbb2222222\n',
    'git merge-base --is-ancestor': '',
    'git merge --ff-only': '',
    ...replies,
  };
  catchUp({
    say: (line) => void said.push(line),
    run: (command, args) => {
      const call = [command, ...args].join(' ');
      ran.push(call);
      const answer = Object.entries(answers).find(([start]) => call.startsWith(start))?.[1] ?? '';
      if (answer instanceof Error) throw answer;
      return answer;
    },
  });
  return { ran, said };
}

describe('the laptop takes a merged update before recording', () => {
  it('fast-forwards main to the one on GitHub and says so in one line', () => {
    const { ran, said } = laptop();
    expect(ran).toContain('git fetch --quiet origin main');
    expect(ran).toContain('git merge --ff-only --quiet origin/main');
    expect(said).toEqual(['Took the update merged on GitHub (bbbbbbb) before recording.']);
  });

  it('does nothing and says nothing when main is already the one on GitHub', () => {
    const { ran, said } = laptop({ 'git rev-parse origin/main': 'aaaaaaa1111111\n' });
    expect(ran.some((call) => call.startsWith('git merge --ff-only'))).toBe(false);
    expect(said).toEqual([]);
  });

  it('never runs in the original repository', () => {
    const { ran, said } = laptop({ 'git remote get-url origin': 'git@github.com:shyden-labs/hands-on.git\n' });
    expect(ran).toEqual(['git remote get-url origin']);
    expect(said).toEqual([]);
  });

  it('records quietly when the folder has no GitHub copy to follow (no origin)', () => {
    const { ran, said } = laptop({ 'git remote get-url origin': new Error("error: No such remote 'origin'") });
    expect(ran).toEqual(['git remote get-url origin']);
    expect(said).toEqual([]);
  });

  it('keeps the laptop’s own changes, and says why it did not update', () => {
    const { ran, said } = laptop({ 'git status --porcelain --untracked-files=no': ' M game/engine.ts\n' });
    expect(ran.some((call) => call.startsWith('git merge'))).toBe(false);
    expect(said).toEqual(['Not updated from GitHub: this copy has changes of its own. Recording as before.']);
  });

  it('says why when the copy is on another branch than main', () => {
    const { ran, said } = laptop({ 'git rev-parse --abbrev-ref HEAD': 'my-idea\n' });
    expect(ran.some((call) => call.startsWith('git merge'))).toBe(false);
    expect(said).toEqual(['Not updated from GitHub: this copy is on my-idea, not main. Recording as before.']);
  });

  it('says why when the local main has commits GitHub does not', () => {
    const { ran, said } = laptop({ 'git merge-base --is-ancestor': new Error('exit 1') });
    expect(ran.some((call) => call.startsWith('git merge --ff-only'))).toBe(false);
    expect(said).toEqual(['Not updated from GitHub: this main has commits of its own. Recording as before.']);
  });

  it('records as before when GitHub cannot be reached, and says so', () => {
    const { ran, said } = laptop({ 'git fetch': new Error('Could not resolve host: github.com') });
    expect(ran.some((call) => call.startsWith('git merge'))).toBe(false);
    expect(said).toEqual(['Not updated from GitHub: it could not be reached. Recording as before.']);
  });

  it('never throws, whatever git does', () => {
    expect(() => laptop({ 'git merge --ff-only': new Error('fatal: not possible to fast-forward') })).not.toThrow();
    const { said } = laptop({ 'git merge --ff-only': new Error('fatal: not possible to fast-forward\nhint: diverged') });
    expect(said).toEqual(['Not updated from GitHub: git refused the update (fatal: not possible to fast-forward). Recording as before.']);
  });

  // record.mjs is the entry point every session runs; it loads the recorder only after the update, so the newest code records.
  it('runs before a result is recorded, and the recorder is loaded only after it', () => {
    const code = withoutTsComments(readFileSync('record.mjs', 'utf8'));
    expect(code).not.toMatch(/^import .*game\/recorder\.ts/m);
    const update = code.indexOf('catchUp(');
    const load = code.indexOf("await import('./game/recorder.ts')");
    expect(update).toBeGreaterThan(-1);
    expect(load).toBeGreaterThan(update);
  });
});
