// The badge case in the medals' sections, each opened and closed by its heading (shyden-labs/hands-on#43).
import { contrast, expect, test } from './player.ts';

const SECTIONS = ['Progress', 'Streaks', 'Craft', 'Languages', 'Skills', 'Calendar'];

for (const scheme of ['light', 'dark'] as const)
  test(`badges are grouped by section, opened with the keyboard and readable in ${scheme} mode`, async ({ player }) => {
    await player.emulateMedia({ colorScheme: scheme });
    const groups = player.locator('#case details');
    await expect(groups.getByRole('heading', { level: 3, includeHidden: true })).toHaveText(SECTIONS);
    const [first, streaks] = [groups.nth(0), groups.nth(1)];
    await expect(first.locator('.emblem').first(), 'the first section starts open').toBeVisible();
    await expect(streaks.locator('.emblem').first(), 'the others start closed').toBeHidden();
    await expect(first.locator('summary')).toContainText(/\d+ of \d+/);

    const heading = streaks.locator('summary');
    await heading.focus();
    await player.keyboard.press('Enter');
    const badge = streaks.locator('.emblem').first();
    await expect(badge).toBeVisible();
    await expect(badge.locator('b')).not.toBeEmpty();
    expect.soft(await contrast(heading.locator('h3')), 'the section name').toBeGreaterThanOrEqual(4.5);
    expect.soft(await contrast(heading.locator('.tally')), 'the section count').toBeGreaterThanOrEqual(4.5);
    expect.soft(await contrast(streaks.locator('.emblem p').first()), 'what a badge needs').toBeGreaterThanOrEqual(4.5);
    await heading.focus();
    await player.keyboard.press('Enter');
    await expect(badge).toBeHidden();
  });
