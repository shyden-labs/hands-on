/// <reference lib="dom" />
// The Bronze, Silver, Gold and Platinum tags are readable in both modes (shyden-labs/hands-on#346). Each tag's words sit
// on a gradient, which `contrast` in player.ts does not see (it reads background colours only), so the words are
// measured here against every colour of the gradient and the lowest counts (WCAG 1.4.3: the least contrasting part).
import type { Locator } from '@playwright/test';
import { expect, test } from './player.ts';

const METALS = ['Bronze', 'Silver', 'Gold', 'Platinum'] as const;

/** The lowest contrast between a tag's words and any colour in its background gradient, as WCAG measures it. */
const lowestOnGradient = (tag: Locator): Promise<number> =>
  tag.evaluate((el) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
    const paint = canvas.getContext('2d', { willReadFrequently: true });
    if (!paint) throw new Error('no canvas');
    const read = (colour: string) => {
      paint.clearRect(0, 0, 1, 1);
      paint.fillStyle = colour;
      paint.fillRect(0, 0, 1, 1);
      return [...paint.getImageData(0, 0, 1, 1).data];
    };
    const luminance = ([r = 0, g = 0, b = 0]: number[]) => {
      const [lr = 0, lg = 0, lb = 0] = [r, g, b].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
    };
    const style = getComputedStyle(el);
    const stops = style.backgroundImage.match(/(?:rgba?|color)\([^)]*\)/g) ?? [];
    if (stops.length === 0) throw new Error(`the tag "${el.textContent}" has no gradient to read`);
    const words = luminance(read(style.color));
    return Math.min(
      ...stops.map((stop) => {
        const behind = luminance(read(stop));
        return (Math.max(words, behind) + 0.05) / (Math.min(words, behind) + 0.05);
      }),
    );
  });

for (const scheme of ['light', 'dark'] as const)
  test(`every metal tag's words stand out from its colour in ${scheme} mode`, async ({ player }) => {
    await player.emulateMedia({ colorScheme: scheme });
    await player.locator('#nav').getByRole('button', { name: 'Progress' }).click();
    for (const metal of METALS) {
      const tag = player
        .locator('.metal')
        .filter({ hasText: new RegExp(`^${metal}$`), visible: true })
        .first();
      await expect(tag, `a ${metal} tag is on the page`).toBeVisible();
      expect.soft(await lowestOnGradient(tag), `the ${metal} tag`).toBeGreaterThanOrEqual(4.5);
    }
  });
