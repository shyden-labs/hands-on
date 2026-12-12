// The Windows install checks call GitHub's API as the job, never anonymously (shyden-labs/hands-on#83): an anonymous
// call shares 60 an hour with every other job on the runner's address.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from 'yaml';

interface Step {
  run?: string;
  env?: Record<string, string>;
}
const workflow = parse(readFileSync('.github/workflows/install.yml', 'utf8')) as {
  jobs: Record<string, { permissions?: Record<string, string>; steps: Step[] }>;
};

it("gives the Windows install the job's own read-only token", () => {
  const job = workflow.jobs['windows'];
  const install = job?.steps.find((step) => step.run?.includes('tests/install/windows.ps1'));
  expect(install?.env?.['GITHUB_TOKEN']).toBe('${{ github.token }}');
  expect(job?.permissions).toEqual({ contents: 'read' });
});
