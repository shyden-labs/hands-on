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
it('saves through GitHub alone, and no longer through a Claude artifact', () => {
  expect(page).not.toMatch(/window\.claude|_blob|profile\//);
  expect(page).not.toContain('id="link"');
});
it('says nothing about its player but what their own file says', () => {
  expect(page).toContain('__ABOUT__');
  expect(page).not.toMatch(/ShyTalk|Yawelo/);
});
