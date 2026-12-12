// The streak calendar shows every day as a fire: lit, in ice, paused, ashes or a glow (shyden-labs/hands-on#36).
import { answer, contrast, expect, test } from './player.ts';

/** `n` right answers on a day of December 2026. */
const right = (day: number, n: number) =>
  Array.from({ length: n }, (_, i) =>
    answer('demo', `Day ${day}, piece ${i + 1}`, { at: `2026-12-${String(day).padStart(2, '0')}T09:0${i}` }),
  );

/**
 * The 5th has 9 right and today 6, for the fire's three intensities (shyden-labs/hands-on#57).
 * Seven counted days earn a freeze, which saves the 8th; the 10th is suspended by the usage limit; the 11th has only one
 * right, which breaks the streak; the 12th has none; the 13th and today (the 14th) count again.
 */
test.use({
  story: {
    log: [1, 2, 3, 4, 6, 7, 9, 13].flatMap((day) => right(day, 3)).concat(right(5, 9), right(11, 1), right(14, 6)),
    suspended: ['2026-12-10'],
  },
});

/** A day's square in the calendar, by its date in December 2026 (0 is the last day of November). */
const day = (date: number) => `#heat [data-n="${Date.UTC(2026, 11, date) / 86_400_000}"]`;

for (const [state, date, kind, said] of [
  ['a lit fire', 9, 'lit', 'lit fire, 3 right, so the day counts'],
  ['a fire in ice', 8, 'ice', 'fire in ice, saved by a freeze'],
  ['a paused fire', 10, 'held', 'paused fire, suspended'],
  ['cold ashes', 12, 'ashes', 'cold ashes, missed'],
  ['a small glow', 11, 'glow', 'small glow, 1 right, not enough to count'],
] as const) {
  test(`a day with ${state} shows it, says it, and stands out`, async ({ player }) => {
    const square = player.locator(day(date));
    await expect(square).toHaveClass(new RegExp(`\\b${kind}\\b`));
    await expect(square).toHaveAttribute('aria-label', new RegExp(`: ${said}`));
    await square.click();
    await expect(player.locator('#heatSaid')).toContainText(said);
    const mark = await square.evaluate((el) => {
      const before = getComputedStyle(el, '::before');
      return { shape: before.maskImage, paint: before.backgroundColor, ink: getComputedStyle(el).color };
    });
    expect(mark.shape, 'the day is drawn as a shape, not only a colour').toMatch(/^url\(/);
    expect(mark.paint, 'the shape is painted in the day colour').toBe(mark.ink);
    expect(await contrast(square), 'the shape stands out from the card (WCAG 1.4.11)').toBeGreaterThanOrEqual(3);
    await expect(player.locator('#scale')).toContainText(said.split(',')[0]?.replace(/^\w/, (c) => c.toUpperCase()) ?? '');
  });
}

test('every state has its own shape', async ({ player }) => {
  const shapes = await Promise.all(
    [9, 8, 10, 12, 11].map((date) => player.locator(day(date)).evaluate((el) => getComputedStyle(el, '::before').maskImage)),
  );
  expect(new Set(shapes).size).toBe(5);
});

test('days before the first piece of code stay plain squares', async ({ player }) => {
  const before = player.locator(day(0));
  await expect(before).not.toHaveClass(/\b(lit|ice|held|ashes|glow)\b/);
  await expect(before).toHaveAttribute('aria-label', /: nothing$/);
});

test('a lit day burns bigger and hotter with more right, like a heat map in fire', async ({ player }) => {
  const sizes: number[] = [];
  const paints = new Set<string>();
  for (const [date, heat, said] of [
    [9, '1', 'lit fire, 3 right'],
    [14, '2', 'bright fire, 6 right'],
    [5, '3', 'blazing fire, 9 right'],
  ] as const)
    await test.step(said, async () => {
      const square = player.locator(day(date));
      await expect(square).toHaveClass(/\blit\b/);
      await expect(square).toHaveAttribute('data-heat', heat);
      await expect(square).toHaveAttribute('aria-label', new RegExp(`: ${said}, so the day counts$`));
      const mark = await square.evaluate((el) => {
        const before = getComputedStyle(el, '::before');
        return { size: parseFloat(before.width), paint: before.backgroundColor };
      });
      sizes.push(mark.size);
      paints.add(mark.paint);
      expect(await contrast(square), 'each intensity stands out from the card (WCAG 1.4.11)').toBeGreaterThanOrEqual(3);
    });
  expect(sizes, 'each intensity is a bigger fire').toEqual([...sizes].sort((a, b) => a - b));
  expect(new Set(sizes).size).toBe(3);
  expect(paints.size, 'each intensity is its own colour').toBe(3);
  const key = player.locator('#scale');
  await expect(key.locator('i.lit[data-heat]')).toHaveCount(3);
  for (const name of ['Lit fire', 'Bright fire', 'Blazing fire']) await expect(key).toContainText(name);
});
