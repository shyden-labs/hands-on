import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from 'yaml';
import { RESULTS } from '../../game/publish.ts';

const text = readFileSync('.github/workflows/pages.yml', 'utf8');
const { jobs } = parse(text) as { jobs: Record<string, { environment?: unknown }> };

it('takes only the files of the player from the results branch, and the code only from a version', () => {
  expect(text).toContain(`for file in ${RESULTS.join(' ')}; do`);
  expect(text.match(/^ +ref: .*$/gm)?.map((line) => line.trim())).toEqual([
    'ref: refs/tags/${{ steps.live.outputs.tag }}',
    'ref: refs/heads/results',
  ]);
});

it('waits for approval before a new version goes live', () => {
  expect(jobs['approve']?.environment).toBe('prod');
});

it("dates the page in the player's own time zone", () => {
  expect(text).toContain('JSON.parse(fs.readFileSync("player.json", "utf8")).zone');
  expect(text).not.toContain('vars.');
});
