/// <reference lib="dom" />
// The difficulty stages sit right under the climb of stars, folded until the viewer opens them (shyden-labs/hands-on#111;
// Shyden, 2026-12-13: "the details (the cards) should be moved up there with it, just sat underneath, maybe in a
// collapsed view explandable by the viewer"). "How the levels work" no longer repeats them.
import { contrast, expect, test, WIDTHS } from './player.ts';

test('the stages sit folded under the climb, name the current one, and open and close by click, tap or key', async ({ player }) => {
  const climb = player.locator('#climb');
  const fold = player.locator('header details.stagebox');
  const toggle = fold.locator('summary');
  const cards = fold.locator('.stage');
  await expect(player.locator('#levels .stage'), 'How the levels work no longer repeats the stages').toHaveCount(0);

  // The current stage, as the climb names it.
  const label = (await climb.locator('text').first().textContent()) ?? '';
  const [, level, stage] = /Difficulty (\d+): (.+)/.exec(label) ?? [];
  expect(stage, 'the climb names the current stage').toBeTruthy();

  for (const width of WIDTHS)
    await test.step(`${width} pixels wide`, async () => {
      await player.setViewportSize({ width, height: 900 });
      await player.reload();
      // Folded, directly under the climb, saying where the climb is now.
      await expect(fold).not.toHaveAttribute('open');
      await expect(cards.first()).toBeHidden();
      await expect(toggle).toBeVisible();
      await expect(toggle).toContainText(`${stage ?? ''}, difficulty ${level ?? ''}`);
      const [c, t] = [await climb.boundingBox(), await toggle.boundingBox()];
      if (!c || !t) throw new Error('the climb or the stages have no box');
      expect.soft(t.y - (c.y + c.height), 'the stages start right under the climb').toBeGreaterThanOrEqual(-1);
      expect.soft(t.y - (c.y + c.height), 'the stages start right under the climb').toBeLessThanOrEqual(32);
      expect.soft(t.height, 'a touch target').toBeGreaterThanOrEqual(44);
      expect.soft(await contrast(toggle), 'the toggle text').toBeGreaterThanOrEqual(4.5);

      // A real click opens them, with the current stage marked; another closes them.
      await toggle.click();
      await expect(fold).toHaveAttribute('open');
      await expect(cards.first()).toBeVisible();
      const here = fold.locator('.stage.here');
      await expect(here).toHaveCount(1);
      await expect(here.locator('h3')).toHaveText(stage ?? '');
      expect.soft(await contrast(here.locator('h3')), 'the current stage').toBeGreaterThanOrEqual(4.5);
      expect.soft(await player.evaluate(() => document.documentElement.scrollWidth > innerWidth), 'no sideways scroll').toBe(false);
      await toggle.click();
      await expect(cards.first()).toBeHidden();
    });

  // The keyboard opens and closes it too.
  await toggle.focus();
  await player.keyboard.press('Enter');
  await expect(cards.first()).toBeVisible();
  await player.keyboard.press('Space');
  await expect(cards.first()).toBeHidden();
});
