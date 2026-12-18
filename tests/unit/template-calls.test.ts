import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';

/**
 * Hands-On calls repo-template's checks at one release instead of keeping copies of them (Shyden's ruling of
 * 2026-12-18, shyden-labs/repo-template#361; shyden-labs/hands-on#256). GitHub's lockfile does not pin a call to a
 * reusable workflow, so each call names the release's full commit, with the release as a comment that Dependabot moves.
 */

const ENTRY = '.github/workflows/pull-request.yml';
// dependabot-automerge.yml stays Hands-On's own: it turns auto-merge on only once the base branch requires checks, so a
// new copy merges nothing before its setup protects main (shyden-labs/hands-on#89); the template's has no such guard yet.
const CALLED = ['checks', 'sonarcloud', 'workflow-lint'];
const CALL = /^shyden-labs\/repo-template\/\.github\/workflows\/([a-z-]+)\.yml@([0-9a-f]{40})$/;
const COMMENT = /uses: shyden-labs\/repo-template\/\.github\/workflows\/[a-z-]+\.yml@[0-9a-f]{40} # (v\d+\.\d+\.\d+)$/gm;

const text = readFileSync(ENTRY, 'utf8');
const jobs = (parse(text) as { jobs: Record<string, { uses?: string }> }).jobs;

describe("repo-template's checks", () => {
  it.each(CALLED)('are called from repo-template for the %s job, by full commit', (job) => {
    expect(jobs[job]?.uses ?? '').toMatch(CALL);
    expect(CALL.exec(jobs[job]?.uses ?? '')?.[1]).toBe(job);
  });

  it('are all called at one commit, each naming the same release', () => {
    const commits = new Set(CALLED.map((job) => CALL.exec(jobs[job]?.uses ?? '')?.[2]));
    const releases = new Set([...text.matchAll(COMMENT)].map((m) => m[1]));
    expect([commits.size, releases.size, [...text.matchAll(COMMENT)].length]).toEqual([1, 1, CALLED.length]);
  });

  it.each(CALLED)('are no longer copied: .github/workflows/%s.yml is gone', (job) => {
    expect(existsSync(`.github/workflows/${job}.yml`)).toBe(false);
  });
});
