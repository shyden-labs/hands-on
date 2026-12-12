// The workflow that brings each new Hands-On release to a copy (shyden-labs/hands-on#66).
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from 'yaml';

interface Step {
  run?: string;
  env?: Record<string, string>;
}
interface Job {
  if?: string;
  permissions?: Record<string, string>;
  env?: Record<string, string>;
  steps?: Step[];
}

// Read in each test, so each one fails by its own name while the file is missing.
const text = () => readFileSync('.github/workflows/follow-releases.yml', 'utf8');
const workflow = () => parse(text()) as { on: Record<string, unknown>; jobs: Record<string, Job> };
const job = (name: string): Job => workflow().jobs[name] ?? {};

it('looks daily and by hand, and after each push to main, never in the original', () => {
  const { on } = workflow();
  expect(Object.keys(on).sort()).toEqual(['push', 'schedule', 'workflow_dispatch']);
  expect((on['schedule'] as unknown[]).length).toBe(1);
  expect(on['push']).toEqual({ branches: ['main'] });
  for (const name of ['follow', 'merged']) expect(job(name).if).toContain("github.repository != 'shyden-labs/hands-on'");
});

it("looks for a release with the owner's token, and nothing else", () => {
  expect(job('follow').if).toContain("github.event_name != 'push'");
  expect(job('follow').permissions).toEqual({});
  expect(job('follow').env).toEqual({
    HANDS_ON_UPDATE_TOKEN: '${{ secrets.HANDS_ON_UPDATE_TOKEN }}',
    GH_TOKEN: '${{ secrets.HANDS_ON_UPDATE_TOKEN }}',
  });
  expect(job('follow').steps?.at(-1)?.run).toBe('npm run follow');
});

it('releases a merged update with only the built-in token', () => {
  expect(job('merged').if).toContain("github.event_name == 'push'");
  expect(job('merged').permissions).toEqual({ contents: 'write', actions: 'write' });
  const last = job('merged').steps?.at(-1);
  expect(last?.run).toBe('npm run follow -- --merged "$MESSAGE"');
  expect(last?.env).toEqual({ MESSAGE: '${{ github.event.head_commit.message }}', GH_TOKEN: '${{ github.token }}' });
  expect(text()).not.toMatch(/run:.*\$\{\{ github\.event/);
});
