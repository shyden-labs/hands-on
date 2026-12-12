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
  const parts = (version: string) => version.slice(1).split('.').map(Number);
  const [x, y] = [parts(a), parts(b)];
  const first = x.findIndex((n, i) => n !== y[i]);
  return first !== -1 && (x[first] ?? 0) > (y[first] ?? 0);
}

function openUpdate({ say, run }: Tools, version: string): void {
  const branch = `update/${version}`;
  const states = (JSON.parse(run('gh', ['pr', 'list', '--head', branch, '--state', 'all', '--json', 'state'])) as { state: string }[]).map(
    ({ state }) => state,
  );
  if (states.includes('OPEN')) {
    say(`The update to ${version} is already open, waiting for its checks.`);
    return;
  }
  if (states.length > 0) {
    say(`The update to ${version} was closed without merging, so it is left alone. npm run update takes it by hand.`);
    return;
  }
  // A run that pushed the branch but stopped before opening its pull request left it ready: it is opened as it is.
  if (!run('git', ['ls-remote', '--heads', 'origin', branch]).trim()) {
    run('git', ['switch', '--create', branch]);
    takeVersion(run, version);
    run('git', ['commit', '--message', title(version)]);
    run('git', ['push', 'origin', branch]);
  }
  run('gh', ['pr', 'create', '--head', branch, '--title', title(version), '--body', BODY]);
  run('gh', ['pr', 'merge', branch, '--auto', '--squash']);
  say(`Opened the update to ${version}. It merges by itself once the checks pass.`);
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
      say('The secret HANDS_ON_UPDATE_TOKEN is missing or empty, so no update can be opened. Run npm run setup in your copy to make it.');
      return false;
    }
    const version = liveVersion(run);
    const mine = copyVersion(run);
    if (mine && !isNewer(version, mine)) {
      say(`Already at ${mine}, the newest version.`);
      return true;
    }
    openUpdate(tools, version);
    return true;
  } catch (error) {
    say((error as Error).message.trim());
    return false;
  }
}

/** After a commit lands on main: when it is an update, makes the copy's release and starts its page. */
export function afterMerge({ say, run }: Tools, message: string): boolean {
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
