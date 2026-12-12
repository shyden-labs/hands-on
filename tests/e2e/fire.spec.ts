// Today's fire: it grows with each right answer, and until it is lit the page says so loudly (shyden-labs/hands-on#35).
import type { Page } from '@playwright/test';
import { contrast, expect, test, WIDTHS } from './player.ts';

/** Opens the page again at another moment, as a visitor would. */
async function at(player: Page, when: string): Promise<void> {
  await player.clock.setFixedTime(new Date(when));
  await player.reload();
}
const TOMORROW = '2026-12-15T10:30:00Z';

test('an unlit fire is grey and says how far it has to go, with no banner', async ({ player }) => {
  await at(player, TOMORROW);
  const flame = player.locator('.flame');
  const status = flame.locator('.today');
  await expect(flame).toHaveAttribute('data-fire', '0');
  await expect(status).toHaveText("0 of 3 right · 3 more to light today's fire");
  await expect(player.locator('#light')).toHaveCount(0);
  for (const colorScheme of ['light', 'dark'] as const)
    await test.step(colorScheme, async () => {
      await player.emulateMedia({ colorScheme });
      await expect(flame.locator('svg')).toHaveCSS('filter', 'grayscale(1)');
      expect(await contrast(status)).toBeGreaterThanOrEqual(4.5);
    });
  for (const width of WIDTHS) {
    await player.setViewportSize({ width, height: 800 });
    await player.reload();
    const box = await status.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= width, `the line fits ${width}px`).toBe(true);
  }
});

for (const right of [1, 2] as const) {
  test.describe(`${right} right today`, () => {
    test.use({ rightToday: right });
    test('the fire stays grey and unlit, and says how far it has to go', async ({ player }) => {
      const flame = player.locator('.flame');
      await expect(flame).toHaveAttribute('data-fire', String(right));
      await expect(flame.locator('.today')).toHaveText(`${right} of 3 right · ${3 - right} more to light today's fire`);
      await expect(player.locator('.goal + small')).toBeHidden();
      await expect(player.locator('#light')).toHaveCount(0);
      for (const colorScheme of ['light', 'dark'] as const)
        await test.step(colorScheme, async () => {
          await player.emulateMedia({ colorScheme });
          await expect(flame.locator('.blaze')).toBeHidden();
          await expect(flame.locator('.spark')).toBeHidden();
          await expect(flame.locator('svg')).toHaveCSS('filter', 'grayscale(1)');
        });
    });
  });
}
test('a lit fire flickers, and the card says how long the streak is', async ({ player }) => {
  await expect(player.locator('.flame')).toHaveAttribute('data-fire', 'lit');
  await expect(player.locator('#light')).toHaveCount(0);
  await expect(player.locator('.flame .today')).toHaveCount(0);
  await expect(player.locator('.flame')).toContainText('in a row');
  await expect(player.locator('.goal + small')).toHaveText(/^Today counts: \d+ right$/);
  const moving = () => player.locator('.flame').evaluate((el) => el.getAnimations({ subtree: true }).length);
  expect(await moving()).toBeGreaterThan(0);
});

test('a lit fire keeps still for anyone who asks for less motion', async ({ player }) => {
  await player.emulateMedia({ reducedMotion: 'reduce' });
  await player.reload();
  await expect(player.locator('.flame')).toHaveAttribute('data-fire', 'lit');
  expect(await player.locator('.flame').evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
});

for (const [when, says] of [
  ['2026-12-15T17:59:00Z', null],
  ['2026-12-15T19:00:00Z', 'Only 5 hours left'],
  ['2026-12-15T23:30:00Z', 'Only 30 minutes left'],
  ['2026-12-15T22:59:00Z', 'Only 1 hour left'],
  ['2026-12-15T23:59:00Z', 'Only 1 minute left'],
] as const) {
  test(`at ${when.slice(11, 16)} the line beside the fire ${says ? `says "${says}"` : 'gives no time'}`, async ({ player }) => {
    await at(player, when);
    const status = player.locator('.flame .today');
    await expect(status).toBeVisible();
    if (says) await expect(status).toContainText(says);
    else await expect(status).not.toContainText('left');
    await expect(status).toHaveClass(when.startsWith('2026-12-15T23') ? /last-hour/ : /^(?!.*last-hour)/);
    for (const colorScheme of ['light', 'dark'] as const)
      await test.step(colorScheme, async () => {
        await player.emulateMedia({ colorScheme });
        expect(await contrast(status)).toBeGreaterThanOrEqual(4.5);
      });
  });
}
