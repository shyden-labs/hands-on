// The languages in the game are the ones the player uses in their active GitHub projects (shyden-labs/hands-on#40,
// slice 2; Shyden's rulings on that ticket, 2026-12-12 and 2026-12-13).

type Run = (command: string, args: string[]) => string;

/** A project as GitHub lists it for the player. */
interface Repo {
  full_name: string;
  fork: boolean;
  archived: boolean;
  pushed_at: string;
}

/** Dependabot's inactivity window: a project pushed to within it is active. */
const ACTIVE_DAYS = 90;
const DAY = 24 * 60 * 60 * 1000;

/** Kinds of file GitHub's language bar leaves out, added back when a project holds one (Shyden, 2026-12-12). */
const FILE_KINDS: [language: string, ending: RegExp][] = [
  ['YAML', /\.ya?ml$/i],
  ['JSON', /\.json$/i],
  ['SQL', /\.sql$/i],
  ['Markdown', /\.(md|markdown)$/i],
];

/** Runs one GitHub call, and on failure says what it was reading and why it failed. */
function read(run: Run, what: string, args: string[]): string {
  try {
    return run('gh', ['api', ...args]);
  } catch (error) {
    throw new Error(`Reading ${what} failed: ${(error as Error).message.trim()}`, { cause: error });
  }
}

/** The player's own and organisation projects that are not forks, not archived, and pushed in the last 90 days. */
function activeRepos(run: Run, now: Date): string[] {
  const listed = read(run, 'your GitHub projects', [
    '--paginate',
    'user/repos?affiliation=owner,organization_member&per_page=100',
    '--jq',
    '.[] | {full_name, fork, archived, pushed_at}',
  ]);
  return listed
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Repo)
    .filter((repo) => !repo.fork && !repo.archived && now.getTime() - Date.parse(repo.pushed_at) <= ACTIVE_DAYS * DAY)
    .map((repo) => repo.full_name);
}

/** Every language the player uses in their active GitHub projects, sorted, each once. */
export function scanLanguages(run: Run, now: Date): string[] {
  const found = new Set<string>();
  for (const repo of activeRepos(run, now)) {
    const what = `the languages of ${repo}`;
    for (const language of read(run, what, [`repos/${repo}/languages`, '--jq', 'keys[]']).split('\n')) {
      if (language) found.add(language);
    }
    const paths = read(run, what, [`repos/${repo}/git/trees/HEAD?recursive=1`, '--jq', '.tree[].path']).split('\n');
    for (const [language, ending] of FILE_KINDS) if (paths.some((path) => ending.test(path))) found.add(language);
  }
  return [...found].sort((a, b) => a.localeCompare(b, 'en'));
}

/**
 * Scans the player's active GitHub projects and saves their languages (shyden-labs/hands-on#40). Run on request, by the
 * player in their own terminal (npm run languages) and once by the setup wizard, never on each recording (Shyden,
 * 2026-12-13: "Refresh on request"). A failing scan saves nothing and throws, naming the call.
 */
export function refreshLanguages(run: Run, now: Date, save: (text: string) => void): string[] {
  const found = scanLanguages(run, now);
  save(`${JSON.stringify(found)}\n`);
  return found;
}
