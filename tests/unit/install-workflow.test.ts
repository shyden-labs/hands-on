// The Windows install checks call GitHub's API as the job, never anonymously (shyden-labs/hands-on#83): an anonymous
// call shares 60 an hour with every other job on the runner's address.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from 'yaml';

interface Step {
  name?: string;
  run?: string;
  'timeout-minutes'?: number;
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

// A slow registry once spent 18 of the job's 20 minutes downloading Bazzite's 4.48 GB image, and the job was cancelled
// as if the install test hung (shyden-labs/hands-on#149). The download is its own step, named and bounded, first.
it('downloads each Linux image in a step of its own, named and bounded, before the install test', () => {
  const steps = workflow.jobs['linux']?.steps ?? [];
  const download = steps.findIndex((step) => step.run === 'docker pull "$IMAGE"');
  const install = steps.findIndex((step) => step.run?.includes('tests/install/unix.sh'));
  expect(download, 'a step pulls the image').toBeGreaterThanOrEqual(0);
  expect(download, 'it comes before the install test').toBeLessThan(install);
  expect(steps[download]?.name).toMatch(/^Download the image/);
  expect(steps[download]?.['timeout-minutes']).toBeLessThanOrEqual(10);
});
