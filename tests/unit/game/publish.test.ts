import { describe, expect, it } from 'vitest';
import { publish } from '../../../game/publish.ts';

/** Runs nothing: answers each command from `replies`, and keeps what was asked. */
function shell(replies: Record<string, string | Error> = {}) {
  const asked: string[] = [];
  const run = (command: string, args: string[], input = '') => {
    const call = [command, ...args].join(' ');
    asked.push(input ? `${call} < ${input}` : call);
    const reply = Object.entries(replies).find(([start]) => call.startsWith(start))?.[1] ?? '';
    if (reply instanceof Error) throw reply;
    return reply;
  };
  return { asked, run };
}
const on = { 'git config': 'true\n', 'git hash-object': 'blob1\n', 'git mktree': 'tree1\n', 'git commit-tree': 'commit2\n' };
const has = (name: string) => ['log.json', 'photo.jpg'].includes(name);

describe('publishing the results', () => {
  it('does nothing until it is turned on', () => {
    const { asked, run } = shell({ 'git config': new Error('exit 1') });
    expect(publish({ run, has })).toEqual([]);
    expect(asked).toEqual(['git config --get hands-on.publish']);
  });
  it('adds one commit of the files that exist to the results branch, without touching the checkout, and rebuilds the page', () => {
    const { asked, run } = shell({ ...on, 'git ls-remote': 'commit1\trefs/heads/results\n' });
    expect(publish({ run, has })).toEqual(['The public page is being updated']);
    expect(asked).toEqual([
      'git config --get hands-on.publish',
      'git ls-remote origin refs/heads/results',
      'git fetch --quiet origin refs/heads/results',
      'git ls-tree refs/hands-on/published',
      'git ls-tree commit1',
      'git hash-object -w log.json',
      'git hash-object -w photo.jpg',
      'git mktree < 100644 blob blob1\tlog.json\n100644 blob blob1\tphoto.jpg\n',
      'git commit-tree tree1 -p commit1 -m Record a result',
      'git push --quiet origin commit2:refs/heads/results',
      'git update-ref refs/hands-on/published commit2',
      'gh workflow run pages.yml --ref main',
    ]);
  });
  it('starts the results branch when there is none', () => {
    const { asked, run } = shell(on);
    publish({ run, has });
    expect(asked).toContain('git commit-tree tree1 -m Record a result');
    expect(asked.join('\n')).not.toContain('git fetch');
  });
  it.each([
    ['takes a picture saved from the page since the last publish', '100644 blob old\tphoto.jpg\n', true],
    ['takes a picture saved from the page when this laptop has never published', new Error('no such ref'), true],
    ['keeps its own picture when the page has not changed it', '100644 blob new\tphoto.jpg\n', false],
  ])('%s', (_name, published, taken) => {
    const { asked, run } = shell({
      ...on,
      'git ls-remote': 'commit1\trefs/heads/results\n',
      'git ls-tree refs/hands-on/published': published,
      'git ls-tree commit1': '100644 blob new\tphoto.jpg\n100644 blob changed\tlog.json\n',
    });
    publish({ run, has });
    const restored = asked.filter((call) => call.startsWith('git restore'));
    expect(restored).toEqual(taken ? ['git restore --source=commit1 --worktree -- photo.jpg'] : []);
  });
  it('never takes a link saved in place of a picture, which could lead to any file on this laptop', () => {
    const { asked, run } = shell({
      ...on,
      'git ls-remote': 'commit1\trefs/heads/results\n',
      'git ls-tree commit1': '120000 blob link\tphoto.jpg\n',
    });
    publish({ run, has });
    expect(asked.join('\n')).not.toContain('git restore');
  });
  it('says so when the page could not be updated, and keeps the result', () => {
    const { run } = shell({ ...on, 'git push': new Error('rejected\nlong detail') });
    expect(publish({ run, has })).toEqual(['THE PUBLIC PAGE WAS NOT UPDATED: rejected. The result itself is saved.']);
  });
});
