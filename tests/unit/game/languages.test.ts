// The languages in the game are the ones the player uses in their active GitHub projects (shyden-labs/hands-on#40,
// slice 2). Active: repos GitHub lists for them as owner or organisation member, not forks, not archived, pushed in
// the last 90 days. The languages are GitHub's language-bar ones, plus YAML, JSON, SQL and Markdown when a project
// has files of those kinds, which GitHub's bar leaves out.
import { describe, expect, it } from 'vitest';
import { refreshLanguages, scanLanguages } from '../../../game/languages.ts';

const NOW = new Date('2026-12-13T00:00:00Z');
const LIST =
  'gh api --paginate user/repos?affiliation=owner,organization_member&per_page=100 --jq .[] | {full_name, fork, archived, pushed_at}';

/** The player's repos as GitHub lists them, and what each answers. */
function scan(repos: object[], answers: Record<string, string | Error> = {}) {
  const ran: string[] = [];
  const result = () =>
    scanLanguages((command, args) => {
      const call = [command, ...args].join(' ');
      ran.push(call);
      if (call === LIST) return repos.map((repo) => JSON.stringify(repo)).join('\n');
      const answer = Object.entries(answers).find(([start]) => call.startsWith(start))?.[1] ?? '';
      if (answer instanceof Error) throw answer;
      return answer;
    }, NOW);
  return { result, ran };
}
const repo = (full_name: string, pushed_at = '2026-12-01T00:00:00Z', more = {}) => ({
  full_name,
  fork: false,
  archived: false,
  pushed_at,
  ...more,
});

describe("the languages in the player's active GitHub projects", () => {
  it("joins each active project's languages, sorted, each once", () => {
    const { result } = scan([repo('ada/game'), repo('labs/site')], {
      'gh api repos/ada/game/languages': 'TypeScript\nCSS\n',
      'gh api repos/labs/site/languages': 'TypeScript\nKotlin\n',
    });
    expect(result()).toEqual(['CSS', 'Kotlin', 'TypeScript']);
  });

  it('adds YAML, JSON, SQL and Markdown from the files a project holds', () => {
    const { result } = scan([repo('ada/game')], {
      'gh api repos/ada/game/languages': 'Go\n',
      'gh api repos/ada/game/git/trees/HEAD?recursive=1': '.github/ci.yaml\ndata/a.json\ndb/schema.sql\nREADME.md\nsrc/main.go\n',
    });
    expect(result()).toEqual(['Go', 'JSON', 'Markdown', 'SQL', 'YAML']);
  });

  it('reads .yml and .markdown too, and nothing from a name that only contains them', () => {
    const { result } = scan([repo('ada/game')], {
      'gh api repos/ada/game/git/trees/HEAD?recursive=1': 'ci.yml\nnotes.markdown\nyml-notes.txt\njson\n',
    });
    expect(result()).toEqual(['Markdown', 'YAML']);
  });

  it('leaves out forks, archived projects and ones pushed more than 90 days ago, keeping one pushed exactly 90 days ago', () => {
    const { result, ran } = scan([
      repo('ada/fork', undefined, { fork: true }),
      repo('ada/old', undefined, { archived: true }),
      repo('ada/stale', '2026-09-13T23:59:59Z'),
      repo('ada/edge', '2026-09-14T00:00:00Z'),
    ]);
    result();
    expect(ran.filter((call) => call !== LIST)).toEqual([
      'gh api repos/ada/edge/languages --jq keys[]',
      'gh api repos/ada/edge/git/trees/HEAD?recursive=1 --jq .tree[].path',
    ]);
  });

  it('fails naming the call when GitHub cannot be reached', () => {
    const { result } = scan([repo('ada/game')], { 'gh api repos/ada/game/languages': new Error('could not connect') });
    expect(result).toThrow('Reading the languages of ada/game failed: could not connect');
  });

  it('fails naming why when the list of projects cannot be read', () => {
    const run = () => {
      throw new Error('not logged in');
    };
    expect(() => scanLanguages(run, NOW)).toThrow('Reading your GitHub projects failed: not logged in');
  });
});

describe('refreshing the saved languages, on request (shyden-labs/hands-on#40; Shyden, 2026-12-13)', () => {
  it('scans and saves the list as JSON', () => {
    const saved: string[] = [];
    const run = (command: string, args: string[]) => {
      const call = [command, ...args].join(' ');
      if (call === LIST) return JSON.stringify(repo('ada/game'));
      if (call.startsWith('gh api repos/ada/game/languages')) return 'TypeScript\nCSS\n';
      return '';
    };
    expect(refreshLanguages(run, NOW, (text) => saved.push(text))).toEqual(['CSS', 'TypeScript']);
    expect(saved).toEqual(['["CSS","TypeScript"]\n']);
  });
  it('saves nothing when the scan fails, and says what it was reading', () => {
    const saved: string[] = [];
    expect(() =>
      refreshLanguages(
        () => {
          throw new Error('HTTP 401');
        },
        NOW,
        (text) => saved.push(text),
      ),
    ).toThrow('Reading your GitHub projects failed: HTTP 401');
    expect(saved).toEqual([]);
  });
});
