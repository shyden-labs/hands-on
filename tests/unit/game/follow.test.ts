import { describe, expect, it } from 'vitest';
import { afterMerge, bringUp, follow } from '../../../game/follow.ts';

const BODY = 'The newest Hands-On release. It merges by itself once the checks pass. Your results, picture and settings are not touched.';

/** A copy's daily run: its answers to each command (by how the command starts), and what was run and said. */
function day(replies: Record<string, string | Error> = {}, env: Record<string, string | undefined> = { HANDS_ON_UPDATE_TOKEN: 'secret' }) {
  const ran: string[] = [];
  const said: string[] = [];
  // The copy's files the update reads and writes, by path in the copy.
  const files: Record<string, string> = { '.github/dependabot.yml': "  - package-ecosystem: 'npm'\n    open-pull-requests-limit: 10\n" };
  const answers: Record<string, string | Error> = {
    'git remote': 'https://github.com/ada/hands-on.git\n',
    'gh release view --repo': 'v0.11.0\n',
    'gh release view --json': 'v0.10.0\n',
    'gh pr list': '[]\n',
    'git ls-remote': '',
    // The update's own pull request is acted on by number, and merged only at the commit it pushed
    // (shyden-labs/hands-on#161: a fork's pull request can have the same branch name).
    'gh pr create': 'https://github.com/ada/hands-on/pull/7\n',
    'git rev-parse HEAD': 'abc123\n',
    ...replies,
  };
  const worked = follow({
    env,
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

const OPENS = [
  'gh pr create --head update/v0.11.0 --title chore: update to v0.11.0 (Refs shyden-labs/hands-on#66) --body ' + BODY,
  'gh pr merge 7 --match-head-commit abc123 --auto --squash',
];

describe("a copy's daily look for a newer release", () => {
  it('does nothing when the copy already has the newest release', () => {
    const { worked, ran, said } = day({ 'gh release view --json': 'v0.11.0\n' });
    expect(worked).toBe(true);
    expect(ran).toEqual([
      'git remote get-url origin',
      'gh release view --repo shyden-labs/hands-on --json tagName --jq .tagName',
      'gh release view --json tagName --jq .tagName',
    ]);
    expect(said.at(-1)).toBe('Already at v0.11.0, the newest version.');
  });

  it('never goes back to an older release', () => {
    const { worked, ran, said } = day({ 'gh release view --json': 'v0.12.0\n' });
    expect(worked).toBe(true);
    expect(ran.join('\n')).not.toContain('gh pr');
    expect(said.at(-1)).toBe('Already at v0.12.0, the newest version.');
  });

  it('opens one pull request that merges itself once the checks pass', () => {
    const { worked, ran, said, files } = day();
    expect(worked).toBe(true);
    // A copy runs no Dependabot version updates (shyden-labs/hands-on#98).
    expect(files['.github/dependabot.yml']).toBe("  - package-ecosystem: 'npm'\n    open-pull-requests-limit: 0\n");
    expect(ran.slice(3)).toEqual([
      'gh pr list --head update/v0.11.0 --state all --json number,state,isCrossRepository',
      'git ls-remote --heads origin update/v0.11.0',
      'git switch --force-create update/v0.11.0',
      'git fetch --depth 1 https://github.com/shyden-labs/hands-on refs/tags/v0.11.0',
      'git read-tree --reset -u FETCH_HEAD',
      'git add .github/dependabot.yml',
      'git commit --message chore: update to v0.11.0 (Refs shyden-labs/hands-on#66)',
      'git push origin update/v0.11.0',
      'git rev-parse HEAD',
      ...OPENS,
    ]);
    expect(said.at(-1)).toBe('Opened the update to v0.11.0. It merges by itself once the checks pass.');
  });

  it('compares versions as numbers, so v0.11.0 is newer than v0.9.0', () => {
    const { worked, ran } = day({ 'gh release view --json': 'v0.9.0\n' });
    expect(worked).toBe(true);
    expect(ran.slice(-2)).toEqual(OPENS);
  });

  it('treats a copy with no release yet as older', () => {
    const { worked, ran } = day({ 'gh release view --json': new Error('release not found') });
    expect(worked).toBe(true);
    expect(ran.slice(-2)).toEqual(OPENS);
  });

  it('never opens a second pull request for the same release', () => {
    const { worked, ran, said } = day({ 'gh pr list': '[{"number":7,"state":"OPEN","isCrossRepository":false}]\n' });
    expect(worked).toBe(true);
    expect(ran.at(-1)).toBe('gh pr list --head update/v0.11.0 --state all --json number,state,isCrossRepository');
    expect(said.at(-1)).toBe('The update to v0.11.0 is already open, waiting for its checks.');
  });

  it('leaves a release the owner declined', () => {
    const { worked, ran, said } = day({ 'gh pr list': '[{"number":7,"state":"CLOSED","isCrossRepository":false}]\n' });
    expect(worked).toBe(true);
    expect(ran.join('\n')).not.toContain('git push');
    expect(said.at(-1)).toBe('The update to v0.11.0 was closed without merging, so it is left alone. npm run update takes it by hand.');
  });

  it('says so when gh gives no pull request back', () => {
    const { worked, ran, said } = day({ 'gh pr create': 'nothing\n' });
    expect(worked).toBe(false);
    expect(ran.filter((call) => call.startsWith('gh pr merge'))).toEqual([]);
    expect(said.at(-1)).toBe('gh opened no pull request for the update: nothing');
  });

  it('opens the pull request from a branch an earlier run pushed', () => {
    const { worked, ran } = day({ 'git ls-remote': 'abc123\trefs/heads/update/v0.11.0\n' });
    expect(worked).toBe(true);
    expect(ran.slice(5)).toEqual(OPENS);
    expect(ran).not.toContain('git rev-parse HEAD');
    expect(ran.join('\n')).not.toContain('--force');
  });

  it('fails naming the token when there is none', () => {
    const { worked, ran, said } = day({}, {});
    expect(worked).toBe(false);
    expect(ran).toEqual(['git remote get-url origin']);
    expect(said.at(-1)).toBe(
      'The secret HANDS_ON_UPDATE_TOKEN is missing or empty, so no update can be opened. Run npm run setup in your copy to make it.',
    );
  });

  it('never runs in the original', () => {
    const { worked, ran, said } = day({ 'git remote': 'https://github.com/shyden-labs/hands-on.git\n' });
    expect(worked).toBe(true);
    expect(ran).toEqual(['git remote get-url origin']);
    expect(said.at(-1)).toBe('This is the original, not a copy of it.');
  });

  it('says why when a step fails', () => {
    const { worked, said } = day({ 'git push': new Error('no network') });
    expect(worked).toBe(false);
    expect(said.at(-1)).toBe('no network');
  });

  // Seen on a real copy (shyden-labs/hands-on#183): its token was deleted on GitHub, and gh's own hint
  // (gh auth login) fixes the wrong login, so the message names the secret and how to replace it.
  it('names the refused token and how to save a new one', () => {
    const refused = new Error(
      'Command failed: gh release view --repo shyden-labs/hands-on --json tagName --jq .tagName\n' +
        'HTTP 401: Bad credentials (https://api.github.com/repos/shyden-labs/hands-on/releases/latest)\n' +
        'Try authenticating with:  gh auth login -h github.com\n',
    );
    const { worked, said } = day({ 'gh release view --repo': refused });
    expect(worked).toBe(false);
    expect(said.at(-1)).toBe(
      'GitHub refused the secret HANDS_ON_UPDATE_TOKEN: its token was deleted, revoked or has expired, so no update can be opened. ' +
        'In your copy, run npm run setup -- --new-token to save a new one.',
    );
  });

  // The daily job runs unwatched: on GitHub Actions a failure is an error annotation, shown at the top of the
  // run GitHub emails the owner about (shyden-labs/hands-on#183; GitHub's workflow commands).
  it('marks a refused token as an error on the run page when it runs on GitHub Actions', () => {
    const refused = new Error('HTTP 401: Bad credentials (https://api.github.com/repos/shyden-labs/hands-on/releases/latest)\n');
    const { worked, said } = day({ 'gh release view --repo': refused }, { HANDS_ON_UPDATE_TOKEN: 'secret', GITHUB_ACTIONS: 'true' });
    expect(worked).toBe(false);
    expect(said.at(-1)).toBe(
      '::error title=Update check failed::GitHub refused the secret HANDS_ON_UPDATE_TOKEN: its token was deleted, revoked or has expired, ' +
        'so no update can be opened. In your copy, run npm run setup -- --new-token to save a new one.',
    );
  });

  it('marks a missing token as an error on the run page when it runs on GitHub Actions', () => {
    const { worked, said } = day({}, { GITHUB_ACTIONS: 'true' });
    expect(worked).toBe(false);
    expect(said.at(-1)).toBe(
      '::error title=Update check failed::The secret HANDS_ON_UPDATE_TOKEN is missing or empty, so no update can be opened. ' +
        'Run npm run setup in your copy to make it.',
    );
  });

  it('escapes a failure of several lines the way the Actions toolkit does', () => {
    const { said } = day({ 'git push': new Error('100% lost\r\nno network') }, { HANDS_ON_UPDATE_TOKEN: 'secret', GITHUB_ACTIONS: 'true' });
    expect(said.at(-1)).toBe('::error title=Update check failed::100%25 lost%0D%0Ano network');
  });
});

/** The run after a commit lands on the copy's main: its answers, and what was run. */
function merged(message: string, replies: Record<string, string | Error> = { 'gh release view': new Error('release not found') }) {
  const ran: string[] = [];
  const said: string[] = [];
  const worked = afterMerge(
    {
      say: (line) => void said.push(line),
      run: (command, args) => {
        const call = [command, ...args].join(' ');
        ran.push(call);
        const answer = Object.entries(replies).find(([start]) => call.startsWith(start))?.[1] ?? '';
        if (answer instanceof Error) throw answer;
        return answer;
      },
    },
    message,
  );
  return { worked, ran, said };
}

describe('after an update merges', () => {
  it("makes the copy's release and puts its page live on it", () => {
    const { worked, ran, said } = merged('chore: update to v0.11.0 (Refs shyden-labs/hands-on#66) (#12)');
    expect(worked).toBe(true);
    expect(ran).toEqual([
      'gh release view v0.11.0',
      'gh release create v0.11.0 --title v0.11.0 --notes Updated from shyden-labs/hands-on.',
      'gh workflow run pages.yml --field release=v0.11.0',
    ]);
    expect(said.at(-1)).toBe('Released v0.11.0. The page goes live on it in a few minutes.');
  });

  it('takes the version only from the start of an update', () => {
    const { ran } = merged('feat: mention Update to v0.11.0 (Refs #3) (#13)');
    expect(ran).toEqual([]);
  });

  it("does nothing for the owner's own commits", () => {
    const { worked, ran } = merged('Fix my typo (#13)');
    expect(worked).toBe(true);
    expect(ran).toEqual([]);
  });

  it('does nothing when the release is already there', () => {
    const { worked, ran } = merged('chore: update to v0.11.0 (Refs shyden-labs/hands-on#66) (#12)', {});
    expect(worked).toBe(true);
    expect(ran).toEqual(['gh release view v0.11.0']);
  });

  it('says why when a step fails', () => {
    const { worked, said } = merged('chore: update to v0.11.0 (Refs shyden-labs/hands-on#66) (#12)', {
      'gh release view': new Error('release not found'),
      'gh workflow': new Error('no network'),
    });
    expect(worked).toBe(false);
    expect(said.at(-1)).toBe('no network');
  });
});

/** The install run again over a copy made earlier (shyden-labs/hands-on#138): answers as in day(), but a list of
 * answers is given one per call, so a pull request can be open on the first look and merged on the next. */
function reinstall(replies: Record<string, string | Error | string[]> = {}, env: Record<string, string | undefined> = {}) {
  const ran: string[] = [];
  const said: string[] = [];
  const waited: number[] = [];
  const files: Record<string, string> = { '.github/dependabot.yml': "  - package-ecosystem: 'npm'\n    open-pull-requests-limit: 10\n" };
  const answers: Record<string, string | Error | string[]> = {
    'git remote': 'https://github.com/ada/hands-on.git\n',
    'gh release view --repo': 'v0.11.0\n',
    'gh release view --json': 'v0.10.0\n',
    'git status': '',
    'git rev-parse --abbrev-ref HEAD': 'main\n',
    'gh pr list': '[]\n',
    'git ls-remote': '',
    // The update's own pull request is acted on by number, and merged only at the commit it pushed
    // (shyden-labs/hands-on#161: a fork's pull request can have the same branch name).
    'gh pr create': 'https://github.com/ada/hands-on/pull/7\n',
    'git rev-parse HEAD': 'abc123\n',
    // The REST API's allow_auto_merge: gh repo view has no such field (measured, shyden-labs/hands-on#161).
    'gh api repos/{owner}/{repo} --jq .allow_auto_merge': 'true\n',
    // Listed before the state's answer, which its call also starts with, so it is the one found.
    'gh pr view 7 --json statusCheckRollup': '{"statusCheckRollup":[]}\n',
    'gh pr view 7 --json state': ['OPEN\n', 'MERGED\n'],
    'gh pr view 7 --json url': 'https://github.com/ada/hands-on/pull/7\n',
    ...replies,
  };
  const worked = bringUp({
    env,
    say: (line) => void said.push(line),
    read: (path) => files[path] ?? '',
    save: (path, text) => void (files[path] = text),
    wait: (seconds) => void waited.push(seconds),
    run: (command, args) => {
      const call = [command, ...args].join(' ');
      ran.push(call);
      const answer = Object.entries(answers).find(([start]) => call.startsWith(start))?.[1] ?? '';
      const next = Array.isArray(answer) ? (answer.length > 1 ? answer.shift() : answer[0]) : answer;
      if (next instanceof Error) throw next;
      return next ?? '';
    },
  });
  return { worked, ran, said, waited, files };
}

const POLL = 'gh pr view 7 --json state --jq .state';

// The fields measured on the real gh, 2026-12-13 (gh pr view --json statusCheckRollup, shyden-labs/hands-on#173).
const checkRun = (status: string) => ({
  __typename: 'CheckRun',
  name: 'unit',
  status,
  conclusion: status === 'COMPLETED' ? 'SUCCESS' : '',
});
const statusContext = (state: string) => ({ __typename: 'StatusContext', context: 'sonar', state });
const rollup = (...checks: object[]) => JSON.stringify({ statusCheckRollup: checks }) + '\n';

describe('the install run again over a copy made earlier', () => {
  it('goes straight on when the copy has the newest release', () => {
    const { worked, ran, said } = reinstall({ 'gh release view --json': 'v0.11.0\n' });
    expect(worked).toBe(true);
    expect(ran).toEqual([
      'git remote get-url origin',
      'gh release view --repo shyden-labs/hands-on --json tagName --jq .tagName',
      'gh release view --json tagName --jq .tagName',
    ]);
    expect(said).toEqual(['Your copy is on the newest version, v0.11.0.']);
  });

  it('updates an older copy by its own pull request, waits for it to merge, then takes it', () => {
    const { worked, ran, said, waited, files } = reinstall();
    expect(worked).toBe(true);
    expect(files['.github/dependabot.yml']).toBe("  - package-ecosystem: 'npm'\n    open-pull-requests-limit: 0\n");
    expect(ran.slice(3)).toEqual([
      'git status --porcelain',
      'git rev-parse --abbrev-ref HEAD',
      'git pull --ff-only',
      'gh pr list --head update/v0.11.0 --state all --json number,state,isCrossRepository',
      'git ls-remote --heads origin update/v0.11.0',
      'git switch --force-create update/v0.11.0',
      'git fetch --depth 1 https://github.com/shyden-labs/hands-on refs/tags/v0.11.0',
      'git read-tree --reset -u FETCH_HEAD',
      'git add .github/dependabot.yml',
      'git commit --message chore: update to v0.11.0 (Refs shyden-labs/hands-on#66)',
      'git push origin update/v0.11.0',
      'git rev-parse HEAD',
      'gh pr create --head update/v0.11.0 --title chore: update to v0.11.0 (Refs shyden-labs/hands-on#66) --body ' + BODY,
      'gh api repos/{owner}/{repo} --jq .allow_auto_merge',
      'gh pr merge 7 --match-head-commit abc123 --auto --squash',
      // Back on main at once, so a run that stops while it waits leaves the copy as it found it.
      'git switch main',
      POLL,
      'gh pr view 7 --json url --jq .url',
      POLL,
      'git pull --ff-only',
      // Squash-merged, so git does not see it as merged: it is deleted by name (shyden-labs/hands-on#209).
      'git branch -D update/v0.11.0',
    ]);
    expect(waited).toEqual([10]);
    expect(said).toEqual([
      'Your copy is on v0.10.0; the newest is v0.11.0. Updating it first.',
      "Waiting for your copy's checks before updating it (this takes a few minutes). Watch them at https://github.com/ada/hands-on/pull/7/checks",
      'Your copy is now on v0.11.0.',
    ]);
  });

  it('says how far the checks are, and how long it has waited, at each look while the update is open', () => {
    const { worked, said } = reinstall({
      'gh pr view 7 --json statusCheckRollup': [
        rollup(),
        rollup(checkRun('COMPLETED'), checkRun('IN_PROGRESS'), checkRun('QUEUED'), statusContext('PENDING')),
        rollup(
          checkRun('COMPLETED'),
          checkRun('COMPLETED'),
          checkRun('COMPLETED'),
          statusContext('SUCCESS'),
          statusContext('EXPECTED'),
          checkRun('IN_PROGRESS'),
        ),
      ],
      'gh pr view 7 --json state': ['OPEN\n', 'OPEN\n', 'OPEN\n', 'OPEN\n', 'MERGED\n'],
    });
    expect(worked).toBe(true);
    expect(said).toEqual([
      'Your copy is on v0.10.0; the newest is v0.11.0. Updating it first.',
      "Waiting for your copy's checks before updating it (this takes a few minutes). Watch them at https://github.com/ada/hands-on/pull/7/checks",
      'Checks: none started yet, 10 s waited.',
      'Checks: 1 of 4 done (25%), 20 s waited.',
      'Checks: 4 of 6 done (66%), 30 s waited.',
      'Your copy is now on v0.11.0.',
    ]);
  });

  // Shyden, 2026-12-13: "the checks have failed. even though the CLI setup says it's still waiting".
  it('still takes the update when its merged branch cannot be deleted from the copy (shyden-labs/hands-on#209)', () => {
    const { worked, said } = reinstall({ 'git branch -D': new Error("error: branch 'update/v0.11.0' not found.") });
    expect(worked).toBe(true);
    expect(said.at(-1)).toBe('Your copy is now on v0.11.0.');
  });

  it('stops at once when a check has failed, naming it and giving the link, as the update can then never merge', () => {
    const failed = (conclusion: string, name: string) => ({ __typename: 'CheckRun', name, status: 'COMPLETED', conclusion });
    const { worked, said, waited } = reinstall({
      'gh pr view 7 --json statusCheckRollup': rollup(
        checkRun('COMPLETED'),
        failed('FAILURE', 'install / macos'),
        failed('TIMED_OUT', 'browser'),
        failed('NEUTRAL', 'CodeQL'),
        { __typename: 'StatusContext', context: 'sonar', state: 'ERROR' },
        checkRun('IN_PROGRESS'),
      ),
      'gh pr view 7 --json state': 'OPEN\n',
    });
    expect(worked).toBe(false);
    expect(waited).toEqual([10]);
    expect(said.slice(1)).toEqual([
      "Waiting for your copy's checks before updating it (this takes a few minutes). Watch them at https://github.com/ada/hands-on/pull/7/checks",
      "Your copy's update cannot merge, as these checks failed: install / macos, browser, sonar. See https://github.com/ada/hands-on/pull/7/checks, and once it has merged, run this again.",
    ]);
  });

  it('says the time waited in minutes once it passes one', () => {
    const { said } = reinstall({ 'gh pr view 7 --json state': 'OPEN\n' }, { HANDS_ON_UPDATE_WAIT: '130' });
    expect(said.filter((line) => line.startsWith('Checks:')).slice(4, 7)).toEqual([
      'Checks: none started yet, 50 s waited.',
      'Checks: none started yet, 1 min waited.',
      'Checks: none started yet, 1 min 10 s waited.',
    ]);
  });

  it('updates a copy that has no release yet', () => {
    const { worked, said } = reinstall({ 'gh release view --json': new Error('release not found\n') });
    expect(worked).toBe(true);
    expect(said[0]).toBe('Your copy has no release yet; the newest is v0.11.0. Updating it first.');
  });

  it('merges the update at once in a copy never set up, as nothing protects its main yet', () => {
    const { worked, ran } = reinstall({ 'gh api repos/{owner}/{repo} --jq .allow_auto_merge': 'false\n' });
    expect(worked).toBe(true);
    expect(ran).toContain('gh pr merge 7 --match-head-commit abc123 --squash');
    expect(ran).not.toContain('gh pr merge 7 --match-head-commit abc123 --auto --squash');
  });

  it('waits for an update an earlier run opened, rather than opening another, and sets it to merge', () => {
    const { worked, ran } = reinstall({
      'gh pr list': '[{"number":7,"state":"OPEN","isCrossRepository":false}]\n',
      'git ls-remote': 'abc123\trefs/heads/update/v0.11.0\n',
    });
    expect(worked).toBe(true);
    expect(ran.filter((call) => call.startsWith('gh pr create'))).toEqual([]);
    // An earlier run may have stopped before it set the update to merge (shyden-labs/hands-on#161).
    expect(ran).toContain('gh pr merge 7 --match-head-commit abc123 --auto --squash');
    expect(ran.filter((call) => call === POLL)).toHaveLength(2);
  });

  // Anyone can fork a public copy and open a pull request from a branch of the same name (shyden-labs/hands-on#161).
  it("never takes a fork's pull request for the update", () => {
    const { worked, ran } = reinstall({ 'gh pr list': '[{"number":9,"state":"OPEN","isCrossRepository":true}]\n' });
    expect(worked).toBe(true);
    expect(ran.filter((call) => call.startsWith('gh pr create'))).toHaveLength(1);
    expect(ran.filter((call) => / 9( |$)/.test(call))).toEqual([]);
  });

  it('stops naming the update when it has not merged by the time allowed', () => {
    const { worked, said, waited } = reinstall({ 'gh pr view 7 --json state': 'OPEN\n' }, { HANDS_ON_UPDATE_WAIT: '30' });
    expect(worked).toBe(false);
    expect(waited).toEqual([10, 10, 10]);
    expect(said.filter((line) => line.startsWith('Waiting'))).toHaveLength(1);
    expect(said.at(-1)).toBe(
      "Your copy's update has not merged yet: https://github.com/ada/hands-on/pull/7 shows which check is failing. Once it has merged, run this again.",
    );
  });

  it('allows 15 minutes when no time is given', () => {
    const { waited } = reinstall({ 'gh pr view 7 --json state': 'OPEN\n' });
    expect(waited).toHaveLength(90);
  });

  it('stops when the update is closed while it waits', () => {
    const { worked, said } = reinstall({ 'gh pr view 7 --json state': ['OPEN\n', 'CLOSED\n'] });
    expect(worked).toBe(false);
    expect(said.at(-1)).toBe(
      "Your copy's update was closed without merging: https://github.com/ada/hands-on/pull/7. Reopen it, and run this again once it has merged.",
    );
  });

  it('stops when an earlier update to this release was closed', () => {
    const { worked, ran, said } = reinstall({ 'gh pr list': '[{"number":7,"state":"CLOSED","isCrossRepository":false}]\n' });
    expect(worked).toBe(false);
    expect(ran.filter((call) => call.startsWith('git switch'))).toEqual([]);
    expect(said.at(-1)).toBe(
      "Your copy's update was closed without merging: https://github.com/ada/hands-on/pull/7. Reopen it, and run this again once it has merged.",
    );
  });

  // Shyden's v0.6.0 run stopped after making the update branch and left his copy on it (shyden-labs/hands-on#160).
  it('puts a copy an earlier run left on its update branch back on main first', () => {
    const { worked, ran } = reinstall({ 'git rev-parse --abbrev-ref HEAD': 'update/v0.11.0\n' });
    expect(worked).toBe(true);
    const back = ran.indexOf('git switch main');
    expect(back, 'it goes back to main').toBeGreaterThan(-1);
    expect(back, 'before it pulls').toBeLessThan(ran.indexOf('git pull --ff-only'));
  });

  it('goes back to main when a step fails after the update branch is made', () => {
    const { worked, ran, said } = reinstall({
      'git push': new Error('fatal: could not push\n'),
      'git rev-parse --abbrev-ref HEAD': ['main\n', 'update/v0.11.0\n'],
    });
    expect(worked).toBe(false);
    expect(ran.at(-1)).toBe('git switch main');
    expect(said.at(-1)).toBe('fatal: could not push');
  });

  it('says why even when going back to main fails too', () => {
    const { worked, said } = reinstall({
      'git push': new Error('fatal: could not push\n'),
      'git rev-parse --abbrev-ref HEAD': ['main\n', 'update/v0.11.0\n'],
      'git switch main': new Error('error: would be overwritten\n'),
    });
    expect(worked).toBe(false);
    expect(said.at(-1)).toBe('fatal: could not push');
  });

  it("leaves a copy with the owner's own changes alone", () => {
    const { worked, ran, said } = reinstall({ 'git status': ' M page.html\n' });
    expect(worked).toBe(false);
    expect(ran.at(-1)).toBe('git status --porcelain');
    expect(said.at(-1)).toBe('Your copy has changes of your own: commit or undo them first, so none of them are lost.');
  });

  it('never runs in the original', () => {
    const { worked, ran, said } = reinstall({ 'git remote': 'https://github.com/shyden-labs/hands-on.git\n' });
    expect(worked).toBe(true);
    expect(ran).toEqual(['git remote get-url origin']);
    expect(said).toEqual(['This is the original, not a copy of it.']);
  });

  it('says why when a step fails', () => {
    const { worked, said } = reinstall({ 'git pull': new Error('fatal: Not possible to fast-forward, aborting.\n') });
    expect(worked).toBe(false);
    expect(said.at(-1)).toBe('fatal: Not possible to fast-forward, aborting.');
  });
});
