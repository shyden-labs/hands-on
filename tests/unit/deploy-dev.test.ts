// Each merge to main deploys the sign-in Worker to DEV and smokes it, from repo-template's deploy-worker workflow
// (shyden-labs/hands-on#232, shyden-labs/repo-template#312). DEV can never deploy PROD: the job names only the `dev`
// environment, whose token reaches the non-prod Cloudflare account alone.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const FILE = '.github/workflows/deploy-dev.yml';
const text = existsSync(FILE) ? readFileSync(FILE, 'utf8') : '';
interface Job {
  uses?: string;
  with?: Record<string, string>;
  secrets?: Record<string, string> | string;
  permissions?: Record<string, string>;
}
const workflow = (parse(text || '{}') ?? {}) as { on?: Record<string, unknown>; permissions?: object; jobs?: Record<string, Job> };
const job = workflow.jobs?.['deploy-worker'] ?? {};
// The DEV Worker's own answer to a call with no repository, measured on DEV 2026-12-26.
const DEV_WORKER = 'https://hands-on-sign-in-dev.shyden-labs-dev.workers.dev';

describe('the DEV deploy', () => {
  it('runs on every push to main and on nothing else', () => {
    expect(workflow.on).toEqual({ push: { branches: ['main'] } });
  });

  it('grants nothing at the top and only what the deploy reads in its job', () => {
    expect(workflow.permissions).toEqual({});
    expect(job.permissions).toEqual({ contents: 'read' });
  });

  it('deploys the sign-in Worker in DEV mode, in the dev environment', () => {
    expect(job.with?.['environment']).toBe('dev');
    expect(job.with?.['deploy-command']).toBe('cd workers/sign-in && ../../node_modules/.bin/cf deploy --mode dev');
  });

  it('smokes the Worker just deployed by its own answer to a known route', () => {
    const smoke = job.with?.['smoke-command'] ?? '';
    expect(smoke).toContain(`${DEV_WORKER}/me`);
    expect(smoke).toContain('400');
    expect(smoke).toContain('This page cannot sign you in yet.');
  });

  it('passes only the two Cloudflare secrets, by name', () => {
    expect(job.secrets).toEqual({
      CLOUDFLARE_API_TOKEN: '${{ secrets.CLOUDFLARE_API_TOKEN }}',
      CLOUDFLARE_ACCOUNT_ID: '${{ secrets.CLOUDFLARE_ACCOUNT_ID }}',
    });
  });

  it('never names PROD', () => {
    expect(text).not.toMatch(/\bprod\b|--mode (?!dev)/i);
  });
});
