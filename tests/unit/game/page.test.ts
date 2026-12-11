import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const page = readFileSync('page.html', 'utf8');

it('offers a copy of the template in place of a prompt', () => {
  expect(page).toContain('href="https://github.com/shyden-labs/hands-on/generate"');
  expect(page).toContain('Use this template');
  expect(page).not.toMatch(/D\.prompt|id="recipe"|Copy the prompt/);
});
it('names the player it is built for, and no one else', () => {
  expect(page.match(/__NAME__/g)).toHaveLength(2);
  expect(page.replaceAll('Shyden Labs', '')).not.toMatch(/Shyden/);
});
