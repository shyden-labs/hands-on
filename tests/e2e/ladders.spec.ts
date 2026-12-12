// Every number ladder climbs 25 steps, and the new ones show in their own section (shyden-labs/hands-on#37).
import { expect, test } from './player.ts';

for (const [section, card, id, name, what] of [
  ['Progress', 'Right answers', 'wins-10000', 'Answer Apex', 'Get 10,000 pieces of code right'],
  ['Streaks', 'Day streak', 'daily-1000', 'Streak Apex', 'Reach a 1000-day streak'],
] as const) {
  test(`the ${card} card climbs 25 steps, up to ${name}`, async ({ player }) => {
    await player.locator('#nav').getByRole('button', { name: section }).click();
    const track = player.locator('article.track', { has: player.getByRole('heading', { name: card, exact: true }) });
    await expect(track.locator('header span')).toHaveText(/ of 25$/);
    const top = track.locator(`[data-id="${id}"]`);
    await top.scrollIntoViewIfNeeded();
    await top.click();
    await expect(track.locator('.which b')).toHaveText(name);
    await expect(track).toContainText(what);
  });
}
