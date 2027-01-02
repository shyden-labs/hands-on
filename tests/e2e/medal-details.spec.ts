/// <reference lib="dom" />
// A medal's details open right under the medal pressed, not at the foot of its card (shyden-labs/hands-on#110;
// Shyden, 2026-12-13: "if a user has a small screen, they need to scroll up and down constantly when checking
// different medals"). He chose a bubble under the pressed medal's row, the same on every card and every width.
import { contrast, expect, test, WIDTHS } from './player.ts';

test('pressing a medal opens its details under it, on screen, and closes them again', async ({ player }) => {
  // Two medals at four widths in one journey: 18.9 to 23.5 s in WebKit on GitHub's macOS runner, 31.1 s on a slower one,
  // against the 30 s default (shyden-labs/hands-on#349). Playwright's test.slow() triples it, as the card test below does.
  test.slow();
  await player.locator('#nav').getByRole('button', { name: 'Progress' }).click();
  const track = player.locator('article.track', { has: player.getByRole('heading', { name: 'Right answers', exact: true }) });
  const first = track.locator('[data-id="wins-1"]');
  const last = track.locator('[data-id="wins-10000"]');
  const details = track.locator('.about');

  // Nothing is open until a medal is pressed.
  await expect(details).toBeHidden();
  await expect(first).toHaveAttribute('aria-expanded', 'false');

  for (const width of WIDTHS)
    await test.step(`${width} pixels wide`, async () => {
      await player.setViewportSize({ width, height: 700 });
      for (const [medal, name] of [
        [first, 'Hello, World'],
        [last, 'Answer Apex'],
      ] as const) {
        // The medal sits at the very bottom of the screen, as when scrolling down a long card on a phone.
        const edge = await medal.evaluate((el) => {
          window.scrollBy({ top: el.getBoundingClientRect().bottom - innerHeight + 2, behavior: 'instant' });
          return el.getBoundingClientRect().bottom - innerHeight;
        });
        // In place before the press: a scroll still running would carry the bubble away (shyden-labs/hands-on#121).
        // Within a pixel: WebKit scrolls by whole pixels, so a fractional scroll lands up to a pixel short (shyden-labs/hands-on#251).
        expect(Math.abs(edge + 2), 'the medal sits at the bottom edge before it is pressed').toBeLessThan(1);
        // The Bronze, Silver or Gold tag beside the medal's group, measured from the top of the group's medals (not the
        // medal, which grows under the pointer): pressing a medal must not move the tag (shyden-labs/hands-on#145;
        // Shyden, 2026-12-13: "the \"bronze\"/\"silver\" etc etc label moves. it shouldn't").
        const tagFromMedal = () =>
          medal.evaluate((el) => {
            const rank = el.closest('.rank');
            const [tag, medals] = [rank?.querySelector(':scope > .metal'), rank?.querySelector('.pips')];
            if (!tag || !medals) throw new Error('the medal has no metal tag');
            return Math.round(tag.getBoundingClientRect().top - medals.getBoundingClientRect().top);
          });
        const tagBefore = await tagFromMedal();
        await medal.click();
        await expect(details).toBeVisible();
        await expect(details.locator('.which b')).toHaveText(name);
        // Within a pixel: sub-pixel rounding, not a move.
        expect.soft(Math.abs((await tagFromMedal()) - tagBefore), `${name}: the metal tag stays where it was`).toBeLessThanOrEqual(1);
        await expect(medal).toHaveAttribute('aria-expanded', 'true');
        await expect(medal).toHaveAttribute('aria-controls', (await details.getAttribute('id')) ?? 'missing');
        // Fully on screen without scrolling by hand, once the page has finished its own smooth scroll.
        await expect(details).toBeInViewport({ ratio: 1 });
        await expect(medal).toBeInViewport();
        // Right under the medal's own row, pointing at it: both measured in the same frame.
        const { gap, beneath } = await details.evaluate(
          (about, id) => {
            const pressed = document.querySelector(`[data-id="${id}"]`);
            if (!pressed) throw new Error('the medal is gone');
            const [m, d] = [pressed.getBoundingClientRect(), about.getBoundingClientRect()];
            const middle = m.left + m.width / 2;
            return { gap: d.top - m.bottom, beneath: middle >= d.left && middle <= d.right };
          },
          (await medal.getAttribute('data-id')) ?? '',
        );
        expect.soft(gap, 'the details start just under the medal').toBeGreaterThanOrEqual(0);
        expect.soft(gap, 'the details start just under the medal').toBeLessThanOrEqual(24);
        expect.soft(beneath, 'the details sit beneath the medal').toBe(true);
        expect.soft(await contrast(details.locator('.which b')), `${name}: the name`).toBeGreaterThanOrEqual(4.5);
        expect.soft(await contrast(details.locator('p')), `${name}: the description`).toBeGreaterThanOrEqual(4.5);
        expect.soft(await contrast(details, true), `${name}: the bubble's edge (WCAG 1.4.11)`).toBeGreaterThanOrEqual(3);
      }
    });

  // Pressing the same medal again closes it; Escape closes it too, and the medal keeps the focus.
  await last.click();
  await expect(details).toBeHidden();
  await expect(last).toHaveAttribute('aria-expanded', 'false');
  await first.click();
  await expect(details).toBeVisible();
  await player.keyboard.press('Escape');
  await expect(details).toBeHidden();
  await expect(first).toBeFocused();
  // The keyboard opens it as a press does.
  await player.keyboard.press('Enter');
  await expect(details).toBeVisible();
  await expect(details.locator('.which b')).toHaveText('Hello, World');
});

// One test per section, each a different input. As one journey, WebKit on CI took 72 s in light and over 90 s in dark
// (run 50110412021): each press took about 700 ms there, against a 34 ms median in WebKit and Chromium on a Mac, so
// the page is not slow; the longest section took 33.5 s, so each keeps Playwright's slow-test time
// (playwright.dev/docs/test-timeouts) (shyden-labs/hands-on#251).
for (const section of ['Progress', 'Streaks', 'Craft', 'Calendar'])
  test(`every medal card in ${section} opens its details the same way`, async ({ player }) => {
    test.slow();
    await player.locator('#nav').getByRole('button', { name: section }).click();
    for (const track of await player.locator('article.track').all()) {
      const medal = track.locator('[data-id]').first();
      await medal.scrollIntoViewIfNeeded();
      await medal.click();
      const details = track.locator('.about');
      await expect.soft(details).toBeVisible();
      await expect.soft(medal).toHaveAttribute('aria-expanded', 'true');
      // Both measured in the same frame: the page may still be scrolling smoothly to the details.
      const gap = await details.evaluate(
        (about, id) => {
          const pressed = document.querySelector(`[data-id="${id}"]`);
          if (!pressed) throw new Error('the medal is gone');
          return about.getBoundingClientRect().top - pressed.getBoundingClientRect().bottom;
        },
        (await medal.getAttribute('data-id')) ?? '',
      );
      expect.soft(gap, `${(await track.locator('h4').textContent()) ?? 'a card'}: under the medal`).toBeLessThanOrEqual(24);
    }
  });
