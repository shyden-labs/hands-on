/// <reference lib="dom" />
// The difficulty climb is clear to weak eyes: every step still to come, and the line joining them, stands out from the
// sky behind it at its own place, 3:1 (WCAG 2.2 1.4.11, Non-text Contrast), and its labels 4.5:1 (1.4.3) (shyden-labs/
// hands-on#150; Shyden, 2026-12-13: "difficult to see due to the background. for people with eye-sight problems, this
// can be an issue"). The sky is read from the rendered page, with the climb's own marks hidden for that one screenshot.
import { expect, test, WIDTHS } from './player.ts';

/** WCAG's contrast ratio between two colours, each [r, g, b] from 0 to 255. */
function ratio(a: number[], b: number[]): number {
  const light = [a, b].map((rgb) => {
    const [r = 0, g = 0, bl = 0] = rgb.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  });
  return (Math.max(...light) + 0.05) / (Math.min(...light) + 0.05);
}

test('the steps still to climb, their line and the labels stand out from the sky behind them', async ({ player }) => {
  const climb = player.locator('#climb');
  for (const width of WIDTHS)
    await test.step(`${width} pixels wide`, async () => {
      await player.setViewportSize({ width, height: 900 });
      await player.reload();
      await expect(climb.locator('text').first()).toBeVisible();
      const level = Number(/Difficulty (\d+):/.exec((await climb.locator('text').first().textContent()) ?? '')?.[1]);
      expect(level, 'the climb names the current difficulty').toBeGreaterThan(0);
      // Each mark's colour and where it sits, in CSS pixels from the climb's top left corner.
      const marks = await climb.evaluate((svg, level) => {
        const read = (colour: string) => {
          const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
          const paint = canvas.getContext('2d');
          if (!paint) throw new Error('no canvas');
          paint.fillStyle = colour;
          paint.fillRect(0, 0, 1, 1);
          return [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3);
        };
        const box = svg.getBoundingClientRect();
        // The fifty steps are the circles with an edge; the stars behind have none, and the halo only pulses.
        const steps = [...svg.querySelectorAll<SVGCircleElement>('circle[stroke]:not(.halo)')];
        if (steps.length !== 50) throw new Error(`the climb has ${steps.length} steps, not 50`);
        const line = svg.querySelector<SVGPathElement>('path[stroke-dasharray]');
        if (!line) throw new Error('the climb has no line to come');
        const toCome = steps.slice(level).map((step, i) => {
          const r = step.getBoundingClientRect();
          // The edge is read just outside the circle's fill, where the sky meets it.
          return {
            name: `step ${level + i + 1}`,
            colour: read(getComputedStyle(step).stroke),
            x: r.right - box.left + 1,
            y: r.top + r.height / 2 - box.top,
          };
        });
        const lineColour = read(getComputedStyle(line).stroke);
        // The line is read halfway between each pair of steps to come.
        const between = steps.slice(level - 1, -1).map((step, i) => {
          const [a, b] = [step.getBoundingClientRect(), steps[level + i]?.getBoundingClientRect()];
          if (!b) throw new Error('a step has no next one');
          return {
            name: `the line from step ${level + i} to ${level + i + 1}`,
            colour: lineColour,
            x: (a.left + a.right + b.left + b.right) / 4 - box.left,
            y: (a.top + a.bottom + b.top + b.bottom) / 4 - box.top,
          };
        });
        const labels = [...svg.querySelectorAll('text')].map((text) => {
          const style = getComputedStyle(text);
          return { name: `the label "${text.textContent}"`, ink: read(style.fill), halo: read(style.stroke) };
        });
        return { points: [...toCome, ...between], labels };
      }, level);
      expect(marks.points.length, 'there are steps still to come').toBeGreaterThan(0);
      // The sky alone: the steps, the lines and the labels hidden for one screenshot, then shown again.
      const hide = await player.addStyleTag({
        content: '#climb circle[stroke], #climb path[stroke], #climb text { visibility: hidden !important; }',
      });
      const shot = (await climb.screenshot({ scale: 'css', animations: 'disabled' })).toString('base64');
      await hide.evaluate((style) => {
        (style as HTMLStyleElement).remove();
      });
      const sky = await player.evaluate(
        async ({ shot, points }) => {
          const picture = new Image();
          picture.src = `data:image/png;base64,${shot}`;
          await picture.decode();
          const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height });
          const paint = canvas.getContext('2d');
          if (!paint) throw new Error('no canvas');
          paint.drawImage(picture, 0, 0);
          return points.map(({ x, y }) => [...paint.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3));
        },
        { shot, points: marks.points },
      );
      marks.points.forEach(({ name, colour }, i) => {
        const behind = sky[i] ?? [];
        expect.soft(ratio(colour, behind), `${width}px: ${name} against the sky (rgb ${behind.join(', ')})`).toBeGreaterThanOrEqual(3);
      });
      for (const { name, ink, halo } of marks.labels)
        expect.soft(ratio(ink, halo), `${width}px: ${name} against its halo`).toBeGreaterThanOrEqual(4.5);
    });
});
