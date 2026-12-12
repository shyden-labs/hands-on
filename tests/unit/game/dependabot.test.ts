// A copy runs no Dependabot version updates (shyden-labs/hands-on#98): it keeps the original's file, whose checks read
// it, with each updater's open pull request limit at 0, which GitHub documents as turning that updater's version
// updates off while security updates keep their own limit.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withoutVersionUpdates } from '../../../game/dependabot.ts';

const ORIGINAL = readFileSync('.github/dependabot.yml', 'utf8');

describe('a copy without Dependabot version updates', () => {
  it('sets each limit to 0 and changes nothing else', () => {
    const text =
      "  - package-ecosystem: 'npm'\n    open-pull-requests-limit: 10\n  - package-ecosystem: 'docker'\n    open-pull-requests-limit: 5\n";
    expect(withoutVersionUpdates(text)).toBe(
      "  - package-ecosystem: 'npm'\n    open-pull-requests-limit: 0\n  - package-ecosystem: 'docker'\n    open-pull-requests-limit: 0\n",
    );
  });

  it("turns off every updater in the original's file", () => {
    const quiet = withoutVersionUpdates(ORIGINAL);
    const updaters = quiet.match(/^ {2}- package-ecosystem:/gm)?.length ?? 0;
    expect([updaters > 0, quiet.match(/^ {4}open-pull-requests-limit: 0$/gm)?.length]).toEqual([true, updaters]);
  });

  it('leaves a file already turned off as it is', () => {
    const quiet = withoutVersionUpdates(ORIGINAL);
    expect(withoutVersionUpdates(quiet)).toBe(quiet);
  });
});
