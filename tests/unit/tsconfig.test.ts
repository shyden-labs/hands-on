// The type check reads only the project's code: old backups and local check scripts sit in the checkout untracked,
// and their errors would hide a real one (shyden-labs/hands-on#181).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const { exclude } = JSON.parse(readFileSync('tsconfig.json', 'utf8')) as { exclude: string[] };

describe('the type check', () => {
  it.each(['backups', 'checks'])('skips the %s folder', (folder) => {
    expect(exclude).toContain(folder);
  });
});
