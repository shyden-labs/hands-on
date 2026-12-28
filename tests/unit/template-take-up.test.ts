// repo-template v0.5.0's take-up steps (shyden-labs/hands-on#256): a template release reaches Hands-On at
// Dependabot's next check, in one pull request (shyden-labs/repo-template#413, shyden-labs/repo-template#426),
// and a push stops the checks on older commits while a title edit stops none (shyden-labs/repo-template#432).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

interface Group {
  patterns?: string[];
  'exclude-patterns'?: string[];
}
interface Update {
  'package-ecosystem': string;
  cooldown?: { exclude?: string[] };
  groups?: Record<string, Group>;
}

const actions = (parse(readFileSync('.github/dependabot.yml', 'utf8')) as { updates: Update[] }).updates.find(
  (u) => u['package-ecosystem'] === 'github-actions',
);
const checks = (
  parse(readFileSync('.github/workflows/pull-request.yml', 'utf8')) as {
    jobs: { checks: { concurrency?: { group?: string; 'cancel-in-progress'?: string } } };
  }
).jobs.checks;

describe("Dependabot's github-actions entry", () => {
  it("lets the template's releases through the cooldown", () => {
    expect(actions?.cooldown?.exclude).toContain('shyden-labs/*');
  });
  it('moves every template workflow in one pull request, and keeps it out of patch-updates', () => {
    expect(actions?.groups?.['repo-template']?.patterns).toEqual(['shyden-labs/repo-template*']);
    expect(actions?.groups?.['patch-updates']?.['exclude-patterns']).toContain('shyden-labs/repo-template*');
  });
});

describe('the checks job', () => {
  it('stops its run on an older commit when a new one is pushed, and on nothing else', () => {
    expect(checks.concurrency).toEqual({
      group: 'checks-${{ github.event.pull_request.number }}',
      'cancel-in-progress': "${{ github.event.action == 'synchronize' }}",
    });
  });
});
