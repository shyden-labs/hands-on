/// <reference lib="dom" />
// Language cards follow the languages the player's projects use (shyden-labs/hands-on#40, ruled 2026-12-12): a
// language outside the built-in 16 gets one generic code picture, and a built-in language the projects do not use has
// no card. The picture is measured in both page modes: its words against its tile (WCAG 1.4.3, 4.5:1) and its tile
// against both ends of the picture's own gradient (WCAG 1.4.11, 3:1 for a graphic).
import { answer, contrast, expect, test } from './player.ts';

test.use({ story: { log: [answer('demo', 'A C piece', { language: 'C' })], suspended: [], languages: ['C', 'TypeScript'] } });

for (const scheme of ['light', 'dark'] as const)
  test(`a scanned language outside the 16 has its own card with the generic picture in ${scheme} mode`, async ({ player }) => {
    await player.emulateMedia({ colorScheme: scheme });
    await player.locator('#nav').getByRole('button', { name: 'Languages' }).click();
    const card = player.locator('article.track', { has: player.getByRole('heading', { name: 'C', exact: true }) });
    await expect(card, 'the C card is on the page').toBeVisible();
    expect.soft(await contrast(card.getByRole('heading', { name: 'C', exact: true })), 'the C card title').toBeGreaterThanOrEqual(4.5);
    await expect(
      player.locator('article.track', { has: player.getByRole('heading', { name: 'Ruby', exact: true }) }),
      'no card for a language the projects do not use',
    ).toHaveCount(0);

    const first = card.locator('[data-id="lang-C-1"]');
    await expect(first, 'the first C medal is won').toBeVisible();
    // Each medal is drawn as an <img> whose source is the picture's SVG, so the picture is read from that source.
    const picture = first.locator('img.pic');
    await expect(picture, 'the medal picture').toHaveAttribute('src', /^data:image\/svg\+xml,/);
    const inks = await picture.evaluate((img: HTMLImageElement) => {
      const source = decodeURIComponent(img.src.slice(img.src.indexOf(',') + 1));
      const svg = new DOMParser().parseFromString(source, 'image/svg+xml');
      const words = [...svg.querySelectorAll('text')].find((t) => t.textContent === '</>');
      const tile = words?.previousElementSibling;
      const stops = [...svg.querySelectorAll('#e stop')].map((s) => s.getAttribute('stop-color') ?? '');
      return { words: words?.getAttribute('fill') ?? '', tile: tile?.getAttribute('fill') ?? '', stops };
    });
    expect(inks.words, 'the generic code picture').not.toBe('');
    const ratio = (a: string, b: string) => {
      const lum = (colour: string) => {
        // '#fff' is '#ffffff' written short.
        const hex = colour.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3');
        const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
        const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      };
      const [x, y] = [lum(a), lum(b)];
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    };
    expect(inks.stops, 'the picture has both gradient ends').toHaveLength(2);
    expect.soft(ratio(inks.words, inks.tile), 'the </> words against their tile').toBeGreaterThanOrEqual(4.5);
    for (const stop of inks.stops) expect.soft(ratio(inks.tile, stop), `the tile against ${stop}`).toBeGreaterThanOrEqual(3);
  });
