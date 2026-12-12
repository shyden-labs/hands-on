// Each release is made from its tag with the install scripts already attached (shyden-labs/hands-on#103). Releases
// here are immutable, so nothing can be attached once a release is published: GitHub's documented order is draft,
// attach, then publish, which `gh release create` follows when it is given files.
import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from 'yaml';

interface Workflow {
  on: Record<string, unknown>;
  jobs: Record<string, { permissions?: Record<string, string>; steps: { run?: string; env?: Record<string, string> }[] }>;
}
const read = (file: string) => parse(readFileSync(`.github/workflows/${file}`, 'utf8')) as Workflow;
const release = read('release-assets.yml');
const runs = Object.values(release.jobs).flatMap((job) => job.steps.flatMap((step) => (step.run ? [step.run] : [])));

it('runs when a version tag is pushed, and on nothing else', () => {
  expect(release.on).toEqual({ push: { tags: ['v*'] } });
});

it('creates the pre-release from the pushed tag with install.sh and install.ps1 in the same command', () => {
  expect(runs).toEqual([
    'gh release create "$TAG" install.sh install.ps1 --prerelease --verify-tag --title "$TAG" --notes-from-tag --repo "$GITHUB_REPOSITORY"',
  ]);
  const step = Object.values(release.jobs)[0]?.steps.find((s) => s.run?.startsWith('gh release create'));
  expect(step?.env).toEqual({ GH_TOKEN: '${{ github.token }}', TAG: '${{ github.ref_name }}' });
});

it('lets the job write releases and nothing more', () => {
  expect(Object.values(release.jobs).map((job) => job.permissions)).toEqual([{ contents: 'write' }]);
});

it('has no workflow attach files to a release already published, which an immutable release refuses', () => {
  const late = readdirSync('.github/workflows')
    .filter((file) => file.endsWith('.yml'))
    .filter((file) => readFileSync(`.github/workflows/${file}`, 'utf8').includes('gh release upload'));
  expect(late).toEqual([]);
});
