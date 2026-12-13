// Sends the player's results to the repository's `results` branch, and has the public page rebuilt from them.

/** The player's own files: everything the page needs that `main` does not hold. */
export const RESULTS = ['badge.txt', 'languages.json', 'limits.json', 'log.json', 'photo.jpg', 'player.json', 'seen.json'];
/** Those that the public page saves too. */
const SAVED_FROM_PAGE = ['badge.txt', 'photo.jpg', 'seen.json'];
const BRANCH = 'refs/heads/results';
/** What this laptop last published, so a file the page has changed since can be told apart. */
const PUBLISHED = 'refs/hands-on/published';

type Run = (command: string, args: string[], input?: string) => string;

/** Each ordinary file in a commit, with the ID of its contents. A link is left out: it could lead to any file on this laptop. */
function filesIn(run: Run, commit: string): Map<string | undefined, string | undefined> {
  const files = run('git', ['ls-tree', commit]).matchAll(/^100644 blob (\S+)\t(.+)$/gm);
  return new Map(Array.from(files, ([, id, name]) => [name, id]));
}

/** Nothing has been published from this laptop until its first time. */
function lastPublished(run: Run): ReturnType<typeof filesIn> {
  try {
    return filesIn(run, PUBLISHED);
  } catch {
    return new Map();
  }
}

/** Brings here what the page has saved since the last publish, so that publishing never undoes it. */
function takeFromPage(run: Run, commit: string): void {
  const ours = lastPublished(run);
  const theirs = filesIn(run, commit);
  const changed = SAVED_FROM_PAGE.filter((name) => theirs.has(name) && theirs.get(name) !== ours.get(name));
  if (changed.length) run('git', ['restore', `--source=${commit}`, '--worktree', '--', ...changed]);
}

/** Makes the commit from the files as they are, so the checkout and its branch are left alone. */
function pushResults(run: Run, has: (name: string) => boolean): void {
  const git = (args: string[], input?: string) => run('git', args, input).trim();
  const [before] = git(['ls-remote', 'origin', BRANCH]).split('\t');
  if (before) {
    git(['fetch', '--quiet', 'origin', BRANCH]);
    takeFromPage(run, before);
  }
  const tree = RESULTS.filter(has).map((name) => `100644 blob ${git(['hash-object', '-w', name])}\t${name}\n`);
  const made = git(['mktree'], tree.join(''));
  const commit = git(['commit-tree', made, ...(before ? ['-p', before] : []), '-m', 'Record a result']);
  git(['push', '--quiet', 'origin', `${commit}:${BRANCH}`]);
  git(['update-ref', PUBLISHED, commit]);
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
