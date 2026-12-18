/// <reference lib="dom" />
// Recent work shows the 10 newest answers, and "Show more" adds 20 older ones each press, back to the first
// (shyden-labs/hands-on#64). Each test runs in light and in dark mode (the config's two projects).
import { answer, contrast, expect, nextControl, test, WIDTHS } from './player.ts';

/** A history of this many answers, oldest first, titled by their place in it. */
const history = (count: number) => Array.from({ length: count }, (_, i) => answer('demo', `Answer ${i + 1}`));
/** The titles from newest to oldest, from `from` down to `to`. */
const newest = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => `Answer ${from - i}`);

test.describe('a long history', () => {
  test.use({ story: { log: history(45), suspended: [] } });

  test('shows the newest 10, then 20 more each press of Show more, back to the first answer', async ({ player }) => {
    const answers = player.locator('#log li b');
    const more = player.getByRole('button', { name: 'Show more' });
    const count = player.locator('#logCount');
    for (const width of WIDTHS)
      await test.step(`${width} pixels wide`, async () => {
        await player.setViewportSize({ width, height: 900 });
        await player.reload();
        await expect(answers).toHaveText(newest(45, 36));
        await expect(count).toHaveText('Showing 10 of 45');
        expect.soft(await contrast(more), 'Show more').toBeGreaterThanOrEqual(4.5);
        expect.soft(await contrast(count), 'the count').toBeGreaterThanOrEqual(4.5);
        expect.soft(await contrast(answers.first()), 'an answer').toBeGreaterThanOrEqual(4.5);
        // The button's edge stands out from the page around it (WCAG 1.4.11, 3:1).
        const edge = await more.evaluate((button) => getComputedStyle(button).borderTopWidth);
        expect.soft(Number.parseFloat(edge), 'the button has an edge').toBeGreaterThan(0);
        expect.soft(await contrast(more, true), "the button's edge").toBeGreaterThanOrEqual(3);

        await more.scrollIntoViewIfNeeded();
        await more.click();
        await expect(answers).toHaveText(newest(45, 16));
        await expect(count).toHaveText('Showing 30 of 45');
        // Focus moves to the first answer the press added, so a keyboard or screen reader carries on from there.
        await expect(player.locator('#log li').nth(10)).toBeFocused();

        // The next Tab reaches the button again, and Enter presses it.
        await nextControl(player);
        await expect(more).toBeFocused();
        await player.keyboard.press('Enter');
        await expect(answers).toHaveText(newest(45, 1));
        await expect(count).toHaveText('Showing all 45');
        await expect(more).toHaveCount(0);
        await expect(player.locator('#log li').nth(30)).toBeFocused();
      });
  });
});

test.describe('a short history', () => {
  test.use({ story: { log: history(10), suspended: [] } });

  test('shows all 10, with no Show more and no count', async ({ player }) => {
    for (const width of WIDTHS)
      await test.step(`${width} pixels wide`, async () => {
        await player.setViewportSize({ width, height: 900 });
        await player.reload();
        await expect(player.locator('#log li b')).toHaveText(newest(10, 1));
        await expect(player.getByRole('button', { name: 'Show more' })).toHaveCount(0);
        await expect(player.locator('#logCount')).toHaveCount(0);
      });
  });
});
