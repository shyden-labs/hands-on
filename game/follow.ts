// A copy's daily look for a newer Hands-On release (shyden-labs/hands-on#66). With one, it opens a single pull
// request that merges itself once the copy's checks pass. It runs in GitHub Actions with the owner's own token, as a
// pull request opened with the built-in token would start no checks.
import { isOriginal, liveVersion, takeVersion, type Tools } from './update.ts';

/** An update's title: a copy's checks want a Conventional Commits type and a ticket, so it names the one behind this. */
const title = (version: string) => `chore: update to ${version} (Refs shyden-labs/hands-on#66)`;

const BODY = 'The newest Hands-On release. It merges by itself once the checks pass. Your results, picture and settings are not touched.';

/** The copy's own version: none before its first release. */
function copyVersion(run: Tools['run']): string | undefined {
  try {
    return run('gh', ['release', 'view', '--json', 'tagName', '--jq', '.tagName']).trim();
  } catch {
    return undefined;
  }
}

/** Whether version a comes after version b, both as vX.Y.Z. */
function isNewer(a: string, b: string): boolean {
  // Numeric collation compares each run of digits as a number, so v0.10.0 comes after v0.9.0.
  return a.localeCompare(b, 'en', { numeric: true }) > 0;
}

/** Where an update stands: just opened, open from an earlier run, or closed without merging. */
type Opening = 'opened' | 'open' | 'closed';

/** Opens the update's pull request unless one is there already. `merge` says how it merges once opened. */
function openUpdate(tools: Tools, version: string, merge: () => string[]): Opening {
  const { run } = tools;
  const branch = `update/${version}`;
  const states = (JSON.parse(run('gh', ['pr', 'list', '--head', branch, '--state', 'all', '--json', 'state'])) as { state: string }[]).map(
    ({ state }) => state,
  );
  if (states.includes('OPEN')) return 'open';
  if (states.length > 0) return 'closed';
  // A run that pushed the branch but stopped before opening its pull request left it ready: it is opened as it is.
  if (!run('git', ['ls-remote', '--heads', 'origin', branch]).trim()) {
    run('git', ['switch', '--create', branch]);
    takeVersion(tools, version);
    run('git', ['commit', '--message', title(version)]);
    run('git', ['push', 'origin', branch]);
  }
  run('gh', ['pr', 'create', '--head', branch, '--title', title(version), '--body', BODY]);
  run('gh', ['pr', 'merge', branch, ...merge()]);
  return 'opened';
}

/** The daily run's words for where the update stands. */
const DAILY: Record<Opening, (version: string) => string> = {
  opened: (version) => `Opened the update to ${version}. It merges by itself once the checks pass.`,
  open: (version) => `The update to ${version} is already open, waiting for its checks.`,
  closed: (version) => `The update to ${version} was closed without merging, so it is left alone. npm run update takes it by hand.`,
};

/** Looks for a newer release and opens its update. Returns whether it worked. */
export function follow(tools: Tools & { env: Record<string, string | undefined> }): boolean {
  const { say, run, env } = tools;
  try {
    if (isOriginal(run)) {
      say('This is the original, not a copy of it.');
      return true;
    }
    if (!env['HANDS_ON_UPDATE_TOKEN']) {
      say('The secret HANDS_ON_UPDATE_TOKEN is missing or empty, so no update can be opened. Run npm run setup in your copy to make it.');
      return false;
    }
    const version = liveVersion(run);
    const mine = copyVersion(run);
    if (mine && !isNewer(version, mine)) {
      say(`Already at ${mine}, the newest version.`);
      return true;
    }
    say(DAILY[openUpdate(tools, version, () => ['--auto', '--squash'])](version));
    return true;
  } catch (error) {
    say((error as Error).message.trim());
    return false;
  }
}

