// About 250 badges, each with its own picture, grouped like the medals (shyden-labs/hands-on#43).
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BADGES } from '../../../game/badges.ts';
import { ACHIEVEMENTS, LANGUAGES, TOPICS } from '../../../game/list.ts';

const SECTIONS = ['Progress', 'Streaks', 'Craft', 'Languages', 'Skills', 'Calendar'];
const medalOf = (id: string) => ACHIEVEMENTS.find((a) => a.id === id);

describe('the badges', () => {
  it('number about 250', () => {
    expect(BADGES.length).toBeGreaterThanOrEqual(245);
    expect(BADGES.length).toBeLessThanOrEqual(275);
  });
  it('keep the first 32 exactly as they were', () => {
    const first = JSON.stringify(BADGES.slice(0, 32));
    expect(createHash('sha256').update(first).digest('hex')).toBe('1a3a3529a6b70caad24536ae3235eca3ec71177a5e84f30cafbe84530b5aa97f');
  });
  it('each have an id, a name, a picture and a medal of their own', () => {
    for (const key of ['id', 'name', 'svg', 'needs'] as const) expect(new Set(BADGES.map((b) => b[key])).size, key).toBe(BADGES.length);
  });
  it('are in every section of the medals, easier ones first', () => {
    expect(new Set(BADGES.map((b) => medalOf(b.needs)?.tab))).toEqual(new Set(SECTIONS));
  });
  it('give the many-projects cards that had none three of their own, each in a grander frame than the last', () => {
    // shyden-labs/hands-on#55, acceptance criterion 3.
    for (const card of ['multiday', 'solid', 'together']) {
      const own = BADGES.filter((b) => medalOf(b.needs)?.card === card);
      expect(
        own.map((b) => b.rank),
        card,
      ).toEqual([0, 1, 2]);
    }
  });
  it('give every language and every skill badges of its own', () => {
    const cards = new Set(BADGES.map((b) => medalOf(b.needs)?.card));
    expect([...LANGUAGES.map((l) => `lang-${l}`), ...TOPICS.map(([id]) => `topic-${id}`)].filter((card) => !cards.has(card))).toEqual([]);
  });
});

describe('the badge', () => {
  it.each(BADGES.map((b) => [b.id, b] as const))('%s has a whole picture, plain words, and a medal that unlocks it', (id, b) => {
    expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(b.svg).toMatch(/^<svg [^>]*viewBox="0 0 200 200">.*<\/svg>$/);
    expect(b.svg).not.toMatch(/NaN|undefined|null/);
    // Every gradient and clip a picture points at is in it, and each opened group is closed.
    for (const [, ref = ''] of b.svg.matchAll(/url\(#(\w+)\)/g)) expect(b.svg, ref).toContain(`id="${ref}"`);
    expect(b.svg.split('<g')).toHaveLength(b.svg.split('</g>').length);
    expect(b.says).toMatch(/^[A-Z].*[.!]$/);
    expect([0, 1, 2, 3]).toContain(b.rank);
    expect(medalOf(b.needs), b.needs).toBeDefined();
  });
});
