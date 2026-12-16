// Before a result is recorded, the copy on the laptop takes what was merged into its main on GitHub, such as a new
// release's update pull request (shyden-labs/hands-on#77), as a tool updates itself before it runs (Homebrew's
// auto-update). Results, picture and settings are in files git ignores, so a fast-forward keeps them. It never stops a
// record: when it cannot update, it says why and the record goes ahead on the code there is.

import { isOriginal, type Tools } from './update.ts';

const why = (reason: string) => `Not updated from GitHub: ${reason}. Recording as before.`;

/** The first line of what a failed command said, without git's trailing newline. */
const firstLine = (error: unknown) => (error instanceof Error ? error.message : String(error)).trim().split('\n')[0] ?? '';

/** Why the copy cannot simply fast-forward to GitHub's main, or nothing when it can. */
function reasonToStay(run: Tools['run']): string {
  const branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD']).trim();
  if (branch !== 'main') return `this copy is on ${branch}, not main`;
  if (run('git', ['status', '--porcelain', '--untracked-files=no']).trim()) return 'this copy has changes of its own';
  try {
    run('git', ['merge-base', '--is-ancestor', 'HEAD', 'origin/main']);
  } catch {
    return 'this main has commits of its own';
  }
  return '';
}

export function catchUp({ run, say }: Pick<Tools, 'run' | 'say'>): void {
  try {
    if (isOriginal(run)) return;
  } catch {
    return;
  }
  try {
    run('git', ['fetch', '--quiet', 'origin', 'main']);
  } catch {
    say(why('it could not be reached'));
    return;
  }
  try {
    const here = run('git', ['rev-parse', 'HEAD']).trim();
    const there = run('git', ['rev-parse', 'origin/main']).trim();
    if (here === there) return;
    const refused = reasonToStay(run);
    if (refused) {
      say(why(refused));
      return;
    }
    run('git', ['merge', '--ff-only', '--quiet', 'origin/main']);
    say(`Took the update merged on GitHub (${there.slice(0, 7)}) before recording.`);
  } catch (error) {
    say(why(`git refused the update (${firstLine(error)})`));
  }
}
