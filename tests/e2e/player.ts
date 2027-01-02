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

export const answer = (project: string, title: string, over: Partial<Entry> = {}): Entry => ({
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

/**
 * A player who got six right in two projects today: 10 + 10 + 10 + 21 + 22 + 22 XP, so a combo of six; then, at
 * difficulty 3, one check question right (+3 XP) and one wrong (no XP, and no miss).
 */
export const TODAY = {
  day: Date.parse('2026-12-14T00:00Z') / 86_400_000,
  projects: ['demo', 'other'],
  titles: ['One', 'Two', 'Three', 'Four'],
  xp: 98,
  checks: ['What does await do?', 'Which type comes back?'],
  combo: 6,
  bonus: 12,
};
const LOG = [
  ...TODAY.titles.map((title) => answer('demo', title)),
  answer('other', 'Five', { language: 'CSS' }),
  answer('other', 'Six', { language: 'CSS' }),
];
const CHECKS = [
  answer('other', TODAY.checks[0] ?? '', { kind: 'check' }),
  answer('other', TODAY.checks[1] ?? '', { kind: 'check', ok: false }),
];

/** Builds the real page for a player with this log, as the recorder builds it. */
function build(log: Entry[], suspended: string[], languages?: string[]): string {
  const root = mkdtempSync(join(tmpdir(), 'hands-on-page-'));
  copyFileSync('page.html', join(root, 'page.html'));
  writeFileSync(join(root, 'log.json'), JSON.stringify(log));
  const days = Object.fromEntries(suspended.map((day) => [day, 'checked']));
  if (suspended.length) writeFileSync(join(root, 'limits.json'), JSON.stringify({ looked: 0, days }));
  // The languages the player's projects use, as `npm run languages` saves them (shyden-labs/hands-on#40).
  if (languages) writeFileSync(join(root, 'languages.json'), JSON.stringify(languages));
  record({
    root,
    args: [],
    now: NOW,
    logs: join(root, 'none'),
    search: () => '',
    repo: 'shyden-labs/hands-on',
    version: 'v0.5.0',
    signIn: { worker: 'https://sign-in.test', clientId: 'Iv1.test' },
  });
  return pathToFileURL(join(root, 'index.html')).href;
}

/**
 * The page, open, at the moment it was built. Nothing outside this machine is fetched, and no script may fail.
 * `rightToday` is how many the player got right today (six unless a test says otherwise; fewer means only those, in one
 * project); `owner` puts the owner's token in the tab, as signing in with GitHub does (shyden-labs/hands-on#185). `story` is a whole log to
 * use instead, with the days (such as 2026-12-10) the AI's usage limit suspended, already checked, and `languages`, the scanned languages.json if any. It is one object, not
 * two arrays, because Playwright reads an array whose second item is an object as a value with its options.
 */
type Story = { log: Entry[]; suspended: string[]; languages?: string[] };
export const test = base.extend<{ rightToday: number; owner: boolean; story: Story; player: Page }>({
  rightToday: [LOG.length, { option: true }],
  owner: [false, { option: true }],
  story: [{ log: [], suspended: [] }, { option: true }],
  player: async ({ page, rightToday, owner, story }, use) => {
    const today =
      rightToday === LOG.length ? [...LOG, ...CHECKS] : Array.from({ length: rightToday }, (_, i) => answer('demo', `Piece ${i + 1}`));
    const log = story.log.length ? story.log : today;
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route(/^https?:/, (route) => route.abort());
    if (owner)
      await page.addInitScript(() => {
        sessionStorage.setItem('hands-on-token', 'ghu_owner');
      });
    await page.clock.setFixedTime(NOW);
    await page.goto(build(log, story.suspended, story.languages));
    await use(page);
    base.expect(errors).toEqual([]);
  },
});
export const { expect } = test;

/**
 * Moves to the next control with the keyboard, or the one before. In Safari on a Mac, Tab alone stops only at text fields
 * unless its owner changes a setting, and Option+Tab stops at every control, so that is the key pressed there.
 */
export async function nextControl(page: Page, back = false): Promise<void> {
  const safariOnMac = process.platform === 'darwin' && page.context().browser()?.browserType().name() === 'webkit';
  await page.keyboard.press(`${safariOnMac ? 'Alt+' : ''}${back ? 'Shift+' : ''}Tab`);
}

/** What an element says, whether it can be seen, and its colour (or its top border's) and the colour behind it, as RGBA. */
type Seen = { text: string; visible: boolean; colour: number[]; behind: number[] };

/** Reads every element the locator finds in one call to the browser, however many there are. */
const look = (elements: Locator, edge: boolean): Promise<Seen[]> =>
  elements.evaluateAll((found, edge) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
    const paint = canvas.getContext('2d', { willReadFrequently: true });
    if (!paint) throw new Error('no canvas');
    const read = (colour: string) => {
      paint.clearRect(0, 0, 1, 1);
      paint.fillStyle = colour;
      paint.fillRect(0, 0, 1, 1);
      return [...paint.getImageData(0, 0, 1, 1).data];
    };
    return found.map((el) => {
      // A see-through background (a hover tint) shows the ones under it, so the layers are blended down to the first
      // solid one, as the eye sees them (WCAG 2.2 relative luminance assumes the colour actually shown).
      const layers: number[][] = [];
      for (let up = edge ? el.parentElement : el; up && layers.at(-1)?.[3] !== 255; up = up.parentElement) {
        const layer = read(getComputedStyle(up).backgroundColor);
        if (layer[3]) layers.push(layer);
      }
      const behind = layers.reduceRight(
        (under, [r = 0, g = 0, b = 0, a = 0]) => [r, g, b].map((c, i) => (c * a + (under[i] ?? 0) * (255 - a)) / 255).concat(255),
        [255, 255, 255, 255],
      );
      const style = getComputedStyle(el);
      const { width, height } = el.getBoundingClientRect();
      return {
        text: el.textContent.trim(),
        visible: el.checkVisibility({ visibilityProperty: true }) && width > 0 && height > 0,
        colour: read(edge ? style.borderTopColor : style.color),
        behind,
      };
    });
  }, edge);

/** The contrast between the two colours, as WCAG measures it. */
function ratio({ colour, behind }: Seen): number {
  const light = [colour, behind].map((rgba) => {
    const [r = 0, g = 0, b = 0] = rgba.slice(0, 3).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  });
  return (Math.max(...light) + 0.05) / (Math.min(...light) + 0.05);
}

/**
 * How strongly some text stands out from what is behind it, as WCAG measures it; with `edge`, how strongly an
 * element's top border stands out from what is around the element (WCAG 1.4.11).
 */
export async function contrast(text: Locator, edge = false): Promise<number> {
  await base.expect(text).toHaveCount(1);
  const [seen] = await look(text, edge);
  if (!seen) throw new Error('the element went away while its colours were read');
  return ratio(seen);
}

/** The contrast of every text that can be seen among these elements, read in one call: asking one by one takes minutes. */
export async function contrasts(texts: Locator): Promise<{ text: string; ratio: number }[]> {
  const seen = await look(texts, false);
  return seen.filter(({ text, visible }) => visible && text).map((one) => ({ text: one.text, ratio: ratio(one) }));
}