/** After a commit lands on main: when it is an update, makes the copy's release and starts its page. */
export function afterMerge({ say, run }: Pick<Tools, 'say' | 'run'>, message: string): boolean {
  const version = /^chore: update to (v\d+\.\d+\.\d+) /.exec(message)?.[1];
  if (!version) return true;
  try {
    try {
      run('gh', ['release', 'view', version]);
      return true;
    } catch {
      // No release yet: this run makes it.
    }
    run('gh', ['release', 'create', version, '--title', version, '--notes', 'Updated from shyden-labs/hands-on.']);
    run('gh', ['workflow', 'run', 'pages.yml', '--field', `release=${version}`]);
    say(`Released ${version}. The page goes live on it in a few minutes.`);
    return true;
  } catch (error) {
    say((error as Error).message.trim());
    return false;
  }
}

/** What the install needs to bring a copy made earlier up to the newest release (shyden-labs/hands-on#138). */
export type InstallTools = Tools & { env: Record<string, string | undefined>; wait: (seconds: number) => void };

/** How often the install looks at the update while it waits, and how long it waits by default, in seconds. */
const POLL_SECONDS = 10;
const WAIT_SECONDS = 15 * 60;

const closed = (url: string) => `Your copy's update was closed without merging: ${url}. Reopen it, and run this again once it has merged.`;

/** Brings a copy made earlier up to the newest release, by its own update pull request. Returns whether it is. */
export function bringUp(tools: InstallTools): boolean {
  const { say, run, env, wait } = tools;
  try {
    if (isOriginal(run)) {
      say('This is the original, not a copy of it.');
      return true;
    }
    const version = liveVersion(run);
    const mine = copyVersion(run);
    if (mine && !isNewer(version, mine)) {
      say(`Your copy is on the newest version, ${mine}.`);
      return true;
    }
    if (run('git', ['status', '--porcelain']).trim()) {
      say('Your copy has changes of your own: commit or undo them first, so none of them are lost.');
      return false;
    }
    say(`${mine ? `Your copy is on ${mine}` : 'Your copy has no release yet'}; the newest is ${version}. Updating it first.`);
    // The copy on this computer may be behind the one on GitHub, which the update is made from.
    run('git', ['pull', '--ff-only']);
    const branch = `update/${version}`;
    const url = () => run('gh', ['pr', 'view', branch, '--json', 'url', '--jq', '.url']).trim();
    // A copy never set up has no ruleset and no auto-merge yet, so nothing protects its main: the update merges now.
    // Read from the REST API: gh repo view has no field for it (shyden-labs/hands-on#161).
    const merge = () =>
      run('gh', ['api', 'repos/{owner}/{repo}', '--jq', '.allow_auto_merge']).trim() === 'true' ? ['--auto', '--squash'] : ['--squash'];
    const opening = openUpdate(tools, version, merge);
    if (opening === 'closed') {
      say(closed(url()));
      return false;
    }
    // An earlier run may have opened it and stopped before setting it to merge: setting it again changes nothing else.
    if (opening === 'open') run('gh', ['pr', 'merge', branch, ...merge()]);
    // Back on main at once, so a run that stops while it waits leaves the copy as it found it.
    run('git', ['switch', 'main']);
    const looks = Math.ceil((Number(env['HANDS_ON_UPDATE_WAIT']) || WAIT_SECONDS) / POLL_SECONDS);
    for (let look = 0; ; look += 1) {
      const state = run('gh', ['pr', 'view', branch, '--json', 'state', '--jq', '.state']).trim();
      if (state === 'MERGED') break;
      if (state === 'CLOSED') {
        say(closed(url()));
        return false;
      }
      if (look === looks) {
        say(`Your copy's update has not merged yet: ${url()} shows which check is failing. Once it has merged, run this again.`);
        return false;
      }
      if (look === 0) say("Waiting for your copy's checks before updating it (this takes a few minutes).");
      wait(POLL_SECONDS);
    }
    run('git', ['pull', '--ff-only']);
    say(`Your copy is now on ${version}.`);
    return true;
  } catch (error) {
    say((error as Error).message.trim());
    return false;
  }
}
