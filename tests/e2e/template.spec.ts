/// <reference lib="dom" />
// "Use this template" is a clear, solid button in the page accent (shyden-labs/hands-on#69), and the one install
// command comes first, as the main way to make your own (shyden-labs/hands-on#75).
import { contrast, expect, test, WIDTHS } from './player.ts';

test('the install command, then "Use this template": solid accent buttons, readable in light and dark, clear of the text, with a focus ring', async ({
  player,
}) => {
  const install = player.locator('#make').getByRole('link', { name: 'Install with one command' });
  const button = player.locator('#make').getByRole('link', { name: 'Use this template' });
  await expect(install).toHaveAttribute('href', 'https://github.com/shyden-labs/hands-on/blob/main/docs/install.md');
  await expect(button).toHaveAttribute('href', 'https://github.com/shyden-labs/hands-on/generate');
  const [first] = await player.locator('#make a.cta').evaluateAll((links) => links.map((a) => a.textContent.trim()));
  expect(first, 'the install command is the main action').toBe('Install with one command');
  for (const width of WIDTHS)
    for (const colorScheme of ['light', 'dark'] as const)
      await test.step(`${width} pixels wide, ${colorScheme}`, async () => {
        await player.setViewportSize({ width, height: 900 });
        await player.emulateMedia({ colorScheme });
        await player.reload();
        for (const [name, link] of [
          ['install', install],
          ['template', button],
        ] as const) {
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
      });
  // Keyboard: open the paste panel by a real click, then step back to the button with Shift+Tab.
  await player.locator('#paste summary').click();
  await player.keyboard.press('Shift+Tab');
  await expect(button).toBeFocused();
  const ring = await button.evaluate((el) => {
    const { outlineStyle, outlineWidth } = getComputedStyle(el);
    return { outlineStyle, outlineWidth };
  });
  expect(ring.outlineStyle, 'focus ring').toBe('solid');
  expect(parseFloat(ring.outlineWidth), 'focus ring width').toBeGreaterThanOrEqual(2);
});
