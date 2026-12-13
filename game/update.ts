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
