/// <reference lib="dom" />
// The page's sections and a button back to the top (shyden-labs/hands-on#65). The sections are in Material Design's
// navigation drawer (shyden-labs/hands-on#200; Shyden, 2026-12-13: "it should cover the full left-side. expandable
// right to left"): from 1,200 pixels wide, Material 3's large window class, it is open beside the content and folds
// into a slim strip; narrower, a Sections button slides it out over a dimmed page. Each test runs in light and in dark
// mode (the config's two projects).
import type { Locator, Page } from '@playwright/test';
import { contrast, expect, test, WIDTHS } from './player.ts';

const SECTIONS = [
  // The page's top first (shyden-labs/hands-on#222; Shyden, 2026-12-14: "there's no link here that takes you to the top").
  ['Top', 'top'],
  ['Streak', 'streak'],
  ['Medals', 'achievements'],
  ['Badges', 'badges'],
  ['How the levels work', 'levels'],
  ['Recent work', 'recent'],
  ['Make your own', 'make'],
] as const;

const NARROW = WIDTHS.filter((width) => width < 1200);
const WIDE = [...WIDTHS.filter((width) => width >= 1200), 1920];
const CLEAR = /^(transparent|rgba\(0, 0, 0, 0\))$/;

/** Whether the top of a section is on screen. */
const inView = (page: Page, id: string) =>
  page.evaluate((id) => {
    const top = document.getElementById(id)?.getBoundingClientRect().top ?? Number.NaN;
    return top >= -2 && top < innerHeight / 2;
  }, id);

/** Whether two things on the page cover any of each other. */
async function overlap(a: Locator, b: Locator): Promise<boolean> {
  const [x, y] = [await a.boundingBox(), await b.boundingBox()];
  if (!x || !y) return false;
  return (
    Math.min(x.x + x.width, y.x + y.width) - Math.max(x.x, y.x) > 1 && Math.min(x.y + x.height, y.y + y.height) - Math.max(x.y, y.y) > 1
  );
}

/** Where the drawer sits, once it has finished sliding. */
async function placeOf(page: Page, drawer: Locator) {
  const settled = () => drawer.evaluate((el) => el.getAnimations().length);
  await expect.poll(settled, 'the drawer has finished moving').toBe(0);
  const box = await drawer.boundingBox();
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  return { box, width, height };
}

/** The drawer runs the screen's whole height against its left edge. */
async function fullHeightOnTheLeft(page: Page, drawer: Locator) {
  const { box, height } = await placeOf(page, drawer);
  expect.soft(box?.x, 'against the left edge').toBeCloseTo(0, 0);
  expect.soft(box?.y, 'from the top of the screen').toBeCloseTo(0, 0);
  expect.soft(box?.height, 'to the bottom of the screen').toBeCloseTo(height, 0);
}

/**
 * None of the page's content is under the drawer. Every block is measured in one frame with one call: two boundingBox()
 * round trips a block took 69.5 s of the test's 90 s in WebKit on CI (426 calls, run 50091589618) (shyden-labs/hands-on#251).
 */
async function coversNothing(drawer: Locator) {
  const covered = await drawer.evaluate((nav) => {
    const x = nav.getBoundingClientRect();
    return [...document.querySelectorAll('main .band > *')].map((el) => {
      const y = el.getBoundingClientRect();
      return Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1;
    });
  });
  expect.soft(covered.length, 'the page has content to check').toBeGreaterThan(0);
  for (const each of covered) expect.soft(each, 'the drawer covers content').toBe(false);
}

