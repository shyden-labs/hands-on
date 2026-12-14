import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const page = readFileSync('page.html', 'utf8');

it('offers one way to make your own, Get started, in place of a prompt (shyden-labs/hands-on#112)', () => {
  expect(page).toContain('<a class="cta" href="https://github.com/shyden-labs/hands-on/blob/main/docs/install.md">Get started</a>');
  expect(page.match(/class="cta"/g)).toHaveLength(1);
  expect(page).not.toMatch(/Use this template|hands-on\/generate/);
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

// Sign in with GitHub (shyden-labs/hands-on#185): no pasted key and no #edit; the owner signs in at the foot.
it('has a Sign in with GitHub button by the name, not in the foot, hidden until the page knows it can sign in, and says why in words', () => {
  expect(page).toMatch(
    /<header[^]*<p id="signAsk" hidden>[^]*<button type="button" class="ghButton" id="signIn">[^]*Sign in with GitHub\s*<\/button>[^]*<\/header>/,
  );
  expect(page).not.toMatch(/<footer[^]*signIn[^]*<\/footer>/);
  expect(page).toMatch(/<output id="signSaid" class="said" aria-live="polite"><\/output>/);
});
it('takes no pasted key and offers nothing at #edit, and forgets an old key', () => {
  expect(page).not.toMatch(/keyBox|id="key"|personal-access-tokens|#edit/);
  expect(page.match(/hands-on-key/g)).toHaveLength(1);
  expect(page).toContain("localStorage.removeItem('hands-on-key')");
});
it('lets the owner wear a badge without changing the picture first', () => {
  expect(page).not.toContain('change your picture first');
});
