// Time and season medals, shown in Calendar and Streaks (shyden-labs/hands-on#39).
import type { Page } from '@playwright/test';
import { contrast, expect, test } from './player.ts';

const trackOf = (player: Page, card: string) =>
  player.locator('article.track', { has: player.getByRole('heading', { name: card, exact: true }) });

test('the season, break, anniversary and in-a-row cards show, readable in light and dark', async ({ player }) => {
  const nav = player.locator('#nav');
  await nav.getByRole('button', { name: 'Calendar' }).click();
  const seasons = trackOf(player, 'Seasons and breaks');
  await expect(seasons.locator('header span')).toHaveText(/ of 15$/);
  for (const [id, name, what] of [
    ['season-dec', 'December to February', 'Get one right in December, January or February'],
    ['break-365', 'A Year Away', 'Come back to coding after 365 days or more away'],
  ] as const)
    await test.step(name, async () => {
      const medal = seasons.locator(`[data-id="${id}"]`);
      await medal.scrollIntoViewIfNeeded();
      await medal.click();
      await expect(seasons.locator('.which b')).toHaveText(name);
      await expect(seasons).toContainText(what);
    });
  await expect(trackOf(player, 'Anniversaries').locator('header span')).toHaveText(/ of 25$/);

  await nav.getByRole('button', { name: 'Streaks' }).click();
  for (const card of ['Weeks in a row', 'Months in a row', 'No freeze needed'])
    await test.step(card, async () => {
      await expect(trackOf(player, card).locator('header span')).toHaveText(/ of 25$/);
    });

  for (const colorScheme of ['light', 'dark'] as const)
    await test.step(colorScheme, async () => {
      await player.emulateMedia({ colorScheme });
      const card = trackOf(player, 'Weeks in a row');
      expect.soft(await contrast(card.getByRole('heading', { name: 'Weeks in a row', exact: true }))).toBeGreaterThanOrEqual(4.5);
    });
});