test('on a wide screen, the drawer is open beside the content, goes to each section, and folds away', async ({ player }) => {
  // One journey making every check (one journey, all its assertions): 17 s in Chromium and up to 34 s in Firefox, WebKit
  // and Edge on CI, with no step hanging (traces of run 50063571953), so it gets Playwright's slow-test time
  // (playwright.dev/docs/test-timeouts) (shyden-labs/hands-on#251).
  test.slow();
  const drawer = player.getByRole('navigation', { name: 'On this page' });
  const fold = drawer.getByRole('button', { name: 'Sections menu', exact: true });
  const address = player.url();
  for (const width of WIDE)
    await test.step(`${width} pixels wide`, async () => {
      await player.setViewportSize({ width, height: 900 });
      // Opened afresh, as a visitor does: a reload would keep the #recent the width before left in the address. Playwright's
      // WebKit once then drew the page at that section while its scripts still read the top, and stayed blank (run
      // 50414014532). Safari itself did not in 120 such reloads and 70 jumps (runs 50442970949 and 50444588101).
      await player.goto(address);
      await expect(drawer).toBeVisible();
      await expect(drawer.getByRole('link')).toHaveText(SECTIONS.map(([name]) => name));
      await expect(player.getByRole('button', { name: 'Sections', exact: true })).toBeHidden();
      await fullHeightOnTheLeft(player, drawer);
      await coversNothing(drawer);
      expect.soft(await drawer.evaluate((el) => getComputedStyle(el).backgroundColor), 'its own background').not.toMatch(CLEAR);
      expect.soft(await contrast(drawer, true), 'its edge stands out (WCAG 1.4.11)').toBeGreaterThanOrEqual(3);
      for (const link of await drawer.getByRole('link').all()) expect.soft(await contrast(link), 'a link').toBeGreaterThanOrEqual(4.5);
      const heading = drawer.getByText('On this page', { exact: true });
      await expect.soft(heading).toBeVisible();
      if (await heading.count()) expect.soft(await contrast(heading), 'the heading').toBeGreaterThanOrEqual(4.5);
      await expect(fold).toHaveAttribute('aria-expanded', 'true');
      expect.soft(await contrast(fold), 'the fold button').toBeGreaterThanOrEqual(4.5);

      // Choosing a section goes there and marks it, as a tinted pill; a link under the mouse is tinted too.
      await drawer.getByRole('link', { name: 'Recent work' }).click();
      await expect.poll(() => inView(player, 'recent')).toBe(true);
      await expect(drawer.getByRole('link', { name: 'Recent work' })).toHaveAttribute('aria-current', 'true');
      // The last section is marked too, though its top cannot reach the upper third: the page ends first (shyden-labs/hands-on#222).
      await drawer.getByRole('link', { name: 'Make your own' }).click();
      await expect
        .poll(() => player.evaluate(() => Math.ceil(scrollY + innerHeight) >= document.documentElement.scrollHeight - 1))
        .toBe(true);
      await expect(drawer.getByRole('link', { name: 'Make your own' })).toHaveAttribute('aria-current', 'true');
      await expect(drawer.locator('[aria-current]')).toHaveCount(1);
      await drawer.getByRole('link', { name: 'Recent work' }).click();
      await expect.poll(() => inView(player, 'recent')).toBe(true);
      const fill = (name: string) => drawer.getByRole('link', { name }).evaluate((el) => getComputedStyle(el).backgroundColor);
      expect.soft(await fill('Recent work'), 'the current section is a tinted pill').not.toMatch(CLEAR);
      expect.soft(await contrast(drawer.getByRole('link', { name: 'Recent work' })), 'the current section').toBeGreaterThanOrEqual(4.5);
      await drawer.getByRole('link', { name: 'Badges' }).hover();
      await expect.poll(() => fill('Badges'), 'a link under the mouse is tinted').not.toMatch(CLEAR);
      expect.soft(await contrast(drawer.getByRole('link', { name: 'Badges' })), 'a link under the mouse').toBeGreaterThanOrEqual(4.5);
      // It stays where it is while the page scrolls.
      await fullHeightOnTheLeft(player, drawer);
      await coversNothing(drawer);

      // A real wheel scroll back up moves the mark to the section now in view, once the page's own smooth jump ends.
      const moved = () =>
        player.evaluate(
          () =>
            new Promise<number>((done) => {
              const was = scrollY;
              setTimeout(() => {
                done(scrollY - was);
              }, 150);
            }),
        );
      await expect.poll(moved, 'the jump to the section has finished').toBe(0);
      await player.mouse.move(width / 2, 450);
      await player.mouse.wheel(0, -100_000);
      await expect.poll(() => player.evaluate(() => scrollY)).toBe(0);
      await expect(drawer.getByRole('link', { name: 'Top' })).toHaveAttribute('aria-current', 'true');
      await expect(drawer.locator('[aria-current]')).toHaveCount(1);

      // Folded, right to left, into a slim strip down the whole left edge; the content still covers nothing.
      // From the keyboard, whose focus stays on the button. (A click leaves the focus alone in Safari.)
      await fold.focus();
      await player.keyboard.press('Enter');
      await expect(fold).toHaveAttribute('aria-expanded', 'false');
      await expect(drawer.getByRole('link')).toHaveCount(0);
      await fullHeightOnTheLeft(player, drawer);
      const strip = (await placeOf(player, drawer)).box?.width ?? 0;
      expect.soft(strip, 'a slim strip').toBeLessThanOrEqual(64);
      expect.soft(strip, 'wide enough to press').toBeGreaterThanOrEqual(44);
      await coversNothing(drawer);
      await expect(fold).toBeFocused();
      expect.soft(await contrast(fold), 'the open button').toBeGreaterThanOrEqual(4.5);
      // And open again with a click.
      await fold.click();
      await expect(fold).toHaveAttribute('aria-expanded', 'true');
      await expect(drawer.getByRole('link')).toHaveText(SECTIONS.map(([name]) => name));
      await fullHeightOnTheLeft(player, drawer);
      await coversNothing(drawer);
    });
});

