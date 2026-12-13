// A medal's NEW mark clears only when that medal is pressed, never for being shown in a tab (shyden-labs/hands-on#184).
import type { Page } from '@playwright/test';
import { contrast, expect, test, WIDTHS } from './player.ts';

/** The medals in the open tab that are marked NEW. */
const fresh = (player: Page) => player.locator('#panel [data-id][aria-label$=", new"]');
const tab = (player: Page, n: number) => player.locator('#nav button').nth(n);

test('a NEW mark stays through tabs and reloads, and goes only when its medal is pressed', async ({ player }) => {
  // Nothing looked at yet, so every medal won is new.
  await player.evaluate(() => {
    localStorage.setItem('achievements-seen', '[]');
  });
  await player.reload();
  await tab(player, 1).click();
  await expect(fresh(player).first()).toBeVisible();
  const id = (await fresh(player).first().getAttribute('data-id')) ?? '';
  const many = await fresh(player).count();
  expect(many, 'more than one new medal here, so one can be pressed and another left').toBeGreaterThan(1);
  const medal = player.locator(`#panel [data-id="${id}"]`);

  await test.step('switching tabs clears nothing', async () => {
    await tab(player, 2).click();
    await tab(player, 1).click();
    await expect(fresh(player)).toHaveCount(many);
    await expect(medal.locator('.newtag')).toHaveText('NEW');
  });

  await test.step('a reload clears nothing', async () => {
    await player.reload();
    await tab(player, 1).click();
    await expect(fresh(player)).toHaveCount(many);
  });

  await test.step('pressing the medal clears its mark at once, everywhere it shows', async () => {
    await medal.click();
    await expect(medal.locator('.newtag')).toHaveCount(0);
    await expect(medal).not.toHaveAttribute('aria-label', /, new$/);
    const details = (await medal.getAttribute('aria-controls')) ?? '';
    await expect(player.locator(`#${details} .new`)).toHaveCount(0);
    await expect(fresh(player)).toHaveCount(many - 1);
    await tab(player, 0).click();
    await expect(player.locator(`#panel [data-go="${id}"] .new`)).toHaveCount(0);
  });

  await test.step('and it stays seen after a reload, while the others stay new', async () => {
    await player.reload();
    await tab(player, 1).click();
    await expect(medal.locator('.newtag')).toHaveCount(0);
    await expect(fresh(player)).toHaveCount(many - 1);
  });
});

// A tab's NEW count never changes how wide the tab is, so the row of tabs stays still (shyden-labs/hands-on#216).
// The light and dark projects run it in both colour modes.
const tabWidths = (player: Page) => player.locator('#nav button').evaluateAll((tabs) => tabs.map((t) => t.getBoundingClientRect().width));

test('each medal tab is as wide with its NEW count as without it', async ({ player }) => {
  for (const width of WIDTHS)
    await test.step(`${width} pixels wide`, async () => {
      await player.setViewportSize({ width, height: 900 });
      await player.evaluate(() => {
        localStorage.setItem('achievements-seen', '[]');
      });
      await player.reload();
      await expect(player.locator('#nav .new').first()).toBeVisible();
      const marked = await tabWidths(player);
      // The count stays readable and is still said aloud with the tab's name.
      const counted = player
        .locator('#nav button')
        .filter({ has: player.locator('.new') })
        .first();
      await expect(counted).toHaveAccessibleName(/\d+ new$/);
      expect(await contrast(counted.locator('.new'))).toBeGreaterThanOrEqual(4.5);

      // A first visit takes every medal won as already seen, so no tab has a count.
      await player.evaluate(() => {
        localStorage.removeItem('achievements-seen');
      });
      await player.reload();
      await expect(player.locator('#nav button').first()).toBeVisible();
      await expect(player.locator('#nav .new')).toHaveCount(0);
      expect(await tabWidths(player)).toEqual(marked);
    });
});
