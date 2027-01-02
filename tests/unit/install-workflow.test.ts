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
  jobs: Record<string, { 'runs-on'?: string; 'timeout-minutes'?: number; permissions?: Record<string, string>; steps: Step[] }>;
};

// GitHub's arm64 Macs ran short in December 2026 and the macOS install got no runner, so it uses the free Intel pool on
// macOS 26, Shyden's choice (shyden-labs/hands-on#330).
it('runs the macOS install on the macOS 26 Intel pool', () => {
  expect(workflow.jobs['macos']?.['runs-on']).toBe('macos-26-intel');
});

// Run 53241121968 stalled in the macOS install and was cut off at the job's 20 minutes with no log kept at all
// (shyden-labs/hands-on#352). Its own limit fails the step first, so the job ends normally and the log shows the phase.
// The longest of 20 green runs took 391 s.
it('bounds the macOS install step below the job, so a stall fails with its log kept', () => {
  const job = workflow.jobs['macos'];
  const step = job?.steps.find((s) => s.run?.includes('tests/install/unix.sh mac'));
  expect(step?.['timeout-minutes']).toBe(12);
  expect(step?.['timeout-minutes']).toBeLessThan(job?.['timeout-minutes'] ?? 0);
});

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
  const download = steps.findIndex((step) => step.run?.includes('docker pull "$IMAGE"'));
  const install = steps.findIndex((step) => step.run?.includes('tests/install/unix.sh'));
  expect(download, 'a step pulls the image').toBeGreaterThanOrEqual(0);
  expect(download, 'it comes before the install test').toBeLessThan(install);
  expect(steps[download]?.name).toMatch(/^Download the image/);
  expect(steps[download]?.['timeout-minutes']).toBeLessThanOrEqual(10);
});

// Shyden, 2026-12-13: "if a download fails, it should automatically retry itself in the same run (not retry the run,
// just the download)" (shyden-labs/hands-on#171): the download step tries up to 3 times before it fails, naming the image.
it('tries a failed image download again within the step, up to 3 times, naming the image', () => {
  const step = (workflow.jobs['linux']?.steps ?? []).find((s) => s.name?.startsWith('Download the image'));
  const run = step?.run ?? '';
  expect(run).toMatch(/for attempt in 1 2 3/);
  expect(run).toMatch(/docker pull "\$IMAGE" && exit 0/);
  expect(run).toMatch(/sleep/);
  expect(run).toMatch(/::error::.*\$IMAGE/);
});
