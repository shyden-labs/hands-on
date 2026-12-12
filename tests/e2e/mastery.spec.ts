// Medals for doing things well, shown in the Progress section (shyden-labs/hands-on#38).
import { contrast, expect, test } from './player.ts';
import type { Page } from '@playwright/test';

const trackOf = (player: Page, card: string) =>
  player.locator('article.track', { has: player.getByRole('heading', { name: card, exact: true }) });

test('the Mastery card and its two ladders show in Progress, readable in light and dark', async ({ player }) => {
  await player.locator('#nav').getByRole('button', { name: 'Progress' }).click();

  const mastery = trackOf(player, 'Mastery');
  await expect(mastery.locator('header span')).toHaveText(/ of 15$/);
  for (const [id, name, what] of [
    ['stage-1', 'Copyist Graduate', 'Clear stage 1, Copyist: difficulties 1 to 5'],
    ['stage-10', 'Architect Graduate', 'Clear stage 10'],
    ['mastery-unshaken', 'Unshaken', 'Get 10 right in a row at difficulty 26 or higher'],
  ] as const)
    await test.step(name, async () => {
      const medal = mastery.locator(`[data-id="${id}"]`);
      await medal.scrollIntoViewIfNeeded();
      await medal.click();
      await expect(mastery.locator('.which b')).toHaveText(name);
      await expect(mastery).toContainText(what);
    });

  for (const [card, id, name] of [
    ['Perfect days', 'perfect-3', 'Spotless Newcomer'],
    ['Right first time', 'first-1', 'Sharpshooter Newcomer'],
  ] as const)
    await test.step(card, async () => {
      const track = trackOf(player, card);
      await expect(track.locator('header span')).toHaveText(/ of 25$/);
      await track.locator(`[data-id="${id}"]`).click();
      await expect(track.locator('.which b')).toHaveText(name);
    });

  for (const colorScheme of ['light', 'dark'] as const)
    await test.step(colorScheme, async () => {
      await player.emulateMedia({ colorScheme });
      for (const part of [mastery.getByRole('heading', { name: 'Mastery', exact: true }), mastery.locator('.which b')])
        expect.soft(await contrast(part)).toBeGreaterThanOrEqual(4.5);
    });
});
