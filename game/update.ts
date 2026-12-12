// Updates a copy of this repository to the newest version. A copy made from a template shares no history with the
// original, so the code is replaced whole. The player's results, picture and settings are in files git ignores, so they stay.

import { DEPENDABOT, withoutVersionUpdates } from './dependabot.ts';

export interface Tools {
  say: (line: string) => void;
  /** Runs a command, and throws what it said if it fails. */
  run: (command: string, args: string[]) => string;
  /** Reads a file in the copy, by its path there: empty when there is none. */
  read: (path: string) => string;
  /** Writes a file in the copy, by its path there. */
  save: (path: string, text: string) => void;
}

const ORIGINAL = 'https://github.com/shyden-labs/hands-on';

/** Whether this is the original repository, which is neither set up nor updated as a copy is. */
export function isOriginal(run: Tools['run']): boolean {
  return /[/:]shyden-labs\/hands-on(\.git)?\s*$/.test(run('git', ['remote', 'get-url', 'origin']));
}

/** The original's live release, which has been tested and approved; never a tag still waiting for that. */
export function liveVersion(run: Tools['run']): string {
  const version = run('gh', ['release', 'view', '--repo', 'shyden-labs/hands-on', '--json', 'tagName', '--jq', '.tagName']).trim();
  if (!/^v\d+\.\d+\.\d+$/.test(version)) throw new Error(`The newest release, ${version}, is not a version.`);
  return version;
}

/**
 * Replaces the code with that release's, whole, ready to commit. Files git ignores are left as they are. The copy keeps
 * Dependabot's version updates off (shyden-labs/hands-on#98).
 */
export function takeVersion({ run, read, save }: Tools, version: string): void {
  run('git', ['fetch', '--depth', '1', ORIGINAL, `refs/tags/${version}`]);
  run('git', ['read-tree', '--reset', '-u', 'FETCH_HEAD']);
  save(DEPENDABOT, withoutVersionUpdates(read(DEPENDABOT)));
  run('git', ['add', DEPENDABOT]);
}

/** Why this copy cannot be updated, if it cannot. */
function refusal(run: Tools['run']): string | undefined {
  if (isOriginal(run)) return 'This is the original, not a copy of it.';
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

function replaceCode(tools: Tools): void {
  const { say, run } = tools;
  const no = refusal(run);
  if (no) throw new Error(no);
  const version = liveVersion(run);
  takeVersion(tools, version);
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
