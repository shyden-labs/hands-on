// The streak calendar shows every day as a fire: lit, in ice, paused, ashes or a glow (shyden-labs/hands-on#36).
import type { Page } from '@playwright/test';
import { answer, contrast, expect, test, WIDTHS } from './player.ts';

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

/**
 * What the key under the calendar says each fire means, in plain words (shyden-labs/hands-on#108; Shyden, 2026-12-13:
 * "'Cold ashes' is correct. but what does it actually mean?"). The numbers are this page's target of 3 a day.
 */
const MEANS = {
  'Lit fire': '3 to 5 right: the day counts towards the streak.',
  'Bright fire': '6 to 8 right: twice what a day needs.',
  'Blazing fire': '9 or more right: three times what a day needs.',
  'Fire in ice': 'The day did not count, but a freeze covered it, so the streak carried on.',
  'Paused fire': "The AI's usage limit was reached, or the day is still to be checked: the streak is kept safe.",
  'Cold ashes': 'No right answers, and no freeze left to cover the day: a streak running into it ended here.',
  'Small glow':
    'Some right, but fewer than the 3 a day needs: the day does not count, and like cold ashes it ends a streak unless a freeze covers it.',
} as const;

/** The key's entry for one fire: its name, then what it means. */
const keyEntry = (page: Page, name: keyof typeof MEANS) =>
  page.locator('#scale dl > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${name}$`) }) });

for (const [state, date, kind, said, name] of [
  ['a lit fire', 9, 'lit', 'lit fire, 3 right, so the day counts', 'Lit fire'],
  ['a fire in ice', 8, 'ice', 'fire in ice, saved by a freeze', 'Fire in ice'],
  ['a paused fire', 10, 'held', 'paused fire, suspended', 'Paused fire'],
  ['cold ashes', 12, 'ashes', 'cold ashes, missed', 'Cold ashes'],
  ['a small glow', 11, 'glow', 'small glow, 1 right, not enough to count', 'Small glow'],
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
    // The key names this fire, shows its shape, and says in plain words what it means.
    const entry = keyEntry(player, name);
    await expect(entry).toHaveCount(1);
    await expect(entry.locator('dt i')).toHaveClass(new RegExp(`\\b${kind}\\b`));
    await expect(entry.locator('dd')).toHaveText(MEANS[name]);
    expect.soft(await contrast(entry.locator('dt')), 'the name is readable').toBeGreaterThanOrEqual(4.5);
    expect.soft(await contrast(entry.locator('dd')), 'the meaning is readable').toBeGreaterThanOrEqual(4.5);
  });
}

test("every state has its own shape, and each month's name sits over the week it begins", async ({ player }) => {
  const shapes = await Promise.all(
    [9, 8, 10, 12, 11].map((date) => player.locator(day(date)).evaluate((el) => getComputedStyle(el, '::before').maskImage)),
  );
  expect(new Set(shapes).size).toBe(5);
  // Shyden, 2026-12-13: "the december label is all the way to the left and not on the right". A month's name heads the
  // week that holds its 1st, as GitHub's contribution graph does, so December names this month's fires and last
  // year's December, only partly shown at the far left, has no name.
  const months = await player
    .locator('#heat > span')
    .evaluateAll((spans) => spans.map((s) => s.textContent).filter((t) => /^[A-Z][a-z]{2}$/.test(t) && !['Mon', 'Wed', 'Fri'].includes(t)));
  expect(months.at(-1), 'the last name is this month').toBe('Dec');
  expect(
    months.filter((m) => m === 'Dec'),
    'December is named once',
  ).toHaveLength(1);
  expect(months[0], 'the first name is the first month begun in view').toBe('Jan');
  // The week of Monday 30 November holds 1 December: its heading is December's name.
  await expect(player.locator(day(0)).locator('xpath=preceding-sibling::span[1]')).toHaveText('Dec');
  // The name fits inside the calendar, though it heads one of its last weeks, at every width (shyden-labs/hands-on#144).
  for (const width of WIDTHS)
    await test.step(`${width} pixels wide`, async () => {
      await player.setViewportSize({ width, height: 900 });
      await player.reload();
      const [name, calendar] = await Promise.all([
        player.locator(day(0)).locator('xpath=preceding-sibling::span[1]').boundingBox(),
        player.locator('#heat').boundingBox(),
      ]);
      if (!name || !calendar) throw new Error('the month name or the calendar has no box');
      expect
        .soft(name.x + name.width, `${width}px: December's name ends inside the calendar`)
        .toBeLessThanOrEqual(calendar.x + calendar.width);
      expect.soft(name.x, `${width}px: December's name starts inside the calendar`).toBeGreaterThanOrEqual(calendar.x);
    });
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
  for (const name of ['Lit fire', 'Bright fire', 'Blazing fire'] as const) {
    await expect(keyEntry(player, name).locator('dt i.lit[data-heat]')).toHaveCount(1);
    await expect(keyEntry(player, name).locator('dd')).toHaveText(MEANS[name]);
  }
  // Every fire in the key has a meaning, and none is left without one.
  await expect(key.locator('dl > div')).toHaveCount(Object.keys(MEANS).length);
});
