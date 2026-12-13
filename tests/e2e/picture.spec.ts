import { contrast, expect, test } from './player.ts';

const SQUARE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('only the owner is offered editing, and GitHub refuses a wrong key', async ({ player }) => {
  // Real GitHub answers, so this is the real refusal.
  // SCRATCH (shyden-labs/hands-on#119, red first): GitHub answering slowly, as it did once on CI. Removed before merge.
  await player.route('https://api.github.com/**', async (route) => {
    await new Promise((done) => setTimeout(done, 7000));
    await route.continue();
  });
  const change = player.getByRole('button', { name: 'Change picture' });
  const key = player.getByLabel('GitHub key');
  const said = player.locator('#cropSaid');
  await expect(change).toBeHidden();
  await player.goto(`${player.url()}#edit`);
  await player.reload();
  await change.click();
  const choosing = player.waitForEvent('filechooser');
  await player.getByText('Upload a picture').click();
  await (await choosing).setFiles({ name: 'me.png', mimeType: 'image/png', buffer: SQUARE });
  await expect(player.locator('#crop')).toBeVisible();
  await expect(key).toBeHidden();

  await player.locator('#keep').click();
  await expect(key).toBeVisible();
  await expect(said).toHaveText('Paste your GitHub key, then save again.');
  for (const colorScheme of ['light', 'dark'] as const)
    await test.step(colorScheme, async () => {
      await player.emulateMedia({ colorScheme });
      for (const part of [said, key, player.locator('label[for="key"]')]) expect.soft(await contrast(part)).toBeGreaterThanOrEqual(4.5);
    });

  await key.fill('wrong');
  // The save asks GitHub first (game/store.ts); the test waits for GitHub's own answer, not a fixed 5 s, failing at a
  // stated ceiling that names the call (shyden-labs/hands-on#119). Measured 2026-12-13: 0.34 to 0.42 s from a Mac; once
  // over 5 s on CI. The ceiling leaves room inside the test's 30 s.
  const ASKED = 'https://api.github.com/repos/shyden-labs/hands-on/contents/photo.jpg';
  const answered = player
    .waitForResponse((reply) => reply.url().startsWith(ASKED), { timeout: 15_000 })
    .catch((error: unknown) => {
      throw new Error(`GitHub did not answer ${ASKED} within 15 s`, { cause: error });
    });
  await player.locator('#keep').click();
  expect((await answered).status(), 'GitHub refuses the wrong key').toBe(401);
  await expect(said).toContainText('not saved: GitHub did not accept the key');
  await expect(key).toHaveValue('');
  await player.reload();
  await expect(player.locator('#face img')).toHaveCount(0);
});