test('on narrower screens, a Sections button slides the drawer out over a dimmed page, and it closes again', async ({ player }) => {
  // Three widths in one journey: 31.2 s in WebKit on GitHub's macOS runner (run 53244245658, 2027-01-02), timed out, against the 30 s default, with no
  // step hanging, so it gets Playwright's slow-test time (playwright.dev/docs/api/class-test#test-slow) (shyden-labs/hands-on#354).
  test.slow();
  const open = player.getByRole('button', { name: 'Sections', exact: true });
  const drawer = player.getByRole('navigation', { name: 'On this page' });
  const address = player.url();
  for (const width of NARROW)
    await test.step(`${width} pixels wide`, async () => {
      await player.setViewportSize({ width, height: 800 });
      await player.goto(address);
      await expect(open).toBeVisible();
      await expect(open).toHaveAttribute('aria-expanded', 'false');
      await expect(drawer).toBeHidden();
      expect.soft(await contrast(open), 'the button').toBeGreaterThanOrEqual(4.5);
      expect.soft(await contrast(open, true), "the button's edge").toBeGreaterThanOrEqual(3);

      await open.click();
      await expect(open).toHaveAttribute('aria-expanded', 'true');
      await expect(drawer.getByRole('link')).toHaveText(SECTIONS.map(([name]) => name));
      await fullHeightOnTheLeft(player, drawer);
      const { box } = await placeOf(player, drawer);
      expect.soft(box?.width ?? width, 'it leaves some page showing beside it').toBeLessThanOrEqual(width - 56);
      // Focus goes into the drawer, and the page beside it is dimmed.
      await expect(drawer.getByRole('link', { name: 'Top' })).toBeFocused();
      const dim = await player.evaluate(
        ({ x, y }) => {
          const at = document.elementFromPoint(x, y);
          return at ? getComputedStyle(at).backgroundColor : '';
        },
        { x: width - 20, y: 400 },
      );
      expect.soft(dim, 'the page beside it is dimmed').not.toMatch(CLEAR);
      expect.soft(await contrast(drawer, true), "the drawer's edge").toBeGreaterThanOrEqual(3);
      for (const link of await drawer.getByRole('link').all()) expect.soft(await contrast(link), 'a link').toBeGreaterThanOrEqual(4.5);

      await player.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
      await expect(open).toBeFocused();
      await expect(open).toHaveAttribute('aria-expanded', 'false');

      // A click on the dimmed page closes it too.
      await player.keyboard.press('Enter');
      await expect(drawer).toBeVisible();
      await player.mouse.click(width - 20, 400);
      await expect(drawer).toBeHidden();
      await expect(open).toBeFocused();

      // Choosing a section goes there and closes the drawer.
      await open.click();
      await drawer.getByRole('link', { name: 'Badges' }).click();
      await expect.poll(() => inView(player, 'badges')).toBe(true);
      await expect(drawer).toBeHidden();
      await expect(open).toHaveAttribute('aria-expanded', 'false');
    });
});

test('Back to top shows only once scrolled past the first screen, and returns to the start', async ({ player }) => {
  // Every width in one journey: 23.2 s in WebKit on GitHub's macOS runner (run 53244245658, 2027-01-02) against the 30 s default, with no
  // step hanging, so it gets Playwright's slow-test time (playwright.dev/docs/api/class-test#test-slow) (shyden-labs/hands-on#354).
  test.slow();
  const back = player.getByRole('button', { name: 'Back to top' });
  for (const width of [...WIDTHS, 1920])
    await test.step(`${width} pixels wide`, async () => {
      await player.setViewportSize({ width, height: 800 });
      // A fresh load, not a reload: a reload restores the last scroll position WebKit saved, which can lag the
      // Back to top scroll just made (CI run 50100296477 reloaded mid-page), and this checks a page opened at the top.
      await player.goto(player.url());
      await expect(back).toBeHidden();
      await player.mouse.move(width / 2, 400);
      await player.mouse.wheel(0, 2400);
      await expect(back).toBeVisible();
      expect.soft(await contrast(back), 'the button').toBeGreaterThanOrEqual(4.5);
      expect.soft(await contrast(back, true), "the button's edge").toBeGreaterThanOrEqual(3);
      const sections = player.getByRole('button', { name: 'Sections', exact: true });
      if (await sections.isVisible()) expect.soft(await overlap(back, sections), 'the two buttons overlap').toBe(false);
      await back.click();
      await expect.poll(() => player.evaluate(() => scrollY)).toBe(0);
      await expect(player.getByRole('heading', { level: 1 })).toBeFocused();
      await expect(back).toBeHidden();
    });
});

test('scrolling is smooth, except for someone who asks for less motion', async ({ player }) => {
  const behaviour = () => player.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior);
  // The drawer slides as it opens and folds (shyden-labs/hands-on#200).
  const slide = () => player.getByRole('navigation', { name: 'On this page' }).evaluate((el) => getComputedStyle(el).transitionDuration);
  await player.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(behaviour).toBe('smooth');
  await expect.poll(slide, 'the drawer slides').not.toMatch(/^0s(, 0s)*$/);
  await player.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(behaviour).toBe('auto');
  await expect.poll(slide, 'the drawer does not slide').toMatch(/^0s(, 0s)*$/);
});
