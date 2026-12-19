import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

/**
 * A job that installs packages takes them from npm's cache when it is there (Shyden, 2026-12-13; shyden-labs/hands-on#300),
 * the way actions/setup-node does it ("Caching global packages data"): keyed on the lockfile, so a changed lockfile is
 * downloaded. A job that publishes restores nothing, so a poisoned cache reaches no player (zizmor, "cache-poisoning").
 */
interface Step {
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
}
const FOLDER = '.github/workflows';
const jobs = readdirSync(FOLDER)
  .filter((file) => file.endsWith('.yml'))
  .flatMap((file) => {
    const workflow = parse(readFileSync(join(FOLDER, file), 'utf8')) as { jobs: Record<string, { steps?: Step[] }> };
    return Object.entries(workflow.jobs).map(([name, { steps = [] }]) => ({ job: `${file} / ${name}`, steps }));
  });
const nodeSetUp = (steps: Step[]) => steps.find((step) => step.uses?.startsWith('actions/setup-node@'))?.with;
const INSTALLS = ['browser.yml / browser', 'browser.yml / webkit', 'browser.yml / merge', 'visual.yml / visual'];

describe("npm's cache in CI", () => {
  it('is checked in every job that installs packages', () => {
    const installing = jobs.filter(({ steps }) => steps.some((step) => /npm-ci\.ts|\bnpm (ci|install)\b/.test(step.run ?? '')));
    expect(installing.map(({ job }) => job)).toEqual(INSTALLS);
  });

  it.each(INSTALLS)('is used by %s', (name) => {
    const set = nodeSetUp(jobs.find(({ job }) => job === name)?.steps ?? []);
    expect(set).toMatchObject({ cache: 'npm' });
    expect(set).not.toHaveProperty('package-manager-cache');
  });

  it.each(['pages.yml / build', 'follow-releases.yml / follow', 'follow-releases.yml / merged'])(
    'is not restored by %s, which publishes',
    (name) => {
      const set = nodeSetUp(jobs.find(({ job }) => job === name)?.steps ?? []);
      expect(set).toMatchObject({ 'package-manager-cache': false });
      expect(set).not.toHaveProperty('cache');
    },
  );
});
