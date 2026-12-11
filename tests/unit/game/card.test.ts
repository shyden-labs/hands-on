import { describe, expect, it } from 'vitest';
import { playerCard } from '../../../game/card.ts';

const PLAYER = {
  name: 'Ada <3',
  photo: 'data:image/jpeg;base64,eA==',
  badge: { name: 'First Light', svg: '<svg viewBox="0 0 1 1"/>' },
  coder: { n: 5, title: 'Ember', from: 1000, next: 1750 },
  xp: 1250,
  level: 6,
  stage: 'Gap filler',
  streak: 3,
  medals: { bronze: 31, silver: 4, gold: 1, platinum: 0 },
};

describe('the player card', () => {
  const card = playerCard(PLAYER);
  it.each([
    ['the name, safely', '>Ada &lt;3<'],
    ['the coder level', '>Coder level 5, Ember<'],
    ['the XP to the next level', '>500 XP to level 6<'],
    ['the difficulty', '>6 of 50, Gap filler<'],
    ['the streak', '>3 days<'],
    ['the bronze medals', '>31<'],
    ['the picture', 'href="data:image/jpeg;base64,eA=="'],
    ['the worn badge', `href="data:image/svg+xml;base64,${Buffer.from(PLAYER.badge.svg).toString('base64')}"`],
  ])('shows %s', (_, text) => {
    expect(card).toContain(text);
  });
  it('fills the XP bar as far as the player has come', () => {
    expect(card).toMatch(/<rect class="done"[^>]* width="120"/);
  });
  it('reads as one picture, for anyone who cannot see it', () => {
    expect(card).toContain('role="img" aria-label="Ada &lt;3: coder level 5, Ember; difficulty 6 of 50; a 3-day streak; 36 medals"');
  });
  it('does without a badge or a picture, and counts one day as a day', () => {
    const plain = playerCard({ ...PLAYER, badge: undefined, photo: undefined, streak: 1 });
    expect(plain).not.toContain('href=');
    expect(plain).toContain('>A</text>');
    expect(plain).toContain('>1 day<');
  });
});
