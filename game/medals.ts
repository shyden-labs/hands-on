// The pictures on the medals: one for what each medal is won for, drawn on a 100 x 100 square inside a circle of radius 30.
// The page puts each in a bronze, silver, gold or platinum frame with its number on a plaque.
import { pick } from './pick.ts';

const W = '#fff',
  S = '#d3dcec',
  K = '#1b2338',
  R = '#ff5d5d',
  Y = '#ffd84a',
  O = '#ff8f2e',
  B = '#58b6f0',
  N = '#3fcf8e',
  P = '#b08bff';
const line = (d: string, c = W, w = 5) =>
  `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const fill = (d: string, c = W) => `<path d="${d}" fill="${c}"/>`;
const dot = (x: number, y: number, r: number, c = W) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
const box = (x: number, y: number, w: number, h: number, r = 3, c = W) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${c}"/>`;
const text = (t: string, size = 26, c = W, y = 59) =>
  `<text x="50" y="${y}" font-family="system-ui,-apple-system,sans-serif" font-weight="800" font-size="${size}" text-anchor="middle" fill="${c}">${t}</text>`;
const turn = (a: number, s: string, x = 50, y = 50) => `<g transform="rotate(${a} ${x} ${y})">${s}</g>`;
const move = (x: number, y: number, k: number, s: string) => `<g transform="translate(${x} ${y}) scale(${k})">${s}</g>`;
const many = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('');
const tenth = (v: number) => Math.round(v * 10) / 10;
const pt = (r: number, a: number, x = 50, y = 50): [number, number] => [
  tenth(x + r * Math.cos((a * Math.PI) / 180)),
  tenth(y + r * Math.sin((a * Math.PI) / 180)),
];
const starAt = (x: number, y: number, r: number, c = Y, n = 5, k = 0.45) =>
  [`<polygon points="`, many(n * 2, (i) => `${pt(i % 2 ? r * k : r, -90 + (180 / n) * i, x, y).join(',')} `), `" fill="`, c, `"/>`].join(
    '',
  );

const flame =
  fill('M52 22c2 12 18 18 18 35a20 20 0 0 1-40 0c0-9 5-14 8-18 2 5 4 8 7 9-1-10 0-17 7-26z', O) +
  fill('M51 46c2 6 9 8 9 15a10 10 0 0 1-20 0c0-5 3-7 5-9 1 3 2 3 3 4 1-4 1-6 3-10z', '#ffe9a0');
const snow = (c = W, w = 4.5) => many(6, (i) => turn(i * 60, line('M50 50V25M50 34l-7-6M50 34l7-6', c, w)));
const heart = (c = R) =>
  fill('M50 74C30 60 24 50 27 39 31 27 45 27 50 38 55 27 69 27 73 39 76 50 70 60 50 74z', c) + line('M34 40q2-5 7-5', '#fff9', 4);
const moon = dot(50, 50, 23, '#fff6d8') + dot(43, 43, 5, '#e6d9ae') + dot(58, 54, 6.5, '#e6d9ae') + dot(46, 61, 3.5, '#e6d9ae');
const crescent =
  fill('M60 28a24 24 0 1 0 12 34a19 19 0 0 1-12-34z', '#fff3c4') + starAt(66, 36, 6, W, 4, 0.35) + starAt(74, 50, 4, W, 4, 0.35);
const clock = (h: number, m: number) =>
  dot(50, 50, 25, W) +
  `<circle cx="50" cy="50" r="23" fill="none" stroke="${K}" stroke-width="3"/>` +
  many(12, (i) => turn(i * 30, line('M50 30v3', K, 2))) +
  turn(h, line('M50 50V38', K, 4.5)) +
  turn(m, line('M50 50V32', R, 3)) +
  dot(50, 50, 3, K);
const sun = (c = Y) =>
  many(10, (i) => turn(i * 36, fill('M46 30L50 20L54 30Z', O))) + dot(50, 50, 18, c) + line('M42 44q3-4 8-4', '#fff9', 3);
const halfSun = (c: string) =>
  `<g transform="translate(0 8)">${many(7, (i) => turn(-90 + i * 30, fill('M46 32L50 20L54 32Z', c), 50, 56))}<path d="M32 56a18 18 0 0 1 36 0Z" fill="${Y}"/></g>` +
  line('M22 66H78M30 73H70', W, 3.5);
const cal = (inner: string) =>
  box(27, 29, 46, 45, 6) + fill('M27 35a6 6 0 0 1 6-6h34a6 6 0 0 1 6 6v7H27z', R) + line('M38 25v8M62 25v8', K, 4) + inner;
const firework = (x: number, y: number, r: number, c: string) =>
  many(8, (i) => turn(i * 45, line(`M${x} ${y - r * 0.35}V${y - r}`, c, 3), x, y));
const tile = (t: string, c: string, ink = W, size = 24) => box(28, 28, 44, 44, 9, c) + text(t, size, ink, 50 + size * 0.36);
const pumpkin =
  `<ellipse cx="38" cy="54" rx="14" ry="18" fill="#f07a1a"/><ellipse cx="62" cy="54" rx="14" ry="18" fill="#f07a1a"/><ellipse cx="50" cy="54" rx="13" ry="20" fill="#ff9838"/>` +
  fill('M47 36l2-10 7 2-3 9z', N) +
  fill('M37 49l8-1-5-7zM63 49l-8-1 5-7zM36 57l5 4 4-3 5 4 5-4 4 3 5-4q-4 13-14 13T36 57z', '#3a1400');
const flower = (c: string, mid = Y) =>
  many(6, (i) => turn(i * 60, `<ellipse cx="50" cy="36" rx="8" ry="12" fill="${c}"/>`)) + dot(50, 50, 8, mid);
const cup =
  fill('M34 28H66V44a16 16 0 0 1-32 0z', Y) +
  fill('M50 28H66V44a16 16 0 0 1-16 16z', '#f0b429') +
  line('M34 33H25v4a10 10 0 0 0 10 10M66 33h9v4a10 10 0 0 1-10 10', Y, 4) +
  box(46, 58, 8, 9, 1, '#f0b429') +
  box(36, 66, 28, 8, 3, Y);
const gem =
  fill('M36 32H64L76 46L50 74L24 46Z', '#bff3ff') +
  fill('M36 32L42 46H24zM64 32L58 46H76zM42 46L50 74L24 46zM42 46H58L50 32z', '#7fd0f5') +
  fill('M42 46H58L50 74z', '#e8fbff');
const bolt = fill('M57 21L30 55H46L41 80L72 43H54Z', Y) + fill('M57 21L54 43H72L41 80L50 50z', '#ffb81f');

