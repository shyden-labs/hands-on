import { describe, expect, it } from 'vitest';
import { update } from '../../../game/update.ts';

/** A copy to update: its answers to each command, and what was run and said. */
function copy(replies: Record<string, string | Error> = {}) {
  const ran: string[] = [];
  const said: string[] = [];
  // The copy's files the update reads and writes, by path in the copy.
  const files: Record<string, string> = { '.github/dependabot.yml': "  - package-ecosystem: 'npm'\n    open-pull-requests-limit: 10\n" };
  const answers = {
    'git remote': 'https://github.com/ada/my-game.git\n',
    'gh release view': 'v0.10.0\n',
    'git diff --cached': new Error('1'),
    ...replies,
  };
  const worked = update({
    say: (line) => void said.push(line),
    read: (path) => files[path] ?? '',
    save: (path, text) => void (files[path] = text),
    run: (command, args) => {
      const call = [command, ...args].join(' ');
      ran.push(call);
      const answer = Object.entries(answers).find(([start]) => call.startsWith(start))?.[1] ?? '';
      if (answer instanceof Error) throw answer;
      return answer;
    },
  });
  return { worked, ran, said, files };
}

describe('updating a copy', () => {
  it('replaces the code with the newest approved version, as one commit, and has the page rebuilt from it', () => {
    const { worked, ran, said, files } = copy();
    expect(worked).toBe(true);
    // A copy runs no Dependabot version updates (shyden-labs/hands-on#98).
    expect(files['.github/dependabot.yml']).toBe("  - package-ecosystem: 'npm'\n    open-pull-requests-limit: 0\n");
    expect(ran).toEqual([
      'git remote get-url origin',
      'git status --porcelain',
      'gh release view --repo shyden-labs/hands-on --json tagName --jq .tagName',
      'git fetch --depth 1 https://github.com/shyden-labs/hands-on refs/tags/v0.10.0',
      'git read-tree --reset -u FETCH_HEAD',
      'git add .github/dependabot.yml',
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
    ['when there is no version yet', { 'gh release view': new Error('release not found') }, 'release not found'],
    ['anything that is not a version', { 'gh release view': 'main\n' }, 'is not a version'],
    ['and says why when a step fails', { 'git push': new Error('no network') }, 'no network'],
  ])('refuses %s', (_, replies, why) => {
    const { worked, ran, said } = copy(replies);
    expect(worked).toBe(false);
    expect(said.at(-1)).toContain(why);
    expect(ran.join('\n')).not.toContain('gh release create');
  });
});
