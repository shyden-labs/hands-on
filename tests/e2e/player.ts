/// <reference lib="dom" />
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test as base, type Locator, type Page } from '@playwright/test';
import { record } from '../../game/recorder.ts';
import type { Entry } from '../../game/types.ts';

export const WIDTHS = [320, 375, 768, 1440];
const NOW = new Date('2026-12-14T10:30:00Z');

const answer = (project: string, title: string, over: Partial<Entry> = {}): Entry => ({
  at: '2026-12-14T09:00',
  kind: 'code',
  ok: true,
  project,
  title,
  language: 'TypeScript',
  topics: ['tests'],
  lines: 3,
  blanks: 0,
  ...over,
});

/** A player who got six right in two projects today: 10 + 10 + 10 + 21 + 22 + 22 XP, so a combo of six. */
export const TODAY = {
  day: Date.parse('2026-12-14T00:00Z') / 86_400_000,
  projects: ['demo', 'other'],
  titles: ['One', 'Two', 'Three', 'Four'],
  xp: 95,
  combo: 6,
  bonus: 12,
};
const LOG = [
  ...TODAY.titles.map((title) => answer('demo', title)),
  answer('other', 'Five', { language: 'CSS' }),
  answer('other', 'Six', { language: 'CSS' }),
];

/** Builds the real page for that player, as the recorder builds it. */
function build(): string {
  const root = mkdtempSync(join(tmpdir(), 'hands-on-page-'));
  copyFileSync('page.html', join(root, 'page.html'));
  writeFileSync(join(root, 'log.json'), JSON.stringify(LOG));
  record({ root, args: [], now: NOW, logs: join(root, 'none'), search: () => '', repo: 'shyden-labs/hands-on' });
  return pathToFileURL(join(root, 'index.html')).href;
}

/** The page, open, at the moment it was built. Nothing outside this machine is fetched, and no script may fail. */
export const test = base.extend<{ player: Page }>({
  player: async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route(/^https?:/, (route) => route.abort());
    await page.clock.setFixedTime(NOW);
    await page.goto(build());
    await use(page);
    base.expect(errors).toEqual([]);
  },
});
export const { expect } = test;

/** How strongly some text stands out from what is behind it, as WCAG measures it. */
export async function contrast(text: Locator): Promise<number> {
  const colours = await text.evaluate((el) => {
    const read = (colour: string) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
      const paint = canvas.getContext('2d');
      if (!paint) throw new Error('no canvas');
      paint.fillStyle = colour;
      paint.fillRect(0, 0, 1, 1);
      return [...paint.getImageData(0, 0, 1, 1).data];
    };
    let behind = read(getComputedStyle(el).backgroundColor);
    for (let up = el.parentElement; up && !behind[3]; up = up.parentElement) behind = read(getComputedStyle(up).backgroundColor);
    return [read(getComputedStyle(el).color), behind];
  });
  const light = colours.map((rgba) => {
    const [r = 0, g = 0, b = 0] = rgba.slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  });
  return (Math.max(...light) + 0.05) / (Math.min(...light) + 0.05);
}
