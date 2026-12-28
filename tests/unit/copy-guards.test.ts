// A copy of Hands-On has none of Shyden's secrets, so the jobs that use them run only in the original, and a
// copy's checks can pass (shyden-labs/hands-on#66).
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from 'yaml';

interface Job {
  if?: string;
  with?: Record<string, unknown>;
}

const jobsOf = (file: string) => (parse(readFileSync(`.github/workflows/${file}`, 'utf8')) as { jobs: Record<string, Job> }).jobs;
const ORIGINAL = "github.repository == 'shyden-labs/hands-on'";

it('runs the SonarCloud job only in the original', () => {
  expect(jobsOf('pull-request.yml')['sonarcloud']?.if).toBe(ORIGINAL);
});

it('uploads coverage only from the original', () => {
  expect(jobsOf('pull-request.yml')['checks']?.with?.['upload-coverage']).toBe(`\${{ ${ORIGINAL} }}`);
});

it('pings the daily heartbeat only from the original', () => {
  expect(jobsOf('daily.yml')['token-expiry']?.with?.['heartbeat']).toBe(`\${{ ${ORIGINAL} }}`);
});

// A copy's setup makes its first release itself, so the original's release job would only fail there, finding that
// release made already (shyden-labs/hands-on#190).
it('makes releases with their install scripts only in the original', () => {
  expect(jobsOf('release-assets.yml')['release']?.if).toBe(ORIGINAL);
});

// A copy has no DEV Worker or Cloudflare token, so only the original deploys the sign-in Worker (shyden-labs/hands-on#232).
it('deploys the sign-in Worker to DEV only from the original', () => {
  expect(jobsOf('deploy-dev.yml')['deploy-worker']?.if).toBe(ORIGINAL);
});
