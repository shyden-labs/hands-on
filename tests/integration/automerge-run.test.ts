import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { parse } from 'yaml';

// Dependabot's auto-merge, run for real from the workflow's own step (shyden-labs/hands-on#89): it is turned on only
// when the base branch's rules require checks, as GitHub's auto-merge merges at once when none are required. A new
// copy has no rules until its setup adds them, and an unchecked update reached a copy's main that way.
interface Step {
  name?: string;
  run?: string;
  env?: Record<string, string>;
}
const steps = (parse(readFileSync('.github/workflows/dependabot-automerge.yml', 'utf8')) as { jobs: { automerge: { steps: Step[] } } }).jobs
  .automerge.steps;
const step = steps.find((s) => s.run?.includes('gh pr merge'));

let dir = '';
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = '';
});

/** Runs the step with a `gh` that answers the rules question with `rules` and records every call. */
function runWith(rules: unknown[]): { calls: string[]; stdout: string; status: number | null } {
  dir = mkdtempSync(join(tmpdir(), 'hands-on-automerge-'));
  const bin = join(dir, 'bin');
  mkdirSync(bin);
  const log = join(dir, 'calls.txt');
  const gh = join(bin, 'gh');
  writeFileSync(
    gh,
    [
      '#!/usr/bin/env node',
      `require('node:fs').appendFileSync(${JSON.stringify(log)}, process.argv.slice(2).join(' ') + '\\n');`,
      `if (process.argv[2] === 'api') process.stdout.write(${JSON.stringify(JSON.stringify(rules))});`,
    ].join('\n'),
  );
  chmodSync(gh, 0o755);
  const { stdout, status } = spawnSync('bash', ['-e', '-c', step?.run ?? 'exit 99'], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${bin}${delimiter}${process.env['PATH'] ?? ''}`,
      PR_URL: 'https://github.com/someone/hands-on/pull/1',
      REPO: 'someone/hands-on',
      BASE: 'main',
    },
  });
  const calls = (() => {
    try {
      return readFileSync(log, 'utf8').trim().split('\n');
    } catch {
      return [];
    }
  })();
  return { calls, stdout, status };
}

it("reads the base branch's rules from the pull request's own repository and branch", () => {
  expect(step?.env).toMatchObject({
    REPO: '${{ github.repository }}',
    BASE: '${{ github.event.pull_request.base.ref }}',
  });
});

it('turns auto-merge on when the base branch requires checks', () => {
  const { calls, status } = runWith([{ type: 'pull_request' }, { type: 'required_status_checks' }]);
  expect(status).toBe(0);
  expect(calls).toEqual([
    'api repos/someone/hands-on/rules/branches/main',
    'pr merge --auto --squash https://github.com/someone/hands-on/pull/1',
  ]);
});

it('leaves the pull request open, and says why, when no check is required yet', () => {
  const { calls, stdout, status } = runWith([]);
  expect(status).toBe(0);
  expect(calls).toEqual(['api repos/someone/hands-on/rules/branches/main']);
  expect(stdout).toContain('::notice title=automerge::');
});