type Picture = [light: string, dark: string, picture: string];
const M: Record<string, Picture> = {
  // [light, dark, picture]
  wins: ['#3ddc97', '#0b6b4a', line('M30 52l14 14 27-31', '#0005', 12) + line('M30 50l14 14 27-31', W, 10)],
  level: [
    '#6fb7ff',
    '#1b3f9a',
    fill('M20 72L43 33L53 50L61 40L80 72Z', W) +
      fill('M43 33L53 50L46 72H80L61 40L53 50z', S) +
      line('M43 34V20', K, 3) +
      fill('M43 20l13 4-13 5z', R),
  ],
  coder: ['#a98bff', '#3b1f9a', line('M30 48l20-17 20 17', W, 8) + line('M30 64l20-17 20 17', '#d9ccff', 8) + starAt(50, 25, 0, Y)],
  xp: ['#ffb84d', '#a33a0a', bolt],
  run: [
    '#ff8f8f',
    '#8a1230',
    dot(50, 50, 25, W) +
      dot(50, 50, 19, R) +
      dot(50, 50, 13, W) +
      dot(50, 50, 6, R) +
      line('M50 50L72 28', K, 4) +
      fill('M70 22l8-2-2 8 4 2-9 8-5-5z', Y),
  ],
  days: ['#7ee0c0', '#0d5f63', cal(line('M38 57l8 8 15-16', N, 6))],
  daily: ['#ffb347', '#8f1d0c', flame],
  active: [
    '#ffd27a',
    '#7a3a10',
    move(0, -5, 1, flame) + turn(14, box(26, 70, 48, 7, 3.5, '#8a5a2b'), 50, 73) + turn(-14, box(26, 70, 48, 7, 3.5, '#a9713a'), 50, 73),
  ],
  weekly: [
    '#8fb8ff',
    '#23308f',
    many(7, (i) => {
      const [x, y] = pt(24, -180 + i * 30, 50, 62);
      return dot(x, y, 5, i % 2 ? Y : W);
    }) + starAt(50, 60, 13),
  ],
  monthly: ['#8f9dff', '#1b1a5e', moon + starAt(27, 34, 5, W, 4, 0.35) + starAt(74, 70, 5, W, 4, 0.35)],
  double: ['#ff9ad5', '#7a1260', starAt(40, 56, 18) + starAt(62, 42, 16, '#fff0a8')],
  flawless: ['#7fe3ff', '#0c4f8a', gem],
  freeze: ['#a8ecff', '#1461a8', snow()],
  frozen: [
    '#8fd8ff',
    '#123f86',
    move(5, 8, 0.9, flame) +
      `<rect x="27" y="27" width="46" height="46" rx="8" fill="#dff6ff" opacity=".5" stroke="#fff" stroke-width="3"/>` +
      line('M34 35h9M34 35v9', W, 3.5),
  ],
  again: ['#ffc46b', '#96320c', line('M70 44a22 22 0 1 0 1 14', W, 7) + fill('M76 28l-2 22-18-10z', W) + starAt(49, 51, 11)],
  burst: [
    '#8fa8ff',
    '#2a1f86',
    turn(
      40,
      fill('M44 66Q50 88 56 66z', O) +
        fill('M40 52l-9 14 11-3zM60 52l9 14-11-3z', R) +
        fill('M50 20C62 32 62 52 58 66H42C38 52 38 32 50 20z', W) +
        fill('M50 20C62 32 62 52 58 66H50z', S) +
        dot(50, 43, 6, B),
    ),
  ],
  lines: [
    '#8fe6ff',
    '#17507f',
    box(30, 25, 40, 50, 5) + line('M37 36h14', P, 4.5) + line('M41 45h20', B, 4.5) + line('M41 54h13', N, 4.5) + line('M37 63h20', O, 4.5),
  ],
  biggest: [
    '#ffb08a',
    '#7d2a1b',
    many(3, (r) => many(3, (c) => box(25 + c * 18, 32 + r * 14, 16, 11, 2, ['#ff8a5c', '#ffd0b5', '#f26b3a'][(r + c) % 3]))),
  ],
  blanks: ['#9ce87f', '#1d6b34', fill('M29 35h13a7 7 0 1 1 14 0h15v14a7 7 0 1 1 0 14v11H56a7 7 0 1 0-14 0H29V62a7 7 0 1 0 0-13z', W)],
  comeback: [
    '#ffd86b',
    '#8f4a0a',
    line('M26 70Q34 34 44 68Q54 46 62 68', '#fff9', 3.5) +
      dot(66, 42, 13, R) +
      line('M60 36q3-4 8-3', '#fff9', 3) +
      line('M24 74H76', W, 4),
  ],
  miss: ['#ffa8b8', '#8a1f4a', heart('#ff6b81') + turn(-35, box(30, 45, 40, 14, 7, '#ffe0c2') + box(43, 45, 14, 14, 0, '#f2bd8f'))],
  alt: [
    '#8be0a0',
    '#1a5a45',
    box(47, 26, 6, 50, 2, '#a9713a') + fill('M50 30H72L79 37L72 44H50z', Y) + fill('M50 48H28L21 55L28 62H50z', W),
  ],
  kept: [
    '#ffb3f0',
    '#6b1a86',
    fill('M50 22L66 48C66 58 60 64 56 68H44C40 64 34 58 34 48z', W) +
      fill('M50 22L66 48C66 58 60 64 56 68H50z', S) +
      line('M50 26v22', K, 2.5) +
      dot(50, 51, 4, K) +
      box(42, 70, 16, 7, 2, Y),
  ],
  kind: [
    '#ffe58a',
    '#8a6a0a',
    fill('M50 22a19 19 0 0 0-11 35c3 3 4 5 4 9h14c0-4 1-6 4-9a19 19 0 0 0-11-35z', '#fff7cc') +
      line('M44 46l6 6 6-6M50 52v13', O, 3) +
      box(43, 67, 14, 4, 2, S) +
      box(45, 73, 10, 4, 2, S),
  ],
  actions: [
    '#f0c48a',
    '#5c3413',
    many(8, (i) => turn(i * 45, box(47.5, 21, 5, 58, 2.5, i % 2 ? '#d99a52' : '#c17f38'))) +
      `<circle cx="50" cy="50" r="18" fill="none" stroke="#ffd9a3" stroke-width="7"/>` +
      dot(50, 50, 6, Y),
  ],
  projects: [
    '#8fd0ff',
    '#1b4a8a',
    fill('M25 34h18l5 6h27v10H25z', '#f0b429') + box(25, 40, 50, 32, 4, Y) + box(25, 48, 50, 24, 4, '#ffe58a') + starAt(50, 60, 8, O),
  ],
  languages: [
    '#7fe0d0',
    '#105a6b',
    fill('M26 30h34a5 5 0 0 1 5 5v16a5 5 0 0 1-5 5H42l-9 9v-9h-7a5 5 0 0 1-5-5V35a5 5 0 0 1 5-5z', W) +
      line('M35 38l-5 5 5 5M50 38l5 5-5 5', K, 3) +
      fill('M69 46h5a4 4 0 0 1 4 4v13a4 4 0 0 1-4 4h-3v7l-8-7H51', Y),
  ],
  skills: [
    '#ffc07a',
    '#7a3a1b',
    turn(45, box(46, 34, 8, 44, 3, S) + fill('M38 20v12l6 6h12l6-6V20l-7 6h-10z', S)) +
      turn(-45, box(47, 22, 6, 28, 2, Y) + box(44, 48, 12, 28, 5, R)),
  ],
  mix: [
    '#ffd1ec',
    '#7a2a6b',
    fill('M50 25c17 0 27 11 27 23 0 9-7 11-14 11-6 0-8 3-6 7s-1 9-7 9c-15 0-27-11-27-25s12-25 27-25z', '#f6e7cf') +
      dot(38, 42, 5, R) +
      dot(52, 36, 5, Y) +
      dot(65, 44, 5, B) +
      dot(36, 57, 5, N),
  ],
  hours: ['#b6c4ff', '#2b3a86', clock(300, 60)],
  collector: ['#ffe08a', '#86540a', cup],
  badges: [
    '#c9b3ff',
    '#43208f',
    fill('M38 56l-7 24 11-5 6 8 5-24zM62 56l7 24-11-5-6 8-5-24z', R) +
      starAt(50, 44, 24, Y, 12, 0.82) +
      dot(50, 44, 15, W) +
      starAt(50, 45, 10, O),
  ],
  weekend: [
    '#ffc98a',
    '#b0386b',
    dot(50, 56, 20, '#ffe27a') +
      box(22, 62, 56, 14, 0, '#2a9bd0') +
      line('M60 66Q58 48 64 36', '#7a4a1f', 4.5) +
      many(5, (i) => turn(-100 + i * 45, fill('M64 36q8-8 16 0q-8-2-16 0z', N), 64, 36)),
  ],
  // times of day
  'hour-early': ['#ffd9a0', '#c0603a', halfSun(O)],
  'hour-lunch': [
    '#ffe2a8',
    '#9a5a1b',
    fill('M25 50H75a25 22 0 0 1-50 0z', R) +
      box(38, 70, 24, 6, 2, R) +
      line('M30 50q5-8 10 0t10 0 10 0 10 0', Y, 5) +
      line('M42 36q4-4 0-9M56 36q4-4 0-9', W, 3.5),
  ],
  'hour-golden': ['#ffb36b', '#7a1f4a', halfSun('#ff6b3a')],
  'hour-owl': [
    '#8f9dff',
    '#241a5e',
    fill('M28 30l10 6h24l10-6v28a22 18 0 0 1-44 0z', '#8a6a4a') +
      dot(40, 47, 10) +
      dot(60, 47, 10) +
      dot(40, 47, 5, K) +
      dot(60, 47, 5, K) +
      fill('M46 55h8l-4 8z', O),
  ],
  'hour-small': ['#7a86d8', '#14133f', crescent],
  'hour-exact': ['#8affc1', '#0b3a2a', box(22, 36, 56, 28, 6, '#05170f') + text('T', 18, '#6bff9e', 56)],
  // calendar
  day: ['#a8d0ff', '#234a9a', cal(text('T', 27, K, 68))],
};
const months: Record<string, Picture> = {
  0: ['#c9efff', '#2a6bb0', snow()],
  1: ['#ffc2d6', '#a3194f', heart('#ff4d6d')],
  2: [
    '#c8f0a0',
    '#2f6b1f',
    line('M50 76V46', '#2f8f3a', 5) + fill('M50 50C34 50 28 40 28 32C42 30 50 38 50 50zM50 44C50 32 60 24 72 26C72 38 62 46 50 44z', N),
  ],
  3: [
    '#b8d8ff',
    '#34589a',
    fill('M24 52a26 26 0 0 1 52 0q-6-5-13 0-6-5-13 0-6-5-13 0-7-5-13 0z', P) + line('M50 50v20a6 6 0 0 1-12 0', W, 4),
  ],
  4: ['#ffd9f0', '#8a3a86', flower('#ff8fc7')],
  5: ['#ffe89a', '#d0741b', sun()],
  6: [
    '#ffd2c2',
    '#b0485a',
    fill('M36 50h28L50 80z', '#e0a35a') + dot(50, 40, 15, '#ffb3d1') + dot(43, 35, 3, W) + dot(58, 44, 2, R) + dot(50, 25, 4, R),
  ],
  7: [
    '#a8f0ff',
    '#0f6b9a',
    fill('M20 66C28 40 44 30 60 38C70 43 70 54 60 54C56 54 54 51 56 48C46 46 40 56 44 66H80V74H20z', W) +
      fill('M20 74V68q8-6 15 0t15 0 15 0 15 0v6z', B),
  ],
  8: [
    '#d0e8b8',
    '#4a6b2a',
    fill('M50 36C42 29 32 28 24 30V68C32 66 42 67 50 73C58 67 68 66 76 68V30C68 28 58 29 50 36z', W) +
      line('M50 36v36', S, 3) +
      line('M31 40q7 0 12 3M31 50q7 0 12 3M69 40q-7 0-12 3M69 50q-7 0-12 3', B, 3),
  ],
  9: ['#ffcf8a', '#5a2a6b', pumpkin],
  10: [
    '#ffd0a0',
    '#8a3a10',
    fill('M50 22C70 32 74 54 52 70C28 58 28 36 50 22z', O) + line('M50 34v42M50 46l10-7M50 46l-9-6M50 58l10-7M50 58l-9-6', '#7a2a08', 3),
  ],
  11: [
    '#b8f0c8',
    '#8a1b2a',
    fill('M50 22L64 40H57L70 56H60L74 72H26L40 56H30L43 40H36z', '#2fae62') +
      box(46, 72, 8, 7, 1, '#7a4a1f') +
      starAt(50, 22, 7) +
      dot(44, 50, 3, R) +
      dot(58, 60, 3, Y) +
      dot(42, 66, 3, B),
  ],
};
const dates: Record<string, Picture> = {
  '01-01': ['#8f9dff', '#1a1450', firework(40, 42, 18, Y) + firework(64, 56, 15, '#ff8fc7') + dot(40, 42, 3) + dot(64, 56, 3)],
  '02-14': ['#ffc2d6', '#a3194f', heart() + turn(-25, line('M22 52H78', Y, 4) + fill('M76 46l10 6-10 6z', Y))],
  '02-29': [
    '#c8f7a0',
    '#2a6b2a',
    `<ellipse cx="50" cy="58" rx="24" ry="17" fill="${N}"/>` +
      dot(38, 40, 9, N) +
      dot(62, 40, 9, N) +
      dot(38, 39, 5) +
      dot(62, 39, 5) +
      dot(38, 39, 2.5, K) +
      dot(62, 39, 2.5, K) +
      line('M38 60q12 9 24 0', K, 3),
  ],
  '03-14': ['#a8e0ff', '#1b4a8a', text('π', 46, W, 64)],
  '04-01': [
    '#ffd1f0',
    '#6b1a86',
    fill('M50 22L70 70H30z', P) + line('M41 46l20 5M36 60l29 5', Y, 4) + dot(50, 22, 6, Y) + box(26, 68, 48, 7, 3.5, W),
  ],
  '04-21': [
    '#ffd9e8',
    '#8a2a5a',
    fill('M50 28C58 38 58 52 50 62C42 52 42 38 50 28z', '#ff8fc7') +
      fill('M30 38C42 40 50 50 50 64C38 64 28 54 30 38zM70 38C58 40 50 50 50 64C62 64 72 54 70 38z', '#ffb3d9') +
      fill('M24 60Q50 78 76 60Q66 76 50 76T24 60z', N),
  ],
  '04-22': [
    '#a8f0d0',
    '#123f6b',
    dot(50, 50, 25, B) + fill('M34 36q8-8 16-6 2 6-6 8 4 6-2 10-8-2-8-12zM54 46q12-4 18 2 0 12-10 20-8-4-6-12-6-4-2-10z', N),
  ],
  '05-04': [
    '#9ad8ff',
    '#10204a',
    turn(40, box(47, 20, 6, 38, 3, '#8affb8') + box(46, 58, 8, 20, 2, S)) +
      turn(-40, box(47, 20, 6, 38, 3, '#ff7a7a') + box(46, 58, 8, 20, 2, S)),
  ],
  '05-25': ['#c8d0ff', '#34306b', text('42', 34, W, 62)],
  '06-01': ['#ffd0a0', '#8a1b1b', starAt(50, 50, 26)],
  '07-17': ['#ffe89a', '#c07a10', dot(50, 50, 25, Y) + dot(41, 44, 4, K) + dot(59, 44, 4, K) + line('M37 56q13 14 26 0', K, 4)],
  '07-20': [
    '#b8c4e8',
    '#14183a',
    fill('M20 78a32 24 0 0 1 60 0z', '#d9dde8') +
      dot(38, 68, 4, '#b4bacb') +
      dot(62, 72, 5, '#b4bacb') +
      line('M50 60V28', W, 3) +
      fill('M50 28h20v13H50z', R),
  ],
  '08-17': ['#ffd0d0', '#7a1020', line('M30 24v54', S, 4) + fill('M32 27h42v17H32z', R) + fill('M32 44h42v17H32z', W)],
  '09-13': ['#9affc8', '#0b3a3a', text('256', 24, W, 58)],
  '09-19': [
    '#c8d0e0',
    '#20242f',
    fill('M28 46a22 22 0 0 1 44 0c0 8-4 12-8 14v8H36v-8c-4-2-8-6-8-14z', W) +
      dot(41, 46, 6, K) +
      dot(59, 46, 6, K) +
      fill('M47 56h6l-3-6z', K) +
      line('M44 63v5M50 63v5M56 63v5', K, 2),
  ],
  '10-02': [
    '#ffd9a0',
    '#5a2a10',
    many(4, (i) => turn(i * 90, `<ellipse cx="50" cy="36" rx="9" ry="14" fill="#f0b429"/>`)) +
      many(4, (i) => turn(45 + i * 90, dot(50, 30, 4, W))) +
      dot(50, 50, 7, '#8a3a10') +
      dot(50, 50, 3, Y),
  ],
  '10-21': ['#a8c8ff', '#1b1a4a', clock(305, 60) + move(38, 36, 0.5, bolt)],
  '10-31': ['#ffb35a', '#3a1450', pumpkin],
  '11-10': [
    '#ffb0a0',
    '#7a1020',
    fill('M50 24L74 32C75 56 66 68 50 77C34 68 25 56 26 32z', W) + fill('M50 24L74 32C75 56 66 68 50 77z', S) + starAt(50, 50, 14, R),
  ],
  '11-23': ['#ffe0a0', '#7a4a10', line('M50 50q4-6 8 0 2 10-10 10-14-2-12-16 4-16 20-14 18 4 16 22-4 20-24 18', W, 5)],
  '12-25': [
    '#b8f0c8',
    '#8a1020',
    box(28, 42, 44, 32, 4, R) +
      box(25, 36, 50, 11, 3, '#ff7a7a') +
      box(46, 36, 8, 38, 0, Y) +
      line('M50 35C40 20 32 32 50 35C68 32 60 20 50 35', Y, 4),
  ],
  '12-31': ['#8f9dff', '#14124a', clock(0, 355) + firework(72, 30, 12, Y)],
  friday: [
    '#b8a8ff',
    '#1a1430',
    fill('M30 34l4-12 12 8h8l12-8 4 12c4 8 4 20-2 28-8 10-28 10-36 0-6-8-6-20-2-28z', '#15131f') +
      dot(41, 48, 5.5, '#d8ff5a') +
      dot(59, 48, 5.5, '#d8ff5a') +
      box(40, 44, 2, 9, 1, K) +
      box(58, 44, 2, 9, 1, K) +
      fill('M47 56h6l-3 4z', '#ff9ab0') +
      line('M44 64q3 3 6 0q3 3 6 0', '#8a86a0', 2),
  ],
};
const langs = {
  TypeScript: tile('TS', '#3178c6'),
  JavaScript: tile('JS', '#f7df1e', K),
  YAML: tile('YML', '#cb3a3a', W, 17),
  Shell: box(25, 30, 50, 40, 6, '#1d2433') + line('M33 42l8 8-8 8M47 59h14', '#7dff9a', 4.5),
  CSS: tile('#', '#2965f1', W, 32),
  HTML: tile('&lt;/&gt;', '#e34f26', W, 20),
  SQL: many(
    3,
    (i) =>
      `<ellipse cx="50" cy="${64 - i * 11}" rx="21" ry="8" fill="${pick(['#f0b429', '#ffd84a', '#ffe99a'], i)}"/>` +
      (i < 2 ? box(29, 56 - i * 11 - 3, 42, 11, 0, ['#f0b429', '#ffd84a'][i]) : ''),
  ),
  Kotlin: fill('M30 28H72L50 50L72 72H30z', '#a97bff') + fill('M30 28H51L30 50z', '#ff8f5a') + fill('M30 72L50 50L72 72z', '#5aa9ff'),
  Swift:
    box(27, 27, 46, 46, 11, '#f05138') +
    fill(
      'M34 40Q46 54 58 60Q48 50 40 38Q54 52 62 56Q64 48 58 38Q72 50 69 62Q72 66 71 69Q67 65 62 67Q46 70 34 58Q44 62 50 61Q40 52 34 40z',
      W,
    ),
  Python:
    line('M50 28h-8a7 7 0 0 0-7 7v7h16M35 42h-3a7 7 0 0 0-7 8c0 6 2 9 7 9h4', '#5aa9ff', 7) +
    line('M50 72h8a7 7 0 0 0 7-7v-7H49M65 58h3a7 7 0 0 0 7-8c0-6-2-9-7-9h-4v5a7 7 0 0 1-7 6H47', Y, 7),
  JSON: text('{ }', 32, W, 61),
  Go: tile('Go', '#00add8'),
  Rust: tile('Rs', '#b7410e'),
  Java: tile('Jv', '#e76f00'),
  Markdown: tile('M↓', '#3b4252'),
  Ruby: tile('Rb', '#cc342d'),
};
type Lang = keyof typeof langs;
const langInk: Record<Lang, [light: string, dark: string]> = {
  TypeScript: ['#8fc0ff', '#123a75'],
  JavaScript: ['#fff2a0', '#6b5a08'],
  YAML: ['#ffb0b0', '#6b1414'],
  Shell: ['#a8b4c8', '#2a3550'],
  CSS: ['#9ab8ff', '#142a75'],
  HTML: ['#ffc0a0', '#75240d'],
  SQL: ['#a8d8ff', '#1f4a75'],
  Kotlin: ['#d8c0ff', '#2a1a5a'],
  Swift: ['#ffd0b8', '#5a1f14'],
  Python: ['#b8d8ff', '#1a2f5a'],
  JSON: ['#b8e8d0', '#1a4a4a'],
  Go: ['#b0f0ff', '#0a4a5f'],
  Rust: ['#f0c8a8', '#4a1a08'],
  Java: ['#b8d0ff', '#1f3a75'],
  Markdown: ['#d8e0f0', '#303a50'],
  Ruby: ['#ffb8b0', '#5a1010'],
};
const skills: Record<string, Picture> = {
  bugfix: [
    '#c8f0a0',
    '#2a5a1f',
    many(3, (i) => line(`M34 ${44 + i * 11}L24 ${40 + i * 13}M66 ${44 + i * 11}L76 ${40 + i * 13}`, K, 3.5)) +
      `<ellipse cx="50" cy="56" rx="17" ry="21" fill="${R}"/>` +
      dot(50, 34, 9, K) +
      line('M50 38v38', K, 3) +
      dot(42, 51, 3.5, K) +
      dot(58, 51, 3.5, K) +
      dot(42, 65, 3.5, K) +
      dot(58, 65, 3.5, K),
  ],
  security: [
    '#ffe08a',
    '#5a4a10',
    line('M38 48V38a12 12 0 0 1 24 0v10', S, 6) + box(30, 46, 40, 30, 6, Y) + dot(50, 58, 5, K) + box(48, 58, 4, 11, 2, K),
  ],
  tests: [
    '#a8f0ff',
    '#0f4a6b',
    fill('M43 26H57V44L70 70a5 5 0 0 1-4 7H34a5 5 0 0 1-4-7L43 44z', W) +
      fill('M37 60H63L68 70a3 3 0 0 1-3 4H35a3 3 0 0 1-3-4z', N) +
      line('M40 26H60', S, 5) +
      dot(46, 66, 3) +
      dot(55, 69, 2),
  ],
  conditions: [
    '#d0c0ff',
    '#3a2a8a',
    line('M50 78V58Q50 48 36 42L30 36M50 58Q50 48 64 42L70 36', W, 6) + fill('M24 40l0-14 14 4zM76 40l0-14-14 4z', Y),
  ],
  loops: ['#8ff0e0', '#0f5a5a', line('M30 46a21 21 0 0 1 38-6M70 54a21 21 0 0 1-38 6', W, 6) + fill('M74 28v16H58zM26 72V56h16z', Y)],
  functions: ['#ffc0e0', '#6b1a5a', `<g font-style="italic" font-family="Georgia,serif">${text('ƒ', 46, W, 64)}</g>`],
  errors: [
    '#ffd0a0',
    '#8a3a10',
    `<circle cx="50" cy="50" r="19" fill="none" stroke="${W}" stroke-width="13"/>` +
      many(4, (i) => turn(45 + i * 90, `<path d="M43 24.500a26 26 0 0 1 14 0l-3 13a13 13 0 0 0-8 0z" fill="${R}"/>`)),
  ],
  regex: ['#c0ffd8', '#14503a', text('.*', 44, W, 66)],
  api: ['#b0d0ff', '#1f3a7a', line('M50 80V64', S, 6) + fill('M34 44H66V52a16 16 0 0 1-32 0z', W) + line('M42 42V28M58 42V28', Y, 6)],
  async: [
    '#ffe0b0',
    '#6b3a14',
    fill('M34 26H66V30Q66 42 54 50Q66 58 66 70V74H34V70Q34 58 46 50Q34 42 34 30z', '#eaf6ff') +
      fill('M40 34H60Q58 42 50 47Q42 42 40 34zM38 71Q40 62 50 60Q60 62 62 71z', Y) +
      line('M31 26H69M31 74H69', O, 5),
  ],
  database: [
    '#b8c8ff',
    '#233a8a',
    many(
      3,
      (i) =>
        box(30, 34 + i * 13, 40, 11, 0, [S, '#b9c6e0', '#9fb0d0'][i]) +
        `<ellipse cx="50" cy="${34 + i * 13}" rx="20" ry="7" fill="${pick([W, S, '#c4cfe6'], i)}"/>`,
    ) +
      `<ellipse cx="50" cy="71" rx="20" ry="7" fill="#9fb0d0"/>` +
      dot(62, 42, 2, N) +
      dot(62, 55, 2, N),
  ],
  styling: [
    '#ffd0f0',
    '#6b1f7a',
    turn(40, box(46, 46, 8, 34, 4, '#a9713a') + box(44, 38, 12, 10, 2, S) + fill('M44 38H56C58 28 52 24 50 18C48 24 42 28 44 38z', R)),
  ],
  accessibility: [
    '#a8d8ff',
    '#0f4a9a',
    `<circle cx="50" cy="50" r="26" fill="none" stroke="${W}" stroke-width="3.5"/>` +
      dot(50, 35, 5) +
      line('M36 44q14 4 28 0M50 45v12M50 57l-7 13M50 57l7 13', W, 5),
  ],
  ci: ['#d0d8e8', '#3a4458', many(8, (i) => turn(i * 45, box(45, 23, 10, 14, 2, S))) + dot(50, 50, 20, S) + dot(50, 50, 9, '#3a4458')],
  refactor: [
    '#ffe8b0',
    '#6b5a1f',
    turn(30, box(47, 20, 6, 34, 3, '#a9713a') + fill('M38 54H62L68 78H32z', Y) + line('M42 60l-3 16M50 60v16M58 60l3 16', O, 2.5)) +
      starAt(28, 36, 7, W, 4, 0.3),
  ],
  types: [
    '#c8f0d0',
    '#1f5a4a',
    turn(-20, fill('M28 36H60L74 50L60 64H28z', W) + dot(62, 50, 4, '#1f5a4a') + line('M36 45h14M36 54h10', N, 4)),
  ],
  performance: ['#ffe0b0', '#6a3a00', fill('M56 22L32 54h16l-6 24 26-34H52z', Y)],
  concurrency: ['#d8c8ff', '#3a2a6a', many(3, (i) => line(`M28 ${36 + i * 14}h36`, W, 6) + fill(`M64 ${30 + i * 14}l10 6-10 6z`, Y))],
  recursion: [
    '#c0f0ff',
    '#104a5a',
    many(
      3,
      (i) =>
        `<rect x="${26 + i * 9}" y="${26 + i * 9}" width="${48 - i * 18}" height="${48 - i * 18}" rx="3" fill="none" stroke="${W}" stroke-width="5"/>`,
    ),
  ],
  parsing: ['#f0e0c0', '#5a4010', text('{ }', 40, W, 64)],
  validation: ['#c8ffc8', '#1a5a1a', box(28, 28, 44, 44, 8, W) + line('M37 51l9 9 17-20', N, 7)],
  auth: ['#ffe8c0', '#5a3a1a', dot(38, 50, 13, Y) + dot(38, 50, 5, '#5a3a1a') + line('M50 50h24M66 50v9M74 50v7', Y, 6)],
  i18n: [
    '#b8e8ff',
    '#0f3f6a',
    `<circle cx="50" cy="50" r="22" fill="none" stroke="${W}" stroke-width="5"/>` +
      line('M28 50h44M50 28c-12 12-12 32 0 44M50 28c12 12 12 32 0 44', W, 4),
  ],
  logging: ['#e0e0d0', '#3a3a2a', box(30, 24, 40, 52, 4, W) + many(4, (i) => line(`M38 ${36 + i * 9}h${i % 2 ? 16 : 24}`, K, 4))],
  git: ['#ffd0c0', '#6a2a10', line('M38 28v44M38 60c0-12 24-8 24-22', W, 5) + dot(38, 28, 6, O) + dot(38, 72, 6, O) + dot(62, 38, 6, O)],
  caching: ['#fff0b0', '#5a4a00', box(28, 44, 44, 30, 5, W) + fill('M54 22L42 44h9l-4 14 14-20h-9z', Y)],
  config: ['#d8e0e8', '#2a3442', [40, 60, 48].map((x, i) => line(`M28 ${34 + i * 16}h44`, S, 4) + dot(x, 34 + i * 16, 6, W)).join('')],
  files: ['#ffe8a8', '#5a4410', fill('M26 34h16l5 6h27v32H26z', Y)],
  dates: [
    '#ffd8d8',
    '#5a1a1a',
    box(28, 30, 44, 42, 5, W) + box(28, 30, 44, 11, 5, R) + many(6, (i) => dot(37 + (i % 3) * 13, 52 + Math.floor(i / 3) * 11, 3, K)),
  ],
  state: ['#c8f8e0', '#14503a', box(26, 38, 48, 24, 12, W) + dot(62, 50, 9, N)],
  algorithms: [
    '#e0d0ff',
    '#3a1f6a',
    box(40, 22, 20, 14, 3, W) + line('M50 36v10M50 46l-14 10M50 46l14 10', W, 4) + dot(36, 64, 8, Y) + dot(64, 64, 8, B),
  ],
  docs: ['#d0e8ff', '#1a3a6a', fill('M50 32c-8-6-18-6-24-4v40c6-2 16-2 24 4z', W) + fill('M50 32c8-6 18-6 24-4v40c-6-2-16-2-24 4z', S)],
};

