// Sends the player's results to the repository's `results` branch, and has the public page rebuilt from them.

/** The player's own files: everything the page needs that `main` does not hold. */
export const RESULTS = ['badge.txt', 'limits.json', 'log.json', 'photo.jpg', 'player.json'];
const BRANCH = 'refs/heads/results';

type Run = (command: string, args: string[], input?: string) => string;

/** Makes the commit from the files as they are, so the checkout and its branch are left alone. */
function pushResults(run: Run, has: (name: string) => boolean): void {
  const git = (args: string[], input?: string) => run('git', args, input).trim();
  const tree = RESULTS.filter(has).map((name) => `100644 blob ${git(['hash-object', '-w', name])}\t${name}\n`);
  const made = git(['mktree'], tree.join(''));
  const [before] = git(['ls-remote', 'origin', BRANCH]).split('\t');
  if (before) git(['fetch', '--quiet', 'origin', BRANCH]);
  const commit = git(['commit-tree', made, ...(before ? ['-p', before] : []), '-m', 'Record a result']);
  git(['push', '--quiet', 'origin', `${commit}:${BRANCH}`]);
}

const isOn = (run: Run): boolean => {
  try {
    return run('git', ['config', '--get', 'hands-on.publish']).trim() === 'true';
  } catch {
    // git fails when the setting has never been made.
    return false;
  }
};

/** Publishes the results, once `git config hands-on.publish true` has turned that on. Returns what to say. */
export function publish({ run, has }: { run: Run; has: (name: string) => boolean }): string[] {
  if (!isOn(run)) return [];
  try {
    pushResults(run, has);
    run('gh', ['workflow', 'run', 'pages.yml', '--ref', 'main']);
    return ['The public page is being updated'];
  } catch (error) {
    const why = (error as Error).message.replace(/\n[^]*/, '');
    return [`THE PUBLIC PAGE WAS NOT UPDATED: ${why}. The result itself is saved.`];
  }
}
