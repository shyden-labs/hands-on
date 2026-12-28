/// <reference lib="dom" />
// Make your own has one button, "Get started", leading to the one install command (shyden-labs/hands-on#112; Shyden,
// 2026-12-13: "Pick 1 and remove the other"): a clear, solid button in the page accent (shyden-labs/hands-on#69).
import { contrast, expect, nextControl, test, WIDTHS } from './player.ts';

test('one button, "Get started", to the install: solid accent, readable in light and dark, clear of the text, with a focus ring, under the pre-release notice', async ({
  player,
}) => {
  // Four widths in light and dark, a reload each, are one journey: WebKit on GitHub's macOS runner took 16.7 to 31.7 s
  // (1.7 to 5.1 s a step, run 52225602163), so it gets Playwright's slow-test time (shyden-labs/hands-on#323).
  test.slow();
  const button = player.locator('#make').getByRole('link', { name: 'Get started' });
  await expect(button).toHaveAttribute('href', 'https://github.com/shyden-labs/hands-on/blob/main/docs/install.md');
  await expect(player.locator('#make a.cta'), 'one button, and no second choice').toHaveCount(1);
  await expect(player.getByRole('link', { name: 'Use this template' })).toHaveCount(0);
  for (const width of WIDTHS)
    for (const colorScheme of ['light', 'dark'] as const)
      await test.step(`${width} pixels wide, ${colorScheme}`, async () => {
        await player.setViewportSize({ width, height: 900 });
        await player.emulateMedia({ colorScheme });
        await player.reload();
        for (const [name, link] of [['Get started', button]] as const) {
          await expect(link).toBeVisible();
          const look = await link.evaluate((el) => {
            const read = (colour: string) => {
              const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
              const paint = canvas.getContext('2d');
              if (!paint) throw new Error('no canvas');
              paint.fillStyle = colour;
              paint.fillRect(0, 0, 1, 1);
              return [...paint.getImageData(0, 0, 1, 1).data];
            };
            const lum = (rgba: number[]) => {
              const [r = 0, g = 0, b = 0] = rgba
                .slice(0, 3)
                .map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
              return 0.2126 * r + 0.7152 * g + 0.0722 * b;
            };
            let page = [0, 0, 0, 0];
            for (let up = el.parentElement; up && !page[3]; up = up.parentElement) page = read(getComputedStyle(up).backgroundColor);
            const probe = document.createElement('span');
            probe.style.color = 'var(--accent)';
            document.body.append(probe);
            const accent = read(getComputedStyle(probe).color);
            probe.remove();
            const style = getComputedStyle(el);
            const fill = read(style.backgroundColor);
            const [a, b] = [lum(fill), lum(page)];
            const above = el.parentElement?.previousElementSibling?.getBoundingClientRect();
            return {
              fill,
              accent,
              fillOnPage: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
              underline: style.textDecorationLine,
              height: el.getBoundingClientRect().height,
              gap: above ? el.getBoundingClientRect().top - above.bottom : 0,
            };
          });
          expect.soft(look.fill, `${name}: filled with the page accent`).toEqual(look.accent);
          expect.soft(look.fillOnPage, `${name}: the fill against the page`).toBeGreaterThanOrEqual(3);
          expect.soft(await contrast(link), `${name}: the label against the fill`).toBeGreaterThanOrEqual(4.5);
          expect.soft(look.underline, `${name}: underline`).toBe('none');
          expect.soft(look.height, `${name}: height`).toBeGreaterThanOrEqual(44);
          expect.soft(look.gap, `${name}: space above it`).toBeGreaterThanOrEqual(16);
        }
        // It says it is a pre-release, with the bug form's link readable in this mode (shyden-labs/hands-on#132).
        const notice = player.locator('#make p').filter({ hasText: 'pre-release' });
        await expect(notice).toBeVisible();
        await expect(notice).toContainText('there may be bugs');
        const report = notice.getByRole('link', { name: 'report any bug' });
        // The link fills in the version, the system and the browser (shyden-labs/hands-on#154); the visitor can change them.
        const link = new URL((await report.getAttribute('href')) ?? '');
        expect(link.origin + link.pathname).toBe('https://github.com/shyden-labs/hands-on/issues/new');
        expect(link.searchParams.get('template')).toBe('bug.yml');
        expect(link.searchParams.get('version')).toBe('v0.5.0');
        expect(link.searchParams.get('system-version'), 'the system').toBeTruthy();
        expect(link.searchParams.get('browser'), 'the browser').toMatch(/ \d/);
        // The version the page runs, in the footer with the page's other details, not in Make your own
        // (shyden-labs/hands-on#225; Shyden, 2026-12-14: "put the version number into the footer"), readable in this mode.
        const version = player.locator('footer').getByText('This page runs Hands-On v0.5.0.');
        await expect(version).toBeVisible();
        await expect(player.locator('#make')).not.toContainText('This page runs Hands-On');
        expect.soft(await contrast(version), 'the version against the page').toBeGreaterThanOrEqual(4.5);
        expect.soft(await contrast(notice), 'the notice against the page').toBeGreaterThanOrEqual(4.5);
        expect.soft(await contrast(report), 'the bug link against the page').toBeGreaterThanOrEqual(4.5);
      });
  // Keyboard: open the paste panel with Enter, then step back to the button. (A click leaves the focus alone in Safari.)
  await player.locator('#paste summary').focus();
  await player.keyboard.press('Enter');
  await nextControl(player, true);
  await expect(button).toBeFocused();
  const ring = await button.evaluate((el) => {
    const { outlineStyle, outlineWidth } = getComputedStyle(el);
    return { outlineStyle, outlineWidth };
  });
  expect(ring.outlineStyle, 'focus ring').toBe('solid');
  expect(parseFloat(ring.outlineWidth), 'focus ring width').toBeGreaterThanOrEqual(2);
});
