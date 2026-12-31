// The player card: one picture for a README, which shows only images. Everything it needs is inside it, and it has its own
// background, so it reads the same on a light page and a dark one.
import { TOP } from './engine.ts';
import { count } from './numbers.ts';
import type { Grade } from './types.ts';

export interface Player {
  name: string;
  /** The profile picture, as a data: address. */
  photo: string | undefined;
  badge: { name: string; svg: string } | undefined;
  coder: { n: number; title: string; from: number; next: number };
  xp: number;
  level: number;
  stage: string;
  streak: number;
  medals: Record<Grade, number>;
}

const BAR = 360;
const METALS: Record<Grade, string> = { bronze: '#d08a4e', silver: '#c3cddd', gold: '#f2c14e', platinum: '#b9a6ff' };
export const safe = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

const image = (href: string, x: number, y: number, size: number, more = '') =>
  `<image href="${href}" x="${x}" y="${y}" width="${size}" height="${size}" ${more}/>`;

export function playerCard(player: Player): string {
  const { coder, xp, level, streak, badge, photo } = player;
  const name = safe(player.name);
  const done = Math.round(((xp - coder.from) / (coder.next - coder.from)) * BAR);
  const won = Object.values(player.medals).reduce((sum, n) => sum + n, 0);
  const metals = Object.entries(METALS).map(([grade, colour], i) => {
    const x = 350 + i * 52;
    const count = player.medals[grade as Grade];
    return `<circle cx="${x}" cy="152" r="7" fill="${colour}"/><text class="small" x="${x + 12}" y="157">${count}</text>`;
  });
  const face = photo
    ? image(photo, 24, 34, 112, 'clip-path="url(#face)" preserveAspectRatio="xMidYMid slice"')
    : `<text class="initial" x="80" y="108" text-anchor="middle">${safe(player.name.slice(0, 1))}</text>`;
  const badgeImage = badge ? image(`data:image/svg+xml;base64,${Buffer.from(badge.svg).toString('base64')}`, 98, 108, 52) : '';
  const says = `${name}: coder level ${coder.n}, ${coder.title}; difficulty ${level} of ${TOP}; a ${streak}-day streak; ${won} medals`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="560" height="180" viewBox="0 0 560 180" role="img" aria-label="${says}">
<style>
text { font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; fill: #f4f7fb }
.name { font-size: 24px; font-weight: 750 }
.level { font-size: 16px; font-weight: 650; fill: #7ff0dc }
.small { font-size: 14px; fill: #c8d2e4 }
.strong { font-weight: 650; fill: #f4f7fb }
.initial { font-size: 64px; font-weight: 750 }
</style>
<defs><clipPath id="face"><circle cx="80" cy="90" r="56"/></clipPath><linearGradient id="fill"><stop stop-color="#7ff0dc"/><stop offset="1" stop-color="#b9a6ff"/></linearGradient></defs>
<rect x=".5" y=".5" width="559" height="179" rx="18" fill="#0a101b" stroke="#33415c"/>
<circle cx="80" cy="90" r="59" fill="#16223a" stroke="url(#fill)" stroke-width="3"/>
${face}
${badgeImage}
<text class="name" x="172" y="44">${name}</text>
<text class="level" x="172" y="70">Coder level ${coder.n}, ${coder.title}</text>
<rect x="172" y="82" width="${BAR}" height="10" rx="5" fill="#22304a"/>
<rect class="done" x="172" y="82" height="10" rx="5" fill="url(#fill)" width="${done}"/>
<text class="small" x="532" y="112" text-anchor="end">${count(coder.next - xp)} XP to level ${coder.n + 1}</text>
<text class="small" x="172" y="134">Difficulty</text>
<text class="small strong" x="172" y="157">${level} of ${TOP}, ${safe(player.stage)}</text>
<text class="small" x="172" y="112">Streak: <tspan class="strong">${streak} ${streak === 1 ? 'day' : 'days'}</tspan></text>
<text class="small" x="343" y="134">Medals</text>
${metals.join('\n')}
</svg>
`;
}
