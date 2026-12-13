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

/** The update's own pull request, as `gh pr list --json number,state,isCrossRepository` gives it. */
interface Pull {
  number: number;
  state: string;
  isCrossRepository: boolean;
}

/**
 * The update's own pull requests. A copy is public, so anyone can fork it and open a pull request from a branch of the
 * same name: those are never the update (shyden-labs/hands-on#161).
 */
function ownPulls(run: Tools['run'], branch: string): Pull[] {
  const pulls = JSON.parse(
    run('gh', ['pr', 'list', '--head', branch, '--state', 'all', '--json', 'number,state,isCrossRepository']),
  ) as Pull[];
  return pulls.filter((pull) => !pull.isCrossRepository);
}

/** The commit the update's branch holds on GitHub, if it is there. */
function pushedHead(run: Tools['run'], branch: string): string {
  return run('git', ['ls-remote', '--heads', 'origin', branch]).trim().split(/\s/, 1).join('');
}

/** Sets the update's pull request to merge, only at the commit the update pushed. */
function setToMerge(run: Tools['run'], number: number, head: string, merge: () => string[]): void {
  run('gh', ['pr', 'merge', String(number), '--match-head-commit', head, ...merge()]);
}

/**
 * Opens the update's pull request unless one is there already, and gives where it stands and its number. `merge` says
 * how a newly opened one merges.
 */
function openUpdate(tools: Tools, version: string, merge: () => string[]): { opening: Opening; number: number } {
  const { run } = tools;
  const branch = `update/${version}`;
  const pulls = ownPulls(run, branch);
  const open = pulls.find((pull) => pull.state === 'OPEN');
  if (open) return { opening: 'open', number: open.number };
  // None open, so any there was closed without merging.
  const [earlier] = pulls;
  if (earlier) return { opening: 'closed', number: earlier.number };
  // A run that pushed the branch but stopped before opening its pull request left it ready: it is opened as it is.
  let head = pushedHead(run, branch);
  if (!head) {
    // Afresh: an earlier run that stopped before its push may have left a branch of this name here (shyden-labs/hands-on#160).
    run('git', ['switch', '--force-create', branch]);
    takeVersion(tools, version);
    run('git', ['commit', '--message', title(version)]);
    run('git', ['push', 'origin', branch]);
    head = run('git', ['rev-parse', 'HEAD']).trim();
  }
  const url = run('gh', ['pr', 'create', '--head', branch, '--title', title(version), '--body', BODY]);
  const found = /\/pull\/(\d+)/.exec(url);
  if (!found) throw new Error(`gh opened no pull request for the update: ${url.trim()}`);
  const number = Number(found[1]);
  setToMerge(run, number, head, merge);
  return { opening: 'opened', number };
}

/** The daily run's words for where the update stands. */
const DAILY: Record<Opening, (version: string) => string> = {
  opened: (version) => `Opened the update to ${version}. It merges by itself once the checks pass.`,
  open: (version) => `The update to ${version} is already open, waiting for its checks.`,
  closed: (version) => `The update to ${version} was closed without merging, so it is left alone. npm run update takes it by hand.`,
};

/**
 * Says why the update check failed, and gives back false. On GitHub Actions the line is an error annotation, shown at the
 * top of the run GitHub emails the owner about (shyden-labs/hands-on#183).
 */
function failed(say: Tools['say'], env: Record<string, string | undefined>, line: string): false {
  if (env['GITHUB_ACTIONS'] === 'true') {
    const escaped = line.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
    say(`::error title=Update check failed::${escaped}`);
  } else {
    say(line);
  }
  return false;
}

