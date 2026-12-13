/// <reference lib="dom" />
// A menu of the page's sections and a button back to the top (shyden-labs/hands-on#65). From about 1,700 pixels wide
// the menu is a sidebar beside the content; narrower, a "Sections" button opens it (Shyden, 2026-12-12). Each test runs
// in light and in dark mode (the config's two projects).
import type { Locator, Page } from '@playwright/test';
import { contrast, expect, test, WIDTHS } from './player.ts';

const SECTIONS = [
  ['Streak', 'streak'],
  ['Medals', 'achievements'],
  ['Badges', 'badges'],
  ['How the levels work', 'levels'],
  ['Recent work', 'recent'],
  ['Make your own', 'make'],
] as const;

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

test('on a wide screen, a sidebar lists every section, goes to each, and shows where you are', async ({ player }) => {
  await player.setViewportSize({ width: 1920, height: 1000 });
  await player.reload();
  const menu = player.getByRole('navigation', { name: 'On this page' });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('link')).toHaveText(SECTIONS.map(([name]) => name));
  await expect(player.getByRole('button', { name: 'Sections' })).toBeHidden();
  for (const link of await menu.getByRole('link').all()) expect.soft(await contrast(link), 'a menu link').toBeGreaterThanOrEqual(4.5);
  // It is a card like the page's others, not loose text on the page (shyden-labs/hands-on#107; Shyden, 2026-12-13:
  // "looks ugly, like random floating text"): its own background, a border that stands out, rounded corners, a heading.
  const card = await menu.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      fill: style.backgroundColor,
      round: Number.parseFloat(style.borderTopLeftRadius),
      edge: Number.parseFloat(style.borderTopWidth),
    };
  });
  expect.soft(card.fill, 'the sidebar has its own background').not.toMatch(/^(transparent|rgba\(0, 0, 0, 0\))$/);
  expect.soft(card.edge, 'the sidebar has a border').toBeGreaterThanOrEqual(1);
  expect.soft(card.round, 'the sidebar has rounded corners').toBeGreaterThanOrEqual(12);
  expect.soft(await contrast(menu, true), 'the border stands out (WCAG 1.4.11)').toBeGreaterThanOrEqual(3);
  const heading = menu.getByText('On this page', { exact: true });
  await expect.soft(heading).toBeVisible();
  if (await heading.count()) expect.soft(await contrast(heading), 'the heading').toBeGreaterThanOrEqual(4.5);

  await menu.getByRole('link', { name: 'Recent work' }).click();
  await expect.poll(() => inView(player, 'recent')).toBe(true);
  await expect(menu.getByRole('link', { name: 'Recent work' })).toHaveAttribute('aria-current', 'true');
  // The section in view is a tinted pill, and a link under the mouse is tinted too.
  const fill = (name: string) => menu.getByRole('link', { name }).evaluate((el) => getComputedStyle(el).backgroundColor);
  expect.soft(await fill('Recent work'), 'the current section is a tinted pill').not.toMatch(/^(transparent|rgba\(0, 0, 0, 0\))$/);
  expect.soft(await contrast(menu.getByRole('link', { name: 'Recent work' })), 'the current section').toBeGreaterThanOrEqual(4.5);
  await menu.getByRole('link', { name: 'Badges' }).hover();
  await expect.poll(() => fill('Badges'), 'a link under the mouse is tinted').not.toMatch(/^(transparent|rgba\(0, 0, 0, 0\))$/);
  expect.soft(await contrast(menu.getByRole('link', { name: 'Badges' })), 'a link under the mouse').toBeGreaterThanOrEqual(4.5);
  // It stays in view while scrolling, and covers none of the content.
  await expect(menu).toBeInViewport();
  for (const content of await player.locator('main .band > *, main section.band > *').all())
    expect.soft(await overlap(menu, content), 'the menu covers content').toBe(false);

  // A real wheel scroll back up moves the highlight to the section now in view. The page's own smooth jump to the
  // section ends first: a wheel during it is overtaken by the jump.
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
  await player.mouse.move(960, 500);
  await player.mouse.wheel(0, -100_000);
  await expect.poll(() => player.evaluate(() => scrollY)).toBe(0);
  await expect(menu.getByRole('link', { name: 'Streak' })).toHaveAttribute('aria-current', 'true');
  await expect(menu.locator('[aria-current]')).toHaveCount(1);
});

test('on narrower screens, a Sections button opens the same list, and closes it on a choice or Escape', async ({ player }) => {
  const open = player.getByRole('button', { name: 'Sections' });
  const list = player.getByRole('navigation', { name: 'On this page' });
  for (const width of WIDTHS)
    await test.step(`${width} pixels wide`, async () => {
      await player.setViewportSize({ width, height: 800 });
      await player.reload();
      await expect(open).toBeVisible();
      await expect(open).toHaveAttribute('aria-expanded', 'false');
      await expect(list).toBeHidden();
      expect.soft(await contrast(open), 'the button').toBeGreaterThanOrEqual(4.5);
      expect.soft(await contrast(open, true), "the button's edge").toBeGreaterThanOrEqual(3);

      await open.click();
      await expect(open).toHaveAttribute('aria-expanded', 'true');
      await expect(list.getByRole('link')).toHaveText(SECTIONS.map(([name]) => name));
      await player.keyboard.press('Escape');
      await expect(list).toBeHidden();
      await expect(open).toBeFocused();

      // Enter opens it again from the keyboard; choosing a section goes there and closes the list.
      await player.keyboard.press('Enter');
      await expect(list).toBeVisible();
      await list.getByRole('link', { name: 'Badges' }).click();
      await expect.poll(() => inView(player, 'badges')).toBe(true);
      await expect(list).toBeHidden();
      await expect(open).toHaveAttribute('aria-expanded', 'false');
    });
});

test('Back to top shows only once scrolled past the first screen, and returns to the start', async ({ player }) => {
  const back = player.getByRole('button', { name: 'Back to top' });
  for (const width of [...WIDTHS, 1920])
    await test.step(`${width} pixels wide`, async () => {
      await player.setViewportSize({ width, height: 800 });
      await player.reload();
      await expect(back).toBeHidden();
      await player.mouse.move(width / 2, 400);
      await player.mouse.wheel(0, 2400);
      await expect(back).toBeVisible();
      expect.soft(await contrast(back), 'the button').toBeGreaterThanOrEqual(4.5);
      expect.soft(await contrast(back, true), "the button's edge").toBeGreaterThanOrEqual(3);
      const sections = player.getByRole('button', { name: 'Sections' });
      if (await sections.isVisible()) expect.soft(await overlap(back, sections), 'the two buttons overlap').toBe(false);
      await back.click();
      await expect.poll(() => player.evaluate(() => scrollY)).toBe(0);
      await expect(player.getByRole('heading', { level: 1 })).toBeFocused();
      await expect(back).toBeHidden();
    });
});

test('scrolling is smooth, except for someone who asks for less motion', async ({ player }) => {
  const behaviour = () => player.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior);
  await player.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(behaviour).toBe('smooth');
  await player.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(behaviour).toBe('auto');
});
