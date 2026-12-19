import { globSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { ACHIEVEMENTS } from '../../../game/list.ts';

it('gives no hidden medal away in the source: not its name, not its meaning', () => {
  // Every file that is committed; index.html is built, and rightly shows the ones already won.
  const files = globSync(['*.{md,mjs,js,json,html}', '{game,tests,docs,scripts,checks}/**/*.{ts,mjs,md}'], {
    exclude: ['index.html', 'backups/**', 'HANDOVER.md', 'log.json'],
  });
  const source = files.map((file) => readFileSync(file, 'utf8')).join('\n');
  const told = ACHIEVEMENTS.filter((a) => a.hidden).flatMap((a) => [`'${a.name}'`, `"${a.name}"`, a.what]);
  // Counted, not listed: a failure must not print what it found.
  expect(told).toHaveLength(135);
  expect(told.filter((words) => source.includes(words)).map(() => 'told')).toHaveLength(0);
});

it('are three cards of 15, the third added for play style (shyden-labs/hands-on#41)', () => {
  const cards = new Map<string, number>();
  for (const { card } of ACHIEVEMENTS.filter((a) => a.hidden)) cards.set(card, (cards.get(card) ?? 0) + 1);
  expect([...cards]).toEqual([
    ['hidden1', 15],
    ['hidden2', 15],
    ['hidden3', 15],
  ]);
});