/** Looks for a newer release and opens its update. Returns whether it worked. */
export function follow(tools: Tools & { env: Record<string, string | undefined> }): boolean {
  const { say, run, env } = tools;
  try {
    if (isOriginal(run)) {
      say('This is the original, not a copy of it.');
      return true;
    }
    if (!env['HANDS_ON_UPDATE_TOKEN']) {
      return failed(
        say,
        env,
        'The secret HANDS_ON_UPDATE_TOKEN is missing or empty, so no update can be opened. Run npm run setup in your copy to make it.',
      );
    }
    const version = liveVersion(run);
    const mine = copyVersion(run);
    if (mine && !isNewer(version, mine)) {
      say(`Already at ${mine}, the newest version.`);
      return true;
    }
    say(DAILY[openUpdate(tools, version, () => ['--auto', '--squash']).opening](version));
    return true;
  } catch (error) {
    const message = (error as Error).message;
    if (/HTTP 401\b/.test(message)) {
      return failed(
        say,
        env,
        'GitHub refused the secret HANDS_ON_UPDATE_TOKEN: its token was deleted, revoked or has expired, so no update can be opened. ' +
          'In your copy, run npm run setup -- --new-token to save a new one.',
      );
    }
    return failed(say, env, message.trim());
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

/** The branch the copy is on. */
const branchOf = (run: Tools['run']) => run('git', ['rev-parse', '--abbrev-ref', 'HEAD']).trim();

/** How often the install looks at the update while it waits, and how long it waits by default, in seconds. */
const POLL_SECONDS = 10;
const WAIT_SECONDS = 15 * 60;

/** One of a pull request's checks, as gh pr view --json statusCheckRollup gives it (measured 2026-12-13, shyden-labs/hands-on#173). */
type Check =
  | { __typename: 'CheckRun'; name: string; status: string; conclusion: string }
  | { __typename: 'StatusContext'; context: string; state: string };

/** A check run is done once COMPLETED; a commit status once it is no longer PENDING or EXPECTED (GitHub's StatusState). */
const isDone = (check: Check) =>
  check.__typename === 'CheckRun' ? check.status === 'COMPLETED' : !['PENDING', 'EXPECTED'].includes(check.state);

/** A failed check means the update can never merge by itself. NEUTRAL and SKIPPED pass, as GitHub's required checks allow them. */
const isFailed = (check: Check) =>
  check.__typename === 'CheckRun'
    ? ['FAILURE', 'TIMED_OUT', 'CANCELLED', 'ACTION_REQUIRED', 'STARTUP_FAILURE'].includes(check.conclusion)
    : ['FAILURE', 'ERROR'].includes(check.state);

/** "50 s", "1 min", "1 min 10 s". */
function duration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${rest} s`;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

/** The update's checks as they stand. */
function checksOf(run: InstallTools['run'], number: number): Check[] {
  return (JSON.parse(run('gh', ['pr', 'view', String(number), '--json', 'statusCheckRollup'])) as { statusCheckRollup: Check[] })
    .statusCheckRollup;
}

/** How far the update's checks are, so a long wait never looks like a stall (shyden-labs/hands-on#173). */
function progress(checks: Check[], seconds: number): string {
  const waited = `${duration(seconds)} waited.`;
  if (checks.length === 0) return `Checks: none started yet, ${waited}`;
  const done = checks.filter(isDone).length;
  const percent = Math.floor((done / checks.length) * 100);
  return `Checks: ${done} of ${checks.length} done (${percent}%), ${waited}`;
}

const closed = (url: string) => `Your copy's update was closed without merging: ${url}. Reopen it, and run this again once it has merged.`;

/** The names of the update's failed checks, joined, or '' when none has failed. */
const failedNames = (checks: Check[]) =>
  checks
    .filter(isFailed)
    .map((check) => (check.__typename === 'CheckRun' ? check.name : check.context))
    .join(', ');

/** Waits for the update to merge, saying how far its checks are. Returns whether it merged. */
function waitForMerge({ say, run, env, wait }: InstallTools, number: number, url: (number: number) => string): boolean {
  const looks = Math.ceil((Number(env['HANDS_ON_UPDATE_WAIT']) || WAIT_SECONDS) / POLL_SECONDS);
  for (let look = 0; ; look += 1) {
    const state = run('gh', ['pr', 'view', String(number), '--json', 'state', '--jq', '.state']).trim();
    if (state === 'MERGED') return true;
    if (state === 'CLOSED') {
      say(closed(url(number)));
      return false;
    }
    if (look === looks) {
      say(`Your copy's update has not merged yet: ${url(number)} shows which check is failing. Once it has merged, run this again.`);
      return false;
    }
    if (look === 0) {
      say(`Waiting for your copy's checks before updating it (this takes a few minutes). Watch them at ${url(number)}/checks`);
    } else {
      const checks = checksOf(run, number);
      const names = failedNames(checks);
      if (names) {
        say(
          `Your copy's update cannot merge, as these checks failed: ${names}. See ${url(number)}/checks, and once it has merged, run this again.`,
        );
        return false;
      }
      say(progress(checks, look * POLL_SECONDS));
    }
    wait(POLL_SECONDS);
  }
}

/**
 * Deletes the merged update's branch from the copy. Squash-merged, so git does not see it as merged: it goes by name, as
 * GitHub deleted its own copy (shyden-labs/hands-on#209). A branch already gone changes nothing.
 */
function dropBranch(run: InstallTools['run'], branch: string): void {
  try {
    run('git', ['branch', '-D', branch]);
  } catch {
    // Nothing to clean up.
  }
}

/** Brings a copy made earlier up to the newest release, by its own update pull request. Returns whether it is. */
export function bringUp(tools: InstallTools): boolean {
  const { say, run } = tools;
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
    // An earlier run that stopped may have left the copy on its update branch (shyden-labs/hands-on#160).
    if (branchOf(run) !== 'main') run('git', ['switch', 'main']);
    // The copy on this computer may be behind the one on GitHub, which the update is made from.
    run('git', ['pull', '--ff-only']);
    const branch = `update/${version}`;
    const url = (number: number) => run('gh', ['pr', 'view', String(number), '--json', 'url', '--jq', '.url']).trim();
    // A copy never set up has no ruleset and no auto-merge yet, so nothing protects its main: the update merges now.
    // Read from the REST API: gh repo view has no field for it (shyden-labs/hands-on#161).
    const merge = () =>
      run('gh', ['api', 'repos/{owner}/{repo}', '--jq', '.allow_auto_merge']).trim() === 'true' ? ['--auto', '--squash'] : ['--squash'];
    const { opening, number } = openUpdate(tools, version, merge);
    if (opening === 'closed') {
      say(closed(url(number)));
      return false;
    }
    // An earlier run may have opened it and stopped before setting it to merge: setting it again changes nothing else.
    if (opening === 'open') setToMerge(run, number, pushedHead(run, branch), merge);
    // Back on main at once, so a run that stops while it waits leaves the copy as it found it.
    run('git', ['switch', 'main']);
    if (!waitForMerge(tools, number, url)) return false;
    run('git', ['pull', '--ff-only']);
    dropBranch(run, branch);
    say(`Your copy is now on ${version}.`);
    return true;
  } catch (error) {
    // Back on main, so running the install again carries on (shyden-labs/hands-on#160); the first failure is the one said.
    try {
      if (branchOf(run) !== 'main') run('git', ['switch', 'main']);
    } catch {
      // The reason that matters is the step that failed, said below.
    }
    say((error as Error).message.trim());
    return false;
  }
}

/** npm run update: the install's own update by pull request, then this computer's copy refreshed (shyden-labs/hands-on#142). */
export function updateByHand(tools: InstallTools): boolean {
  const { say, run } = tools;
  try {
    if (isOriginal(run)) {
      say('This is the original, not a copy of it.');
      return false;
    }
    const main = () => run('git', ['rev-parse', 'refs/heads/main']).trim();
    const before = main();
    // The same update the install makes: a set-up copy's main takes it only by pull request.
    if (!bringUp(tools)) return false;
    if (main() === before) return true;
    run('npm', ['ci']);
    run('node', ['record.mjs', '--publish']);
    say('Your results, picture and settings are as they were.');
    return true;
  } catch (error) {
    say((error as Error).message.trim());
    return false;
  }
}
