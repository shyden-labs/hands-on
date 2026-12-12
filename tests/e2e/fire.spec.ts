// Today's fire: it grows with each right answer, and until it is lit the page says so loudly (shyden-labs/hands-on#35).
import type { Page } from '@playwright/test';
import { answer, contrast, expect, test, WIDTHS } from './player.ts';

/** Opens the page again at another moment, as a visitor would. */
async function at(player: Page, when: string): Promise<void> {
  await player.clock.setFixedTime(new Date(when));
  await player.reload();
}
const TOMORROW = '2026-12-15T10:30:00Z';

test('an unlit fire is cold, and the top of the page tells visitors it is not lit yet', async ({ player }) => {
  await at(player, TOMORROW);
  const warning = player.locator('#light');
  await expect(warning).toBeVisible();
  await expect(warning).toHaveText(/Today's fire isn't lit yet/);
  await expect(warning).not.toContainText('Get coding now');
  await expect(warning).not.toContainText('left');
  await expect(player.locator('.flame')).toHaveAttribute('data-fire', '0');
  expect(await contrast(warning)).toBeGreaterThanOrEqual(4.5);
  for (const width of WIDTHS) {
    await player.setViewportSize({ width, height: 800 });
    await player.reload();
    const box = await warning.boundingBox();
    const name = await player.locator('h1').boundingBox();
    expect(box && name && box.y < name.y, `the warning sits above the name at ${width}px`).toBe(true);
    expect(box && box.x >= 0 && box.x + box.width <= width, `the warning fits ${width}px`).toBe(true);
  }
});

test.describe('signed in as the owner', () => {
  test.use({ owner: true });
  test('an unlit fire tells the owner to get coding now', async ({ player }) => {
    await at(player, TOMORROW);
    await expect(player.locator('#light')).toHaveText(/Get coding now to light today's fire!/);
  });
});

for (const [right, fire] of [
  [1, 'a spark'],
  [2, 'a small flame'],
] as const) {
  test.describe(`${right} right today`, () => {
    test.use({ log: Array.from({ length: right }, (_, i) => answer('demo', `Piece ${i + 1}`)) });
    test(`the fire shows ${fire}, and the warning stays until it is lit`, async ({ player }) => {
      await expect(player.locator('.flame')).toHaveAttribute('data-fire', String(right));
      await expect(player.locator('#light')).toBeVisible();
      await expect(player.locator('.burn')).toContainText(`${right} of 3 right today`);
    });
  });
}

test('a lit fire flickers, and no warning shows', async ({ player }) => {
  await expect(player.locator('.flame')).toHaveAttribute('data-fire', 'lit');
  await expect(player.locator('#light')).toBeHidden();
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
] as const) {
  test(`at ${when.slice(11, 16)} the warning ${says ? `says "${says}"` : 'gives no time'}`, async ({ player }) => {
    await at(player, when);
    const warning = player.locator('#light');
    await expect(warning).toBeVisible();
    if (says) await expect(warning).toContainText(says);
    else await expect(warning).not.toContainText('left');
    await expect(warning).toHaveClass(when.startsWith('2026-12-15T23') ? /last-hour/ : /^(?!.*last-hour)/);
    expect(await contrast(warning)).toBeGreaterThanOrEqual(4.5);
  });
}

test('the fire is silent until sound is turned on, which is remembered, and then it plays', async ({ player }) => {
  await player.addInitScript(() => {
    const played = { count: 0 };
    Object.assign(window, { played });
    const { prototype } = AudioScheduledSourceNode;
    const start = Object.getOwnPropertyDescriptor(prototype, 'start')?.value as (this: AudioScheduledSourceNode, when?: number) => void;
    prototype.start = function (this: AudioScheduledSourceNode, when?: number) {
      played.count += 1;
      start.call(this, when);
    };
  });
  await player.reload();
  const sound = player.locator('#sound');
  const played = () => player.evaluate(() => (window as unknown as { played: { count: number } }).played.count);
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  expect(await contrast(sound)).toBeGreaterThanOrEqual(3);
  await player.locator('h1').click();
  expect(await played()).toBe(0);
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await player.reload();
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  expect(await played()).toBe(0);
  await player.locator('h1').click();
  await expect.poll(played).toBeGreaterThan(0);
});