/** The picture for each kind of medal, as [light colour, dark colour, drawing]. */
export const ART: Record<string, Picture> = {
  ...M,
  'hour-mid': [
    '#ffe8b8',
    '#8a5a1b',
    box(32, 40, 32, 26, 6, W) +
      line('M64 46h4a6 6 0 0 1 0 13h-4', W, 4.5) +
      line('M28 72H70', S, 4) +
      line('M42 33q4-4 0-9M54 33q4-4 0-9', W, 3.5),
  ],
  morning: ['#ffd9a0', '#b0503a', halfSun(O)],
  langday: ['#a8e0ff', '#3a2a8a', line('M28 40H66M28 60H66', W, 6) + fill('M62 30L76 40L62 50zM38 50L24 60L38 70z', Y)],
  hidden: ['#4a4470', '#14112a', text('?', 46, '#cfc6ff', 66)],
  secret: ['#d8b8ff', '#2a1060', fill('M22 50Q50 24 78 50Q50 76 22 50z', W) + dot(50, 50, 13, P) + dot(50, 50, 6, K) + dot(46, 46, 3, W)],
  ...Object.fromEntries(Object.entries(months).map(([k, v]) => [`month-${k}`, v])),
  'month-all': ['#ffe08a', '#5a3a8a', sun() + fill('M50 32a18 18 0 0 1 0 36z', '#cfd8ff')],
  ...Object.fromEntries(Object.entries(dates).map(([k, v]) => [k === 'friday' ? 'friday-13' : `date-${k}`, v])),
  ...Object.fromEntries(
    Object.entries(langInk).map(([k, [light, dark]]) => [`lang-${k}`, [light, dark, langs[k as Lang]] satisfies Picture]),
  ),
  // A scanned language outside the 16 (shyden-labs/hands-on#40): one generic code tile in neutral inks.
  'lang-code': ['#c8ccd6', '#2a2e38', tile('&lt;/&gt;', '#5a6070', W, 22)],
  ...Object.fromEntries(Object.entries(skills).map(([k, v]) => [`topic-${k}`, v])),
  platinum: [
    '#d8c8ff',
    '#1a1450',
    many(14, (i) => {
      const [x, y] = pt(12 + ((i * 7) % 16), i * 51);
      return dot(x, y, 1.6, W);
    }) +
      starAt(50, 50, 24, '#fff', 4, 0.3) +
      turn(45, starAt(50, 50, 15, '#bff3ff', 4, 0.3)),
  ],
};
Object.assign(ART, {
  'date-03-08': ['#ffd0f0', '#6b1a6b', flower('#ff8fd0')],
  'date-05-01': skills.ci,
  'date-10-28': [
    '#ffd0d0',
    '#7a1020',
    line('M30 24v54', S, 4) + fill('M32 27h42v17H32z', R) + fill('M32 44h42v17H32z', W) + starAt(53, 44, 10),
  ],
  'date-11-13': ['#ffc8d8', '#8a1f5a', heart('#ff7a9a') + starAt(50, 48, 11)],
  'date-06-08': months[7],
  'date-10-04': [
    '#ffe0b8',
    '#6b4014',
    dot(50, 60, 15, W) + dot(32, 46, 7.5, W) + dot(43, 34, 7.5, W) + dot(57, 34, 7.5, W) + dot(68, 46, 7.5, W),
  ],
  'date-12-09': skills.bugfix,
});
// The Mastery card and its ladders (shyden-labs/hands-on#38). The stage medals share one picture with the stage's number on it.
Object.assign(ART, {
  stage: ['#9fc3ff', '#1e3a8a', line('M24 76H76', S, 4) + tile('T', '#2f54c8', W, 26)],
  'mastery-clean': ['#b8f5d8', '#0f5a3e', fill('M20 72L43 33L53 50L61 40L80 72Z', W) + starAt(68, 30, 9)],
  'mastery-back': ['#ffd6a8', '#8a3a10', line('M50 74V38', W, 8) + fill('M34 44L50 24L66 44z', W) + line('M30 76H70', Y, 4)],
  'mastery-reclaim': ['#ffc8c8', '#7a1424', line('M36 78V24', W, 5) + fill('M38 26H70L62 38L70 50H38z', R)],
  'mastery-sprint': ['#ffe8a8', '#6b4a0a', cal(fill('M54 44L42 60H50L46 72L60 54H52Z', O))],
  'mastery-unshaken': [
    '#c8dcff',
    '#1a2f6b',
    fill('M50 22L74 30V50Q74 68 50 80Q26 68 26 50V30Z', W) + fill('M50 29L68 35V50Q68 63 50 73Q32 63 32 50V35Z', B) + text('10', 18, W, 57),
  ],
  perfect: ['#d0f8ff', '#0b4a5e', dot(50, 52, 24, W) + line('M38 52l8 8 16-17', N, 7) + starAt(72, 28, 8)],
  first: ['#e0d0ff', '#3a1a7a', tile('1st', '#7048e8', W, 20)],
} satisfies Record<string, Picture>);
// Time and season medals (shyden-labs/hands-on#39). The break medals share one picture with the days away on it.
Object.assign(ART, {
  weekrun: ['#ffd0a0', '#8a3a0a', cal(line('M33 56h34M33 64h34', N, 4) + line('M60 48l7 4-7 4', N, 3))],
  monthrun: ['#c8c8ff', '#2a2a7a', moon + starAt(26, 30, 6, W) + starAt(74, 28, 5, W)],
  nofreeze: ['#ffc890', '#8a2a0a', flame + dot(72, 30, 10, '#a8ecff') + line('M65 23l14 14', R, 4)],
  anniversary: [
    '#ffd8e8',
    '#7a1a4a',
    box(30, 50, 40, 24, 4, W) + box(36, 38, 28, 12, 3, '#ffb0d0') + line('M50 26v10', O, 3) + dot(50, 25, 3, Y),
  ],
  'season-dec': ['#d8ecff', '#1a3a6b', snow()],
  'season-mar': ['#d8ffd8', '#1a5a2a', flower('#ff9ad5')],
  'season-jun': ['#fff0a8', '#8a5a0a', sun()],
  'season-sep': ['#ffd8b0', '#7a3a0a', fill('M50 22Q74 40 64 66Q50 76 36 66Q26 40 50 22z', O) + line('M50 30V80', '#7a3a0a', 3)],
  'season-all': ['#e8e0ff', '#3a2a7a', many(4, (i) => turn(i * 90, dot(50, 30, 9, pick([B, N, Y, O], i)))) + dot(50, 50, 7, W)],
  break: ['#c8f0ff', '#14506b', line('M24 76H76', S, 4) + tile('T', '#1f7aa8', W, 22)],
} satisfies Record<string, Picture>);
// Play style (shyden-labs/hands-on#41): a lightning bolt for the top combo, and a bar rising past the old best line.
Object.assign(ART, {
  combo: ['#fff0a8', '#7a4a00', fill('M56 18L30 56h17l-5 26 28-40H52Z', Y) + line('M56 18L30 56h17l-5 26 28-40H52Z', O, 3)],
  // Projects at once (shyden-labs/hands-on#40): three folders in one day, and a week's calendar strip of them.
  projday: ['#d8e6ff', '#1d3a7a', box(18, 30, 26, 20, 4, B) + box(37, 44, 26, 20, 4, P) + box(56, 58, 26, 20, 4, N)],
  multiday: ['#d4f0e4', '#0e5a3a', box(18, 26, 30, 48, 5, B) + box(52, 26, 30, 48, 5, N) + line('M33 40v20M67 40v20', W, 4)],
  switches: ['#ffe0c8', '#7a2e0a', line('M22 38h50l-10-10M78 62H28l10 10', O, 6)],
  keptgoing: ['#e0f0ff', '#14406b', box(22, 54, 56, 22, 4, B) + many(5, (i) => box(26 + i * 10, 30, 6, 20, 2, i % 2 ? W : S))],
  solid: ['#f0e6d0', '#5c3c13', many(3, (r) => many(4 - r, (c) => box(20 + r * 8 + c * 16, 66 - r * 16, 14, 14, 2, [O, Y, R][r])))],
  projweek: [
    '#e6dcff',
    '#3a1d7a',
    box(16, 30, 68, 40, 6, W) + many(7, (i) => box(20 + i * 9, 40, 6, 6 + (i % 3) * 7, 2, [B, P, N][i % 3])),
  ],
  bests: [
    '#c8f5dc',
    '#0e5a36',
    box(26, 54, 12, 24, 3, S) + box(44, 44, 12, 34, 3, S) + box(62, 28, 12, 50, 3, N) + line('M22 42H80', R, 3) + starAt(68, 20, 7, Y),
  ],
} satisfies Record<string, Picture>);
// Hands-on modes (shyden-labs/hands-on#41): a bat and ball for taking turns, and a steering wheel for doing it all.
Object.assign(ART, {
  partialdays: ['#ffd9d0', '#7a2416', line('M34 70L22 82', N, 8) + dot(46, 50, 22, R) + dot(76, 28, 8, W)],
  fulldays: ['#d6e4ff', '#12306b', dot(50, 52, 28, N) + dot(50, 52, 20, W) + line('M30 52H70M50 52V72', N, 6) + dot(50, 52, 7, Y)],
} satisfies Record<string, Picture>);
// Surprises (shyden-labs/hands-on#42). The sun's turns: level with the horizon at an equinox, high or low at a solstice.
const sunAt = (y: number) => many(8, (i) => turn(i * 45, line(`M50 ${y - 18}V${y - 15}`, Y, 4), 50, y)) + dot(50, y, 10, Y);
const HORIZON = line('M20 56H80', W, 4);
Object.assign(ART, {
  marathon: [
    '#d9f5e6',
    '#0f4a33',
    line('M32 68C48 68 34 52 50 52S60 40 60 40', S, 7) + dot(32, 67, 5, N) + fill('M60 26L76 32L60 38Z', R) + line('M60 26V48', W, 4),
  ],
  metronome: [
    '#f3e3cf',
    '#54320f',
    fill('M38 22H62L74 80H26Z', O) + box(22, 76, 56, 7, 3, K) + line('M50 72L66 30', W, 4) + dot(61, 43, 6, Y),
  ],
  tiny: ['#e7dcff', '#3a1f78', fill('M32 26H68L82 44L50 80L18 44Z', B) + line('M18 44H82M32 26L42 44L50 80L58 44L68 26', W, 3)],
  onelang: [
    '#d6efff',
    '#0f3c5c',
    box(20, 26, 60, 40, 9, W) + fill('M34 64V80L50 64Z', W) + dot(34, 46, 5, R) + dot(50, 46, 5, N) + dot(66, 46, 5, P),
  ],
  'mode-auto': [
    '#dfe6f2',
    '#27344f',
    line('M50 30V20', W, 4) +
      dot(50, 18, 5, R) +
      box(26, 30, 48, 40, 10, S) +
      dot(40, 48, 6, K) +
      dot(60, 48, 6, K) +
      line('M40 61H60', K, 4),
  ],
  'mode-all': ['#ffe6f1', '#6b1740', dot(50, 34, 16, R) + dot(35, 60, 16, B) + dot(65, 60, 16, N)],
  round: ['#fff1c9', '#5f4300', dot(50, 50, 30, Y) + dot(50, 50, 22, O) + line('M50 38V62M38 50H62', W, 6)],
  palindrome: ['#e0f7f4', '#0d4a44', line('M50 20V80', W, 4) + fill('M42 30V70L18 50Z', B) + fill('M58 30V70L82 50Z', P)],
  'turn-mar': [
    '#e2f7d5',
    '#2a5416',
    sunAt(52) + box(18, 56, 64, 26, 0, '#2a5416') + HORIZON + line('M36 66Q40 60 44 66M56 66Q60 60 64 66', N, 4),
  ],
  'turn-jun': ['#cfeaff', '#0f4b80', sunAt(38) + box(18, 56, 64, 26, 0, '#0f4b80') + HORIZON],
  'turn-sep': [
    '#ffe2c7',
    '#6d3206',
    sunAt(52) +
      box(18, 56, 64, 26, 0, '#6d3206') +
      HORIZON +
      turn(-30, fill('M34 60Q44 62 40 72Q30 70 34 60Z', O), 38, 66) +
      turn(30, fill('M58 60Q68 62 64 72Q54 70 58 60Z', R), 62, 66),
  ],
  'turn-dec': [
    '#dfe3ff',
    '#1a2260',
    sunAt(62) + box(18, 56, 64, 26, 0, '#1a2260') + HORIZON + dot(34, 36, 3) + dot(64, 32, 3) + dot(48, 28, 2),
  ],
  'turn-all': [
    '#e9e4ff',
    '#2b1e66',
    dot(50, 50, 12, Y) +
      `<ellipse cx="50" cy="50" rx="32" ry="20" fill="none" stroke="${S}" stroke-width="3"/>` +
      dot(82, 50, 6, B) +
      dot(18, 50, 6, B) +
      dot(50, 30, 5, N) +
      dot(50, 70, 7, N),
  ],
  'lucky-sevens': [
    '#ffd9d6',
    '#7a1414',
    box(18, 30, 64, 40, 7, W) + many(3, (i) => line(`M${24 + i * 20} 40H${36 + i * 20}L${28 + i * 20} 60`, R, 5)),
  ],
} satisfies Record<string, Picture>);
// Projects side by side (shyden-labs/hands-on#55): one picture for each of the card's 15 one-off medals.
const ring = (x: number, r: number, c: string) => `<circle cx="${x}" cy="50" r="${r}" fill="none" stroke="${c}" stroke-width="5"/>`;
const plate = (x: number, c: string) => `<ellipse cx="${x}" cy="42" rx="6" ry="2.5" fill="${c}"/>`;
Object.assign(ART, {
  'together-quick': [
    '#d8e6ff',
    '#1d3a7a',
    box(16, 38, 22, 24, 4, B) + box(62, 38, 22, 24, 4, P) + fill('M54 28L42 52h8l-4 20 12-26h-8Z', Y),
  ],
  'together-shifts': ['#fff0c8', '#6b4a0a', dot(34, 50, 11, Y) + dot(66, 50, 11, S) + dot(71, 45, 9, '#fff0c8')],
  'together-back': [
    '#e0f0ff',
    '#14406b',
    box(16, 40, 18, 20, 4, B) + box(66, 40, 18, 20, 4, P) + line('M40 45h20l-6-6', K, 4) + line('M60 56H40l6 6', K, 4),
  ],
  'together-start': ['#d4f0e4', '#0e5a3a', box(18, 36, 28, 28, 4, B) + box(54, 36, 28, 28, 4, N) + starAt(32, 50, 8) + starAt(68, 50, 8)],
  'together-circle': [
    '#e6dcff',
    '#3a1d7a',
    line('M57 30Q74 40 72 58M62 70H38M28 58Q26 40 43 30', K, 3) + dot(50, 28, 7, B) + dot(30, 66, 7, P) + dot(70, 66, 7, N),
  ],
  'together-three': ['#ffe6f0', '#7a1d4a', ring(32, 11, B) + ring(50, 11, P) + ring(68, 11, N)],
  'together-fair': [
    '#f0e6d0',
    '#5c3c13',
    line('M50 28V70M28 34h44', K, 4) +
      line('M28 34l-8 18M28 34l8 18M72 34l-8 18M72 34l8 18', K, 2) +
      fill('M18 52h20a10 6 0 0 1-20 0Z', B) +
      fill('M62 52h20a10 6 0 0 1-20 0Z', P) +
      box(40, 70, 20, 5, 2, K),
  ],
  'together-sweep': ['#fff4d6', '#6b4a0a', line('M66 22L46 56', O, 5) + fill('M36 52l18 8-6 18-20-8Z', Y) + starAt(70, 64, 5, W, 4)],
  'together-home': ['#ffd9d6', '#7a1414', fill('M24 52L50 28l26 24Z', R) + box(32, 50, 36, 26, 2, W) + box(45, 60, 10, 16, 2, O)],
  'together-roll': [
    '#e0f0ff',
    '#14406b',
    box(30, 24, 40, 54, 4, W) +
      box(42, 20, 16, 8, 3, K) +
      many(3, (i) => line(`M36 ${42 + i * 12}l4 4 7-8`, N, 3) + box(52, 40 + i * 12, 12, 4, 2, S)),
  ],
  'together-tour': [
    '#ffe0c8',
    '#7a2e0a',
    fill('M50 22c-11 0-18 8-18 18 0 14 18 34 18 34s18-20 18-34c0-10-7-18-18-18Z', R) + dot(50, 40, 7, W),
  ],
  'together-month': ['#ffd9d6', '#7a1414', box(26, 28, 48, 46, 5, W) + box(26, 28, 48, 12, 5, R) + text('10', 22, K, 66)],
  'together-week': ['#d8e6ff', '#1d3a7a', many(7, (i) => box(19 + i * 9, 39, 6, 9, 2, B) + box(19 + i * 9, 52, 6, 9, 2, P))],
  'together-five': [
    '#e6dcff',
    '#3a1d7a',
    [B, P, N, Y, O].map((c, i) => line(`M${26 + i * 12} 72V44`, K, 2) + plate(26 + i * 12, c)).join(''),
  ],
  'together-year': ['#d4f0e4', '#0e5a3a', fill('M44 26h12l18 50H26Z', K) + many(4, (i) => box(48.5, 32 + i * 11, 3, 6, 1, Y))],
} satisfies Record<string, Picture>);
/** A day of the week by its letter, all or part of the week by how many days, and every day so many times by that number. */
function dayWord(tail: string): string {
  if (tail === 'all') return '7';
  if (tail === 'w5') return '5';
  return tail.startsWith('x') ? `×${tail.slice(1)}` : 'SMTWTFS'.charAt(Number(tail));
}
/** Which picture a medal uses, and the word on it where the picture has one. */
export function artOf(id: string): { key: string; word?: string } {
  if (ART[id]) return { key: id };
  if (id.startsWith('hidden-')) return { key: 'secret' };
  const key = id.replace(/-[^-]+$/, '');
  const tail = id.slice(key.length + 1);
  if (key === 'hour') return { key: 'hour-exact', word: `${tail.slice(0, 2)}:${tail.slice(2)}` };
  if (key === 'day') return { key: 'day', word: dayWord(tail) };
  if (key === 'stage') return { key, word: tail };
  if (key === 'break') return { key, word: `${tail}d` };
  if (key === 'month') return { key: 'month-all' };
  if (key.startsWith('lang-') && !ART[key]) return { key: 'lang-code' };
  return { key };
}
