import { describe, expect, it } from 'vitest';
import { newest, update } from '../../../game/update.ts';

const TAGS = ['a\trefs/tags/v0.2.0', 'b\trefs/tags/v0.10.0', 'c\trefs/tags/v0.9.1', 'd\trefs/tags/v1.0.0-rc.1', 'e\trefs/tags/junk'].join(
  '\n',
);

/** A copy to update: its answers to each command, and what was run and said. */
function copy(replies: Record<string, string | Error> = {}) {
  const ran: string[] = [];
  const said: string[] = [];
  const answers = {
    'git remote': 'https://github.com/ada/my-game.git\n',
    'git ls-remote': TAGS,
    'git diff --cached': new Error('1'),
    ...replies,
  };
  const worked = update({
    say: (line) => void said.push(line),
    run: (command, args) => {
      const call = [command, ...args].join(' ');
      ran.push(call);
      const answer = Object.entries(answers).find(([start]) => call.startsWith(start))?.[1] ?? '';
      if (answer instanceof Error) throw answer;
      return answer;
    },
  });
  return { worked, ran, said };
}

it('knows the newest version, and passes over anything that is not one', () => {
  expect(newest(TAGS)).toBe('v0.10.0');
  expect(newest('')).toBeUndefined();
});

describe('updating a copy', () => {
  it('replaces the code with the newest version, as one commit, and has the page rebuilt from it', () => {
    const { worked, ran, said } = copy();
    expect(worked).toBe(true);
    expect(ran).toEqual([
      'git remote get-url origin',
      'git status --porcelain',
      'git ls-remote --tags --refs https://github.com/shyden-labs/hands-on',
      'git fetch --depth 1 https://github.com/shyden-labs/hands-on refs/tags/v0.10.0',
      'git read-tree --reset -u FETCH_HEAD',
      'git diff --cached --quiet HEAD',
      'git commit --message Update to v0.10.0',
      'git push origin HEAD',
      'gh release create v0.10.0 --title v0.10.0 --notes Updated from shyden-labs/hands-on.',
      'npm ci',
      'node record.mjs --publish',
    ]);
    expect(said.at(-1)).toBe('Updated to v0.10.0. Your results, picture and settings are as they were.');
  });
  it('stops when the copy already has it', () => {
    const { worked, ran, said } = copy({ 'git diff --cached': '' });
    expect(worked).toBe(true);
    expect(ran.join('\n')).not.toContain('git commit');
    expect(said.at(-1)).toBe('Already at v0.10.0, the newest version.');
  });
  it.each([
    ['in the original, not a copy', { 'git remote': 'https://github.com/shyden-labs/hands-on.git\n' }, 'This is the original'],
    ['with unsaved changes, so none are lost', { 'git status': ' M game/engine.ts\n' }, 'Commit or undo your own changes first'],
    ['when there is no version yet', { 'git ls-remote': '' }, 'There is no version to update to yet'],
    ['and says why when a step fails', { 'git push': new Error('no network') }, 'no network'],
  ])('refuses %s', (_, replies, why) => {
    const { worked, ran, said } = copy(replies);
    expect(worked).toBe(false);
    expect(said.at(-1)).toContain(why);
    expect(ran.join('\n')).not.toContain('gh release');
  });
});
