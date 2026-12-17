/// <reference lib="dom" />
import { contrast, expect, test, TODAY, WIDTHS } from './player.ts';

test('the page fits every width, its text stays readable, and the combo shows', async ({ player }) => {
  const combo = player.locator('#combo');
  for (const width of [...WIDTHS, 1920, 2560])
    await test.step(`${width} pixels wide`, async () => {
      await player.setViewportSize({ width, height: 900 });
      await player.reload();
      await expect(combo.locator('b')).toHaveText(String(TODAY.combo));
      await expect(combo.locator('small')).toContainText(`Combo, +${TODAY.bonus}% XP next`);
      await expect(player.locator('#levels')).toContainText(/2%.*20%/s);
      // A check question says so beside its project, and keeps the XP column short enough for every width.
      const recent = player.locator('#log li');
      const rightCheck = recent.filter({ hasText: TODAY.checks[0] ?? '' });
      await expect(rightCheck.locator('div span')).toContainText('Check question');
      await expect(rightCheck.locator('.gain')).toHaveText('+3 XP');
      const wrongCheck = recent.filter({ hasText: TODAY.checks[1] ?? '' });
      await expect(wrongCheck.locator('div span')).toContainText('Check question');
      await expect(wrongCheck.locator('.gain')).toHaveText('No XP');
      await expect(wrongCheck.locator('.miss')).toHaveCount(0);
      await expect(player.locator('#levels')).toContainText(
        'The optional check question after a right answer earns its difficulty in XP, a tenth of the answer, and a wrong one costs nothing.',
      );
      for (const part of ['b', 'small']) expect.soft(await contrast(combo.locator(part)), part).toBeGreaterThanOrEqual(4.5);
      const layout = await player.evaluate(() => {
        const boxes = [...document.querySelectorAll('.burn .flame, .burn .goal, .burn .sides > div')].map((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getBoundingClientRect();
        });
        const over = (a: DOMRect, b: DOMRect) =>
          Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
        const leads = [...document.querySelectorAll<HTMLElement>('.band > .lead')].map((p) => {
          const { lineHeight, paddingRight } = getComputedStyle(p);
          return { lines: Math.round(p.offsetHeight / parseFloat(lineHeight)), wide: p.clientWidth - parseFloat(paddingRight) };
        });
        return {
          overlaps: boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => over(a, b))).length,
          sideways: document.documentElement.scrollWidth > innerWidth,
          leads: leads.length,
          longest: Math.max(...leads.map((lead) => lead.lines)),
          widest: Math.max(...leads.map((lead) => lead.wide)),
        };
      });
      expect.soft(layout.sideways, 'scrolls sideways').toBe(false);
      expect.soft(layout.overlaps, 'the streak panel overlaps itself').toBe(0);
      expect.soft(layout.leads, 'paragraphs measured').toBeGreaterThan(0);
      expect.soft(layout.widest, 'the widest paragraph').toBeLessThanOrEqual(720);
      // On the narrowest phones a paragraph may run longer.
      if (width >= 375) expect.soft(layout.longest, 'the longest paragraph').toBeLessThanOrEqual(5);
    });
});

test('pressing a day opens its details, and the keyboard moves between days', async ({ player }) => {
  // One journey making every check (one journey, all its assertions): 18 s in Chromium and up to 31 s in Firefox, WebKit
  // and Edge on CI, with no step hanging (traces of run 50063571953), so it gets Playwright's slow-test time
  // (playwright.dev/docs/test-timeouts) (shyden-labs/hands-on#251).
  test.slow();
  const detail = player.locator('#dayDetail');
  const square = player.locator(`#heat [data-n="${TODAY.day}"]`);
  const focused = () => player.evaluate(() => (document.activeElement as HTMLElement).dataset['n']);
  for (const width of WIDTHS)
    await test.step(`${width} pixels wide`, async () => {
      await player.setViewportSize({ width, height: 900 });
      await player.reload();
      await expect(detail).toBeHidden();
      await square.click();
      await expect(detail).toBeVisible();
      await expect(square).toHaveAttribute('aria-pressed', 'true');
      await expect(detail.locator('.proj summary b')).toHaveText(TODAY.projects);
      await expect(detail.locator('.dayTotal')).toContainText(`+${TODAY.xp} XP`);
      const project = detail.locator('.proj').first();
      await expect(project.locator('li').first()).toBeHidden();
      await project.locator('summary').click();
      await expect(project.locator('li')).toHaveCount(TODAY.titles.length);
      for (const title of TODAY.titles) await expect(project).toContainText(title);
      await expect(project.locator('li').first()).toContainText('09:00');
      await expect(project.locator('.learnt')).toContainText('TypeScript');
      const other = detail.locator('.proj').nth(1);
      await other.locator('summary').click();
      await expect(other.locator('li', { hasText: TODAY.checks[0] ?? '' })).toContainText('Check question, +3 XP');
      const wrong = other.locator('li', { hasText: TODAY.checks[1] ?? '' });
      await expect(wrong).toContainText('Check question, no XP');
      await expect(wrong.locator('.miss')).toHaveCount(0);
      await expect(detail.locator('.won li')).not.toHaveCount(0);
      for (const text of await detail.locator('b, small, span, h3, p').all())
        if ((await text.isVisible()) && (await text.textContent())?.trim())
          expect.soft(await contrast(text), (await text.textContent()) ?? '').toBeGreaterThanOrEqual(4.5);
      await expect(player.locator('#heat button[tabindex="0"]')).toHaveCount(1);
      await square.focus();
      await player.keyboard.press('Enter');
      await expect(detail).toBeHidden();
      await player.keyboard.press('ArrowLeft');
      expect(await focused()).toBe(String(TODAY.day - 7));
      await player.keyboard.press('ArrowUp');
      expect(await focused()).toBe(String(TODAY.day - 8));
      await player.keyboard.press('Enter');
      await expect(player.locator('#heatSaid')).toHaveText(/: nothing$/);
      await expect(detail).toBeHidden();
    });
});

test('days nobody has checked yet suspend the streak rather than break it', async ({ player }) => {
  const streak = player.locator('.flame b');
  await expect(streak).toHaveText('1');
  await player.clock.setFixedTime(new Date('2026-12-17T10:30:00Z'));
  await player.reload();
  await expect(streak).toHaveText('1');
  const suspended = player.locator('#heat .held');
  await expect(suspended).toHaveCount(2);
  await suspended.last().click();
  await expect(player.locator('#heatSaid')).toContainText('suspended, not checked yet');
  await expect(player.locator('#scale')).toContainText('Paused fire');
  await expect(player.locator('#streak')).toContainText('limit never breaks the streak');
  await expect(player.locator('#streak')).toContainText('written without the AI is reviewed later');
});
