import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

/**
 * Every Dependabot entry names the same commit message as the template, so its pull requests are titled
 * `chore(<scope>): ...` in every project (shyden-labs/repo-template#531, after shyden-labs/playwright-devices#184;
 * shyden-labs/hands-on#333). Dependabot's options reference, `commit-message`:
 * https://docs.github.com/en/code-security/dependabot/working-with-dependabot/dependabot-options-reference#commit-message--
 */
interface Update {
  'package-ecosystem': string;
  'commit-message'?: { prefix?: string; include?: string };
}
const config = parse(readFileSync('.github/dependabot.yml', 'utf8')) as { updates: Update[] };

describe('every Dependabot entry', () => {
  it.each(config.updates.map((update) => [update['package-ecosystem'], update] as const))(
    '%s titles its pull requests chore(<scope>): ...',
    (_ecosystem, update) => {
      expect(update['commit-message']).toEqual({ prefix: 'chore', include: 'scope' });
    },
  );
});
