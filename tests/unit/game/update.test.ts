import { describe, expect, it } from 'vitest';
import { updateByHand } from '../../../game/follow.ts';

/**
 * npm run update on a copy (shyden-labs/hands-on#142): its answers to each command, and what was run and said. A list
 * of answers is given one per call, so a pull request can be open on the first look and merged on the next.
 */
function copy(replies: Record<string, string | Error | string[]> = {}) {
  const ran: string[] = [];
  const said: string[] = [];
  const files: Record<string, string> = { '.github/dependabot.yml': "  - package-ecosystem: 'npm'\n    open-pull-requests-limit: 10\n" };
  const answers: Record<string, string | Error | string[]> = {
    'git remote': 'https://github.com/ada/my-game.git\n',
    'gh release view --repo': 'v0.11.0\n',
    'gh release view --json': 'v0.10.0\n',
    'git rev-parse --abbrev-ref HEAD': 'main\n',
    // main before and after the update: it moves when the update merges.
    'git rev-parse refs/heads/main': ['old111\n', 'new222\n'],
    'gh pr list': '[]\n',
    'gh pr create': 'https://github.com/ada/my-game/pull/7\n',
    'git rev-parse HEAD': 'abc123\n',
    'gh api repos/{owner}/{repo} --jq .allow_auto_merge': 'true\n',
    'gh pr view 7 --json statusCheckRollup': '{"statusCheckRollup":[]}\n',
    'gh pr view 7 --json state': ['OPEN\n', 'MERGED\n'],
    'gh pr view 7 --json url': 'https://github.com/ada/my-game/pull/7\n',
    ...replies,
  };
  const worked = updateByHand({
    env: {},
    say: (line) => void said.push(line),
    read: (path) => files[path] ?? '',
    save: (path, text) => void (files[path] = text),
    wait: () => undefined,
    run: (command, args) => {
      const call = [command, ...args].join(' ');
      ran.push(call);
      const answer = Object.entries(answers).find(([start]) => call.startsWith(start))?.[1] ?? '';
      const next = Array.isArray(answer) ? (answer.length > 1 ? answer.shift() : answer[0]) : answer;
      if (next instanceof Error) throw next;
      return next ?? '';
    },
  });
  return { worked, ran, said, files };
}

describe('npm run update', () => {
  // A set-up copy's main takes changes only by pull request, so a direct push is refused (measured, shyden-labs/hands-on#142).
  it('takes the newest release through its own pull request, as the install does, never by a push to main', () => {
    const { worked, ran, said, files } = copy();
    expect(worked).toBe(true);
    expect(files['.github/dependabot.yml']).toBe("  - package-ecosystem: 'npm'\n    open-pull-requests-limit: 0\n");
    expect(ran).toContain('gh pr merge 7 --match-head-commit abc123 --auto --squash');
    expect(ran).not.toContain('git push origin HEAD');
    expect(ran.join('\n')).not.toContain('gh release create');
    // Once merged, this computer's copy gets the new release's packages and the results are published again.
    expect(ran.slice(-2)).toEqual(['npm ci', 'node record.mjs --publish']);
    expect(said.slice(-2)).toEqual(['Your copy is now on v0.11.0.', 'Your results, picture and settings are as they were.']);
  });

  it('changes nothing more when the copy has the newest release', () => {
    const { worked, ran, said } = copy({ 'gh release view --json': 'v0.11.0\n', 'git rev-parse refs/heads/main': 'old111\n' });
    expect(worked).toBe(true);
    expect(ran).not.toContain('npm ci');
    expect(said).toEqual(['Your copy is on the newest version, v0.11.0.']);
  });

  it('refuses in the original, which is not a copy', () => {
    const { worked, ran, said } = copy({ 'git remote': 'https://github.com/shyden-labs/hands-on.git\n' });
    expect(worked).toBe(false);
    expect(ran).toEqual(['git remote get-url origin']);
    expect(said).toEqual(['This is the original, not a copy of it.']);
  });

  it('refuses a newest release that is not a version', () => {
    const { worked, ran, said } = copy({ 'gh release view --repo': 'main\n' });
    expect(worked).toBe(false);
    expect(said.at(-1)).toBe('The newest release, main, is not a version.');
    expect(ran.join('\n')).not.toContain('gh pr create');
  });

  it('stops without reinstalling when the update does not merge', () => {
    const { worked, ran } = copy({ 'gh pr view 7 --json state': 'CLOSED\n' });
    expect(worked).toBe(false);
    expect(ran).not.toContain('npm ci');
  });

  it('says why when a step after the merge fails', () => {
    const { worked, said } = copy({ 'npm ci': new Error('no network') });
    expect(worked).toBe(false);
    expect(said.at(-1)).toBe('no network');
  });
});
