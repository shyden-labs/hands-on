// The one check a copy's main requires: every other pull-request job passed (shyden-labs/hands-on#66).
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { main, readyProblem } from '../../scripts/ready.ts';

const MAY_SKIP = ['sonarcloud', 'dependabot-automerge'];
const passed = { checks: { result: 'success' }, browser: { result: 'success' }, sonarcloud: { result: 'skipped' } };

describe('readyProblem', () => {
  it('passes when every job passed, or was skipped where that is allowed', () => {
    expect(readyProblem(passed, MAY_SKIP)).toBeNull();
  });
  it.each(['failure', 'cancelled'])('names a job whose result is %s', (result) => {
    expect(readyProblem({ ...passed, browser: { result } }, MAY_SKIP)).toBe(`browser: ${result}`);
  });
  it('refuses a skipped job that must run', () => {
    expect(readyProblem({ ...passed, checks: { result: 'skipped' } }, MAY_SKIP)).toBe('checks: skipped');
  });
  it('names every job that did not pass, in order', () => {
    expect(readyProblem({ a: { result: 'failure' }, b: { result: 'success' }, c: { result: 'cancelled' } }, [])).toBe(
      'a: failure, c: cancelled',
    );
  });
});

describe('main', () => {
  const run = (env: Record<string, string | undefined>) => {
    const lines: string[] = [];
    return { code: main([], env, (line) => void lines.push(line)), lines };
  };
  it('passes with every job passed', () => {
    expect(run({ NEEDS: JSON.stringify(passed), MAY_SKIP: MAY_SKIP.join(' ') })).toEqual({ code: 0, lines: [] });
  });
  it('fails naming the jobs that did not pass', () => {
    const { code, lines } = run({ NEEDS: JSON.stringify({ browser: { result: 'failure' } }), MAY_SKIP: '' });
    expect(code).toBe(1);
    expect(lines).toEqual(['::error title=ready::Not every check passed: browser: failure']);
  });
  it('fails when the workflow passes no results', () => {
    expect(run({}).code).toBe(1);
  });
  it('refuses a skipped job when no job may be skipped', () => {
    const { code, lines } = run({ NEEDS: JSON.stringify({ sonarcloud: { result: 'skipped' } }) });
    expect(code).toBe(1);
    expect(lines).toEqual(['::error title=ready::Not every check passed: sonarcloud: skipped']);
  });
  it('writes its error to the error output by default', () => {
    const written = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    try {
      expect(main([], {})).toBe(1);
      expect(written).toHaveBeenCalledWith('::error title=ready::NEEDS is not set; the workflow passes toJSON(needs) in it.\n');
    } finally {
      written.mockRestore();
    }
  });
});

describe('the ready job', () => {
  interface Job {
    needs?: string[];
    if?: string;
    steps?: { run?: string; env?: Record<string, string> }[];
  }
  const jobs = () => (parse(readFileSync('.github/workflows/pull-request.yml', 'utf8')) as { jobs: Record<string, Job> }).jobs;

  it('waits for every other pull-request job, whatever their results', () => {
    const all = jobs();
    expect(all['ready']?.needs?.toSorted()).toEqual(
      Object.keys(all)
        .filter((name) => name !== 'ready')
        .toSorted(),
    );
    expect(all['ready']?.if).toBe('always()');
  });
  it('judges their results with scripts/ready.ts, allowing only SonarCloud and Dependabot to be skipped', () => {
    const step = jobs()['ready']?.steps?.at(-1);
    expect(step?.run).toBe('node scripts/ready.ts');
    expect(step?.env).toEqual({ NEEDS: '${{ toJSON(needs) }}', MAY_SKIP: MAY_SKIP.join(' ') });
  });
});
