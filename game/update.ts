// Updates a copy of this repository to the newest version. A copy made from a template shares no history with the
// original, so the code is replaced whole. The player's results, picture and settings are in files git ignores, so they stay.

interface Tools {
  say: (line: string) => void;
  /** Runs a command, and throws what it said if it fails. */
  run: (command: string, args: string[]) => string;
}

const ORIGINAL = 'https://github.com/shyden-labs/hands-on';

/** The newest version among the tags `git ls-remote` lists. */
export function newest(tags: string): string | undefined {
  const versions = [...tags.matchAll(/refs\/tags\/(v\d+\.\d+\.\d+)$/gm)].flatMap((match) => match.slice(1));
  return versions.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1);
}

/** Why this copy cannot be updated, if it cannot. */
function refusal(run: Tools['run']): string | undefined {
  if (/[/:]shyden-labs\/hands-on(\.git)?\s*$/.test(run('git', ['remote', 'get-url', 'origin'])))
    return 'This is the original, not a copy of it.';
  if (run('git', ['status', '--porcelain']).trim()) return 'Commit or undo your own changes first, so none of them are lost.';
  return undefined;
}

function unchanged(run: Tools['run']): boolean {
  try {
    run('git', ['diff', '--cached', '--quiet', 'HEAD']);
    return true;
  } catch {
    return false;
  }
}

function replaceCode({ say, run }: Tools): void {
  const no = refusal(run);
  if (no) throw new Error(no);
  const version = newest(run('git', ['ls-remote', '--tags', '--refs', ORIGINAL]));
  if (!version) throw new Error('There is no version to update to yet.');
  run('git', ['fetch', '--depth', '1', ORIGINAL, `refs/tags/${version}`]);
  run('git', ['read-tree', '--reset', '-u', 'FETCH_HEAD']);
  if (unchanged(run)) {
    say(`Already at ${version}, the newest version.`);
    return;
  }
  run('git', ['commit', '--message', `Update to ${version}`]);
  run('git', ['push', 'origin', 'HEAD']);
  // The page is always built from the newest release.
  run('gh', ['release', 'create', version, '--title', version, '--notes', 'Updated from shyden-labs/hands-on.']);
  run('npm', ['ci']);
  run('node', ['record.mjs', '--publish']);
  say(`Updated to ${version}. Your results, picture and settings are as they were.`);
}

/** Updates the copy. Returns whether it worked. */
export function update(tools: Tools): boolean {
  try {
    replaceCode(tools);
    return true;
  } catch (error) {
    tools.say((error as Error).message.trim());
    return false;
  }
}
