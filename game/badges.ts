// The wearable badges: cosmic emblems, drawn here as SVG. Each unlocks with one achievement (`needs`).
import { FAMILIES, type Tone } from './badge-families.ts';
import { pick } from './pick.ts';

const rnd = (seed: number) => {
  let s = seed * 7919 + 13;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
};
const n1 = (x: number) => Math.round(x * 10) / 10;
const polar = (cx: number, cy: number, r: number, deg: number): [number, number] => [
  n1(cx + r * Math.cos((deg * Math.PI) / 180)),
  n1(cy + r * Math.sin((deg * Math.PI) / 180)),
];
const times = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('');
const star = (x: number, y: number, r: number, fill = '#fff') =>
  `<path d="M${x} ${n1(y - r)}Q${x} ${y} ${n1(x + r)} ${y}Q${x} ${y} ${x} ${n1(y + r)}Q${x} ${y} ${n1(x - r)} ${y}Q${x} ${y} ${x} ${n1(y - r)}Z" fill="${fill}"/>`;
let gid = 0;

type Colours = [bright: string, mid: string, deep: string];
interface Paint {
  r: () => number;
  a: string;
  b: string;
  /** A few letters for the scenes with a place for them. */
  mark: string;
}
type Scene = (paint: Paint) => string;
/** `needs` is the medal that unlocks it, and `rank` its frame. */
export interface Badge {
  id: string;
  name: string;
  says: string;
  needs: string;
  rank: number;
  svg: string;
}

const ball = (x: number, y: number, r: number, light: string, dark: string) => {
  const id = `g${gid++}`;
  return `<defs><radialGradient id="${id}" cx=".34" cy=".28" r=".8"><stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></radialGradient></defs><circle cx="${x}" cy="${y}" r="${r}" fill="url(#${id})"/>`;
};
const fade = (c1: string, c2: string, dir = 'x1="0" y1="0" x2="0" y2="1"', o2 = 1): [string, string] => {
  const id = `g${gid++}`;
  return [
    `<defs><linearGradient id="${id}" ${dir}><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}" stop-opacity="${o2}"/></linearGradient></defs>`,
    `url(#${id})`,
  ];
};
const glow = (x: number, y: number, r: number, c: string, o = 1) => {
  const id = `g${gid++}`;
  return `<defs><radialGradient id="${id}"><stop offset="0" stop-color="${c}" stop-opacity="${o}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient></defs><circle cx="${x}" cy="${y}" r="${r}" fill="url(#${id})"/>`;
};
const turn = (deg: number, inner: string, x = 100, y = 100) => `<g transform="rotate(${deg} ${x} ${y})">${inner}</g>`;

/** The crest round a scene. Rank 0 is a disc, 1 a hexagon, 2 a twelve-point star, 3 a rayed sun with a jewel. */
function emblem(rank: number, [bright, mid, deep]: Colours, seed: number, scene: Scene, mark = ''): string {
  gid = 0;
  const r = rnd(seed),
    [ring, ringFill] = fade(bright, mid, 'x1="0" y1="0" x2="1" y2="1"');
  const poly = (n: number, a: number, b = a, off = -90) =>
    Array.from({ length: n }, (_, i) => polar(100, 100, i % 2 ? b : a, off + (360 / n) * i).join(',')).join(' ');
  const frame = pick(
    [
      `<circle cx="100" cy="100" r="90" fill="${ringFill}"/>`,
      `<polygon points="${poly(6, 97)}" fill="${ringFill}" stroke="${ringFill}" stroke-width="5" stroke-linejoin="round"/>`,
      `<polygon points="${poly(24, 97, 84)}" fill="${ringFill}" stroke-linejoin="round"/>`,
      `<polygon points="${poly(48, 99, 80)}" fill="${ringFill}"/><circle cx="100" cy="100" r="86" fill="${deep}"/><circle cx="100" cy="100" r="83" fill="${ringFill}"/>`,
    ],
    rank,
  );
  let jewel = '';
  if (rank === 3)
    jewel = `<path d="M100 4l13 14-13 18-13-18z" fill="${bright}" stroke="#fff" stroke-width="2"/><path d="M100 4v32M87 18h26" stroke="#ffffffa0" stroke-width="1.5"/>`;
  if (rank === 2)
    jewel = times(4, (i) => {
      const [x, y] = polar(100, 100, 83, 45 + 90 * i);
      return `<circle cx="${x}" cy="${y}" r="4" fill="#fff"/>`;
    });
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><clipPath id="c"><circle cx="100" cy="100" r="74"/></clipPath><radialGradient id="s" cx=".5" cy=".4" r=".75"><stop offset="0" stop-color="`,
    deep,
    `"/><stop offset="1" stop-color="#03040b"/></radialGradient><filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="5"/></filter><linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>`,
    ring,
    frame,
    `<circle cx="100" cy="100" r="77" fill="#03040b"/><g clip-path="url(#c)"><rect width="200" height="200" fill="url(#s)"/>`,
    glow(62, 70, 62, mid, 0.42),
    glow(146, 136, 60, bright, 0.26),
    times(
      34,
      () =>
        `<circle cx="${n1(26 + r() * 148)}" cy="${n1(26 + r() * 148)}" r="${n1(0.5 + r() * 1.3)}" fill="#fff" opacity="${n1(0.35 + r() * 0.6)}"/>`,
    ),
    scene({ r, a: bright, b: mid, mark }),
    `<ellipse cx="100" cy="46" rx="58" ry="30" fill="url(#h)"/></g><circle cx="100" cy="100" r="75" fill="none" stroke="#ffffff66" stroke-width="1.5"/>`,
    jewel,
    `</svg>`,
  ].join('');
}

const ray = (a: number, from: number, to: number, w: number, fill: string) =>
  turn(a, `<path d="M${100 - w} ${100 - from}L100 ${100 - to}L${100 + w} ${100 - from}Z" fill="${fill}"/>`);
const hills = (c: string, y: number) =>
  `<path d="M20 ${y}L52 ${y - 24}L76 ${y - 4}L106 ${y - 38}L134 ${y - 8}L154 ${y - 22}L184 ${y + 6}V190H20Z" fill="${c}"/>`;

const letters = (mark: string, y: number, size: number) =>
  `<text x="100" y="${y}" font-family="system-ui,-apple-system,sans-serif" font-weight="800" font-size="${size}" text-anchor="middle" fill="#fff" stroke="#03040b" stroke-width="5" paint-order="stroke" stroke-linejoin="round">${mark}</text>`;

const SCENES = {
  // The many-projects cards (shyden-labs/hands-on#55): two stars in one orbit, a constellation of projects, and a convoy.
  binary: ({ a, b }: Paint) =>
    `${glow(100, 100, 74, b, 0.35)}${turn(-20, `<ellipse cx="100" cy="100" rx="64" ry="24" fill="none" stroke="${a}" stroke-width="3" opacity=".7"/>`)}${ball(64, 112, 24, '#fff', a)}${ball(136, 88, 20, '#fff', b)}${star(100, 100, 7)}`,
  constellation: ({ a, b }: Paint) => {
    const at: [number, number][] = [
      [50, 128],
      [76, 84],
      [104, 106],
      [132, 62],
      [152, 114],
    ];
    const path = at.map(([x, y]) => `${x} ${y}`).join('L');
    return `<path d="M${path}" fill="none" stroke="${a}" stroke-width="3" stroke-linejoin="round" opacity=".8"/>${at.map(([x, y], i) => glow(x, y, 18, b, 0.6) + star(x, y, i % 2 ? 9 : 12)).join('')}`;
  },
  convoy: ({ a, b }: Paint) =>
    (
      [
        [100, 70, 1],
        [64, 118, 0.8],
        [136, 118, 0.8],
      ] as [number, number, number][]
    )
      .map(
        ([x, y, k]) =>
          `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-6 18L-3 52H3L6 18Z" fill="${b}" opacity=".5"/><path d="M0 -24C11 -11 13 6 10 20H-10C-13 6 -11 -11 0 -24Z" fill="#eef2fb"/><circle cy="-2" r="5" fill="${a}"/><path d="M-10 8L-19 22H-9ZM10 8L19 22H9Z" fill="${a}"/></g>`,
      )
      .join(''),
  dawn: ({ a }: Paint) =>
    `${glow(100, 112, 70, a, 0.9)}${times(12, (i) => ray(i * 30, 24, 46, 3, '#ffffff66'))}${star(100, 100, 50, '#fff')}${star(100, 100, 30, a)}<circle cx="100" cy="226" r="84" fill="#060a18"/><circle cx="100" cy="226" r="84" fill="none" stroke="${a}" stroke-width="3"/>`,
  boomerang: ({ a, b }: Paint) => {
    const [d, f] = fade('#fff', b, 'x1="1" y1="0" x2="0" y2="1"', 0);
    return `${d}<path d="M146 66C96 30 34 70 44 148C54 108 84 82 140 82Z" fill="${f}"/><path d="M144 70C104 52 62 84 52 136C70 104 98 86 142 80Z" fill="${a}" opacity=".75"/>${glow(144, 74, 34, '#fff', 0.8)}${ball(144, 74, 15, '#fff', a)}${star(80, 140, 9)}${star(120, 128, 6)}`;
  },
  twins: ({ a, b }: Paint) =>
    `${glow(78, 84, 54, a, 0.9)}${ball(78, 84, 29, '#fffbe0', a)}${glow(128, 104, 42, b, 0.9)}${ball(128, 104, 20, '#ffe3da', b)}<path d="M20 148C60 124 90 150 124 138S176 142 190 132V190H20Z" fill="#2a0f24"/><path d="M20 162C70 146 108 168 190 150V190H20Z" fill="#14071a"/>`,
  rocket: ({ a, b }: Paint) => {
    const [d, f] = fade('#fff3b0', '#ff4d2e', undefined, 0);
    return turn(
      38,
      `${d}<path d="M90 130Q100 190 110 130Z" fill="${f}"/><path d="M84 132Q100 176 116 132Z" fill="${f}" opacity=".6"/><path d="M82 96L64 128L84 124ZM118 96L136 128L116 124Z" fill="${b}"/><path d="M100 42C122 62 122 106 116 130H84C78 106 78 62 100 42Z" fill="#f4f7ff"/><path d="M100 42C122 62 122 106 116 130H102Z" fill="#b9c6e4"/><path d="M100 42C108 50 113 58 116 68H84C87 58 92 50 100 42Z" fill="${b}"/><circle cx="100" cy="88" r="11" fill="${a}" stroke="#33415f" stroke-width="4"/>`,
    );
  },
  flare: ({ a, b }: Paint) =>
    [
      glow(100, 100, 78, b, 0.9),
      times(14, (i) =>
        turn(i * (360 / 14), `<path d="M88 66C86 48 104 46 98 ${i % 2 ? 28 : 38}C114 46 112 56 112 66Z" fill="${i % 2 ? a : b}"/>`),
      ),
      ball(100, 100, 37, '#fffbe0', '#ff8a1e'),
      `<path d="M78 92q12-8 22 0t24-4M76 110q14 8 26-2t22 4" fill="none" stroke="#fff3" stroke-width="5" stroke-linecap="round"/>`,
    ].join(''),
  ringed: ({ a, b }: Paint) =>
    turn(
      -20,
      `<path d="M28 100a72 20 0 0 1 144 0" fill="none" stroke="${a}" stroke-width="9" opacity=".85"/><path d="M44 100a56 14 0 0 1 112 0" fill="none" stroke="#fff" stroke-width="3" opacity=".6"/>${ball(100, 100, 40, '#fff0d0', b)}<path d="M62 88q38 10 76 0M60 104q40 12 80 0M66 120q34 8 68 0" fill="none" stroke="#0002" stroke-width="6"/><path d="M28 100a72 20 0 0 0 144 0" fill="none" stroke="${a}" stroke-width="9"/><path d="M44 100a56 14 0 0 0 112 0" fill="none" stroke="#fff" stroke-width="3" opacity=".8"/>`,
    ),
  frost: ({ a }: Paint) =>
    `${glow(100, 100, 74, a, 0.8)}${ball(100, 100, 46, '#fff', '#3a8fd8')}<path d="M62 92l20 8 8 18 22-6 12 14M96 56l6 22 20 6 4 20M70 128l18-10" fill="none" stroke="#eafaff" stroke-width="3" stroke-linejoin="round"/>${times(6, (i) => turn(i * 60, '<path d="M100 100V62M100 76l-9-9M100 76l9-9" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"/>'))}`,
  meteors: ({ a, b }: Paint) =>
    times(6, (i) => {
      const x = pick([70, 122, 150, 52, 104, 136], i),
        y = pick([78, 64, 104, 120, 118, 148], i),
        l = pick([46, 62, 44, 38, 60, 46], i),
        [d, f] = fade('#fff', a, 'x1="0" y1="1" x2="1" y2="0"', 0);
      return `${d}<path d="M${x - 5} ${y - 3}L${x + l} ${y - l}L${x + 3} ${y + 5}Z" fill="${f}"/>${ball(x, y, i % 2 ? 7 : 9, '#fff', i % 2 ? b : a)}`;
    }),
  observatory: ({ a }: Paint) =>
    `${star(146, 54, 22)}${glow(146, 54, 34, '#fff', 0.8)}<path d="M112 96L150 48L140 42L98 88Z" fill="${a}" opacity=".35"/>${hills('#101a3c', 160)}<path d="M60 118a38 38 0 0 1 76 0Z" fill="#e9eefb"/><path d="M98 80a38 38 0 0 1 38 38H98Z" fill="#aebbdc"/><path d="M104 82l12-8 10 16-14 10Z" fill="#0c1533"/><rect x="58" y="118" width="80" height="34" fill="#c9d3ec"/><rect x="98" y="118" width="40" height="34" fill="#93a2c8"/><rect x="88" y="130" width="18" height="22" rx="9" fill="#1b274f"/><path d="M20 152H184V190H20Z" fill="#070c20"/>`,
  astronaut: ({ a, b }: Paint) => {
    const [d, f] = fade('#12204e', b, 'x1="0" y1="0" x2="1" y2="1"');
    return `<path d="M40 190C42 144 70 136 100 136S158 144 160 190Z" fill="#dfe6f5"/><path d="M100 136C130 136 158 144 160 190H100Z" fill="#b5c1dc"/>${ball(100, 92, 48, '#fff', '#b9c6e2')}${d}<rect x="66" y="66" width="68" height="52" rx="26" fill="${f}" stroke="#7f8fb5" stroke-width="5"/>${star(86, 84, 9)}${star(112, 98, 6, a)}<path d="M76 78q10-10 28-8" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".7"/><circle cx="52" cy="94" r="9" fill="${a}"/><circle cx="148" cy="94" r="9" fill="${a}"/>`;
  },
  orrery: ({ a, b }: Paint) =>
    [
      (
        [
          [66, 22, 0],
          [54, 18, 60],
          [42, 14, 120],
        ] as [number, number, number][]
      )
        .map(([x, y, t], i) =>
          turn(
            t,
            `<ellipse cx="100" cy="100" rx="${x}" ry="${y}" fill="none" stroke="${a}" stroke-width="3"/>${ball(100 + x, 100, 8 - i, '#fff', pick([b, '#5ad1ff', '#ff8fb8'], i))}`,
          ),
        )
        .join(''),
      times(8, (i) => ray(i * 45, 18, 28, 4, a)),
      ball(100, 100, 19, '#fff6c8', '#e08a1e'),
    ].join(''),
  satellite: ({ a, b }: Paint) =>
    [
      [26, 40, 54]
        .map(
          (x) =>
            `<path d="M${100 - x} ${100 + 4}a${x} ${x} 0 0 0 ${x - 4} ${x - 4}" transform="translate(-8 8)" fill="none" stroke="${a}" stroke-width="5" stroke-linecap="round" opacity="${1 - x / 80}"/>`,
        )
        .join(''),
      turn(
        -40,
        `<rect x="36" y="80" width="46" height="34" rx="3" fill="${b}"/><rect x="118" y="80" width="46" height="34" rx="3" fill="${b}"/><path d="M51 80v34M67 80v34M36 97h46M133 80v34M149 80v34M118 97h46" stroke="#fff6" stroke-width="2"/><rect x="82" y="74" width="36" height="46" rx="6" fill="#eef2fb"/><rect x="100" y="74" width="18" height="46" rx="6" fill="#b7c2dd"/><path d="M84 128a16 16 0 0 0 32 0Z" fill="${a}"/><path d="M100 128v14" stroke="#fff" stroke-width="3"/>`,
      ),
    ].join(''),
  shield: ({ a, b }: Paint) => {
    const [d, f] = fade(a, b);
    return `${glow(100, 100, 70, a, 0.7)}${d}<path d="M100 44L146 60C148 104 132 138 100 158C68 138 52 104 54 60Z" fill="${f}" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><path d="M100 44L146 60C148 104 132 138 100 158Z" fill="#0003"/>${star(100, 98, 36)}${star(100, 98, 14, '#ffe9a0')}`;
  },
  aurora: ({ a, b }: Paint) => {
    const curtain = (x: number, c: string, h: number) => {
      const [d, f] = fade(c, c, 'x1="0" y1="1" x2="0" y2="0"', 0);
      return `${d}<path d="M${x} 150C${x - 16} 120 ${x + 18} 96 ${x} ${h}L${x + 30} ${h - 8}C${x + 46} 92 ${x + 12} 116 ${x + 32} 150Z" fill="${f}"/>`;
    };
    return `${curtain(34, a, 40)}${curtain(66, '#5aa9ff', 28)}${curtain(98, b, 36)}${curtain(130, a, 44)}${hills('#0d1733', 160)}<path d="M106 122l-12 14 8-2 6 6 6-6 8 2z" fill="#fff"/>${hills('#050a18', 178)}`;
  },
  compass: ({ a, b }: Paint) =>
    [
      `<circle cx="100" cy="100" r="58" fill="#0006" stroke="`,
      a,
      `" stroke-width="4"/>`,
      times(24, (i) => turn(i * 15, `<path d="M100 46v${i % 6 ? 5 : 10}" stroke="#fff" stroke-width="2"/>`)),
      times(4, (i) => turn(45 + i * 90, `<path d="M100 62L107 93L100 100Z" fill="${b}"/><path d="M100 62L93 93L100 100Z" fill="#fff9"/>`)),
      times(4, (i) =>
        turn(i * 90, `<path d="M100 40L110 90L100 100Z" fill="${i ? a : '#ff5a5a'}"/><path d="M100 40L90 90L100 100Z" fill="#fff"/>`),
      ),
      `<circle cx="100" cy="100" r="7" fill="#fff"/>`,
    ].join(''),
  visitor: ({ a, b }: Paint) => {
    const [d, f] = fade(a, a, undefined, 0);
    return [
      d,
      `<path d="M80 104L50 184H150L120 104Z" fill="`,
      f,
      `" opacity=".8"/><path d="M70 88a30 30 0 0 1 60 0Z" fill="#bff6ff" opacity=".85"/><path d="M78 82a22 20 0 0 1 16-16" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round"/><ellipse cx="100" cy="94" rx="58" ry="17" fill="#dbe3f5"/><path d="M42 94a58 17 0 0 0 116 0Z" fill="`,
      b,
      `"/>`,
      times(5, (i) => `<circle cx="${60 + i * 20}" cy="${pick([99, 104, 106, 104, 99], i)}" r="4.500" fill="#fff6a8"/>`),
      `<path d="M92 160l4-16 4 8 4-8 4 16z" fill="#0a1020"/>`,
    ].join('');
  },
  wormhole: ({ a, b }: Paint) =>
    [
      times(9, (i) => {
        const k = 70 - i * 7.5;
        return turn(
          -25 + i * 6,
          `<ellipse cx="${100 + i * 1.6}" cy="${100 + i}" rx="${k}" ry="${n1(k * 0.8)}" fill="none" stroke="${i % 2 ? a : b}" stroke-width="${n1(6 - i * 0.45)}" opacity="${n1(0.35 + i * 0.07)}"/>`,
        );
      }),
      glow(114, 108, 22, '#fff'),
      star(114, 108, 16),
    ].join(''),
  eclipse: ({ a, b }: Paint) =>
    [
      glow(100, 100, 74, b, 0.9),
      times(28, (i) => ray(i * (360 / 28), 38, 52 + ((i * 37) % 20), 3, i % 2 ? '#fff9' : `${a}aa`)),
      `<circle cx="100" cy="100" r="41" fill="#fff"/><circle cx="100" cy="100" r="39" fill="#020208"/>`,
      glow(128, 72, 26, '#fff'),
      star(128, 72, 26),
    ].join(''),
  galaxy: ({ r, a, b }: Paint) =>
    turn(
      -24,
      [
        `<g transform="translate(100 100) scale(1 .62) translate(-100 -100)">`,
        glow(100, 100, 74, b, 0.8),
        times(2, (k) =>
          times(80, (i) => {
            const [x, y] = polar(100, 100, 8 + i * 0.8 + r() * 6, i * 5.2 + k * 180 + r() * 14);
            return `<circle cx="${x}" cy="${y}" r="${n1(1 + r() * 2.6)}" fill="${pick(['#fff', a, b, '#ffd9f2'], Math.floor(r() * 4))}" opacity="${n1(0.95 - i * 0.006)}"/>`;
          }),
        ),
        `</g>`,
        glow(100, 100, 30, '#fff6da'),
      ].join(''),
    ),
  starburst: ({ r, a, b }: Paint) =>
    [
      glow(100, 100, 76, b),
      times(30, (i) => ray(i * 12 + r() * 6, 8, 34 + r() * 42, 2.6, pick(['#fff', a, b], i % 3))),
      glow(100, 100, 36, '#fff'),
      star(100, 100, 44),
      times(14, () => {
        const [x, y] = polar(100, 100, 40 + r() * 28, r() * 360);
        return `<circle cx="${x}" cy="${y}" r="${n1(1.5 + r() * 2.5)}" fill="${a}"/>`;
      }),
    ].join(''),
  phoenix: ({ a, b }: Paint) => {
    const [d, f] = fade('#fff2a8', b),
      wing = `<path d="M100 92C84 66 60 52 34 54C42 62 46 68 48 76C42 76 38 76 34 78C44 84 50 90 54 98C50 99 46 101 43 104C60 110 80 112 94 122Z" fill="${f}"/><path d="M96 100C82 82 66 74 50 70M94 110C80 98 68 94 56 92" stroke="#fff8" stroke-width="2" fill="none"/>`;
    return `${glow(100, 100, 74, b, 0.9)}${d}${wing}<g transform="matrix(-1 0 0 1 200 0)">${wing}</g><path d="M100 110C88 130 92 146 80 166C92 160 96 156 100 170C104 156 108 160 120 166C108 146 112 130 100 110Z" fill="${f}"/><path d="M100 60C110 66 112 78 110 92C112 108 106 120 100 130C94 120 88 108 90 92C88 78 90 66 100 60Z" fill="#fff6c9"/><path d="M100 60l-5 10h10z" fill="#ff8a1e"/><path d="M100 60C98 50 92 46 88 44M100 60C102 50 108 46 112 44M100 58V40" stroke="${a}" stroke-width="3" stroke-linecap="round" fill="none"/>${(
      [
        [34, 54],
        [34, 78],
        [166, 54],
        [166, 78],
        [80, 166],
        [120, 166],
      ] as [number, number][]
    )
      .map(([x, y]) => star(x, y, 7))
      .join('')}`;
  },
  blackhole: ({ a, b }: Paint) => {
    const [d, f] = fade('#fff4c8', b, 'x1="0" y1="0" x2="1" y2="0"', 0.5);
    return turn(
      -14,
      `${glow(100, 100, 78, b, 0.8)}${d}<path d="M52 100a48 46 0 0 1 96 0" fill="none" stroke="${f}" stroke-width="13"/><ellipse cx="100" cy="102" rx="74" ry="17" fill="none" stroke="${f}" stroke-width="12"/><circle cx="100" cy="100" r="37" fill="#000"/><circle cx="100" cy="100" r="38" fill="none" stroke="#fff2c0" stroke-width="2.500"/><path d="M27 104a74 17 0 0 0 146 0" fill="none" stroke="${a}" stroke-width="12"/><path d="M34 108a68 13 0 0 0 132 0" fill="none" stroke="#fff8e0" stroke-width="4"/>`,
    );
  },
  dragon: ({ a, b }: Paint) => {
    const [d, f] = fade(a, b, 'x1="0" y1="0" x2="1" y2="1"'),
      path = 'M70 58C118 40 150 66 128 92C108 114 58 100 58 128C58 152 104 156 142 134';
    return `${glow(100, 100, 74, b, 0.7)}${d}<path d="${path}" fill="none" stroke="${f}" stroke-width="19" stroke-linecap="round"/><path d="${path}" fill="none" stroke="#fff5" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 9"/><path d="M142 134l26-10-8 18 10 12z" fill="${b}"/><path d="M104 46l8-14 4 16zM130 58l16-8-6 18zM132 84l18 4-16 12z" fill="${a}"/><path d="M86 48C76 38 60 40 54 50L32 58C26 62 27 69 34 70L52 70L36 76C40 82 56 84 66 80C78 80 88 72 88 62Z" fill="${a}"/><path d="M34 60l4 3" stroke="#05261a" stroke-width="3" stroke-linecap="round"/><path d="M42 70l3 6 4-6M50 70l3 6 4-6" fill="#fff"/><path d="M74 44C72 32 80 26 90 24C86 32 86 38 88 46Z" fill="#fff"/><circle cx="62" cy="60" r="4.500" fill="#fff"/><circle cx="61" cy="60" r="2.200" fill="#200"/>${(
      [
        [70, 58],
        [124, 60],
        [128, 92],
        [80, 108],
        [60, 136],
        [104, 148],
        [142, 134],
      ] as [number, number][]
    )
      .map(([x, y]) => star(x, y, 8))
      .join('')}`;
  },
  infinity: ({ a, b }: Paint) => {
    const [d, f] = fade(a, b, 'x1="0" y1="0" x2="1" y2="0"'),
      path = 'M100 100C82 70 38 68 38 100S82 130 100 100S162 68 162 100S118 130 100 100Z';
    return `${glow(66, 100, 46, a, 0.7)}${glow(134, 100, 46, b, 0.7)}${d}<path d="${path}" fill="none" stroke="${f}" stroke-width="20" filter="url(#b)"/><path d="${path}" fill="none" stroke="${f}" stroke-width="14"/><path d="${path}" fill="none" stroke="#fff" stroke-width="3" opacity=".85"/>${star(62, 78, 16)}${star(140, 120, 14)}${star(100, 60, 9)}${star(100, 142, 9)}`;
  },
  crown: ({ a }: Paint) => {
    const [d, f] = fade('#fff6c2', '#e0971a');
    return [
      glow(100, 100, 74, a, 0.8),
      times(16, (i) => ray(i * 22.5, 44, 72, 3, '#ffffff30')),
      d,
      `<path d="M46 76L72 104L100 54L128 104L154 76L144 138H56Z" fill="`,
      f,
      `" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="M100 54L128 104L154 76L144 138H100Z" fill="#b065001f"/><rect x="54" y="138" width="92" height="14" rx="5" fill="`,
      f,
      `"/>`,
      (
        [
          [46, 72],
          [100, 48],
          [154, 72],
        ] as [number, number][]
      )
        .map(([x, y]) => `${glow(x, y, 20, '#fff', 0.9)}${star(x, y, 15)}`)
        .join(''),
      ball(100, 114, 10, '#ffd0ea', '#d6246e'),
      ball(74, 122, 6, '#c8f0ff', '#1b7fd6'),
      ball(126, 122, 6, '#c8f0ff', '#1b7fd6'),
    ].join('');
  },
  bigbang: ({ r, a, b }: Paint) =>
    [
      times(
        4,
        (i) =>
          `<circle cx="100" cy="100" r="${66 - i * 14}" fill="none" stroke="${pick([b, a, '#ff9ad5', '#fff'], i)}" stroke-width="${3 + i * 2}" opacity="${n1(0.35 + i * 0.18)}"/>`,
      ),
      times(110, () => {
        const t = r(),
          [x, y] = polar(100, 100, 12 + t * 62, r() * 360);
        return `<circle cx="${x}" cy="${y}" r="${n1(0.8 + r() * 3)}" fill="${pick(['#fff', a, b, '#ff9ad5', '#7ef0ff'], Math.floor(r() * 5))}" opacity="${n1(1 - t * 0.5)}"/>`;
      }),
      times(12, (i) => ray(i * 30 + 8, 10, 60, 3, '#fff6')),
      glow(100, 100, 34, '#fff'),
      star(100, 100, 30),
    ].join(''),
  alien: ({ a }: Paint) => {
    const [d, f] = fade('#d6ffb0', '#3fae5a');
    return `${glow(100, 100, 72, a, 0.8)}<path d="M72 60L58 36M128 60L142 36" stroke="#8fe08a" stroke-width="5" stroke-linecap="round"/><circle cx="57" cy="34" r="8" fill="#fff2a8"/><circle cx="143" cy="34" r="8" fill="#fff2a8"/>${d}<path d="M100 46C138 46 152 78 146 104C140 134 118 156 100 158C82 156 60 134 54 104C48 78 62 46 100 46Z" fill="${f}"/><path d="M62 90C76 84 92 98 92 116C76 120 62 108 62 90ZM138 90C124 84 108 98 108 116C124 120 138 108 138 90Z" fill="#0a1a24"/><circle cx="73" cy="98" r="5" fill="#fff"/><circle cx="121" cy="98" r="5" fill="#fff"/><path d="M88 136q12 9 24 0" stroke="#1c5a32" stroke-width="4" stroke-linecap="round" fill="none"/>`;
  },
  lantern: ({ a }: Paint) => {
    const [d, f] = fade('#ffe9a6', '#ff9d2e');
    return `${glow(100, 106, 72, a)}<path d="M82 52a18 18 0 0 1 36 0" fill="none" stroke="#dfe6f5" stroke-width="5"/><path d="M76 66L84 50H116L124 66Z" fill="#dfe6f5"/><path d="M100 50H116L124 66H100Z" fill="#aebbdc"/>${d}<path d="M76 68H124L132 134H68Z" fill="${f}" opacity=".5"/><path d="M76 68L68 134M100 68V80M124 68L132 134" stroke="#dfe6f5" stroke-width="4"/><path d="M64 134H136L130 152H70Z" fill="#dfe6f5"/><path d="M100 134H136L130 152H100Z" fill="#aebbdc"/>${star(100, 104, 28)}${star(100, 104, 14, '#fff3c4')}`;
  },
  tree: ({ r, a, b }: Paint) => {
    const [d, f] = fade('#ffe0a0', '#8a5a2a');
    return [
      glow(100, 78, 76, a, 0.9),
      d,
      `<path d="M94 166C98 140 96 124 84 108L92 110C86 98 76 90 66 86L88 94C88 82 84 72 78 62L98 92C100 78 104 68 112 58C110 72 108 82 110 96L132 82C122 94 112 102 108 114L120 108C106 124 104 142 108 166C116 170 126 172 134 178H66C74 172 86 170 94 166Z" fill="`,
      f,
      `"/>`,
      times(60, () => {
        const [x, y] = polar(100, 78, 14 + r() * 44, r() * 360);
        return `<circle cx="${x}" cy="${n1(y * 0.9 + 6)}" r="${n1(1.5 + r() * 3.4)}" fill="${pick([a, b, '#fff', '#9dffb0'], Math.floor(r() * 4))}" opacity="${n1(0.6 + r() * 0.4)}"/>`;
      }),
      star(100, 34, 13),
      star(58, 68, 9),
      star(144, 64, 10),
      `<path d="M26 176Q100 152 174 176V200H26Z" fill="#081a14"/>`,
    ].join('');
  },
  heart: ({ a, b }: Paint) => {
    const [d, f] = fade(a, b, 'x1="0" y1="0" x2="1" y2="1"');
    return `${glow(100, 100, 78, b)}${times(18, (i) => ray(i * 20, 50, 72, 2.5, '#ffffff40'))}${d}<path d="M100 152C62 124 44 102 50 78C56 54 86 50 100 74C114 50 144 54 150 78C156 102 138 124 100 152Z" fill="${f}" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="M50 78L80 92L100 74L120 92L150 78M80 92L100 152L120 92M80 92H120" fill="none" stroke="#fff8" stroke-width="2.500" stroke-linejoin="round"/><path d="M100 74L120 92L100 152Z" fill="#0002"/><path d="M60 72q8-10 20-6" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none"/>${star(130, 62, 14)}${star(64, 128, 9)}`;
  },
  gate: ({ a, b }: Paint) => {
    const [d, f] = fade('#eef3ff', '#7f8fc0');
    return [
      glow(100, 92, 70, a),
      `<circle cx="100" cy="92" r="46" fill="`,
      b,
      `"/>`,
      times(
        6,
        (i) =>
          `<ellipse cx="100" cy="92" rx="${44 - i * 7}" ry="${40 - i * 6}" fill="none" stroke="${i % 2 ? '#fff' : a}" stroke-width="3" opacity="${n1(0.3 + i * 0.12)}" transform="rotate(${i * 28} 100 92)"/>`,
      ),
      glow(100, 92, 20, '#fff'),
      d,
      `<circle cx="100" cy="92" r="50" fill="none" stroke="`,
      f,
      `" stroke-width="11"/>`,
      times(9, (i) => turn(i * 40, `<path d="M92 34H108L104 46H96Z" fill="${a}" stroke="#fff" stroke-width="1.500"/>`, 100, 92)),
      `<path d="M58 142H142L154 156H46Z" fill="#cdd7f2"/><path d="M46 156H154L166 174H34Z" fill="#8f9dca"/><path d="M34 174H166V200H34Z" fill="#5a679a"/>`,
    ].join('');
  },
  moons: ({ a }: Paint) =>
    [
      (
        [
          [40, 82, 1],
          [64, 58, 2],
          [136, 58, 3],
          [160, 82, 4],
        ] as [number, number, number][]
      )
        .map(
          ([x, y, k]) =>
            `${ball(x, y, 12, '#fff', '#9aa8cc')}<circle cx="${x + pick([10, 6, -6, -10], k - 1)}" cy="${y}" r="12" fill="#070a1a"/>`,
        )
        .join(''),
      glow(100, 112, 60, a, 0.8),
      ball(100, 112, 40, '#fffdf0', '#c9cfe4'),
      (
        [
          [86, 98, 8],
          [114, 120, 10],
          [92, 130, 5],
          [112, 92, 4],
        ] as [number, number, number][]
      )
        .map(([x, y, k]) => `<circle cx="${x}" cy="${y}" r="${k}" fill="#0f1a3a22"/>`)
        .join(''),
      star(100, 46, 10),
    ].join(''),
  // The families past the first 32 (shyden-labs/hands-on#43).
  world: ({ a, b, mark }: Paint) =>
    [
      glow(100, 100, 72, a, 0.8),
      ball(100, 100, 50, a, b),
      `<path d="M54 82q46 14 92 0M51 106q49 16 98 0M62 130q38 10 76 0" fill="none" stroke="#ffffff55" stroke-width="3"/>`,
      `<ellipse cx="100" cy="100" rx="70" ry="15" fill="none" stroke="#fff" stroke-width="3" opacity=".7" transform="rotate(-16 100 100)" stroke-dasharray="72 76 400"/>`,
      ball(158, 62, 9, '#fff', '#9aa8cc'),
      letters(mark, 112, mark.length > 3 ? 28 : 34),
    ].join(''),
  station: ({ r, a, b, mark }: Paint) => {
    const panels = 2 + Math.floor(r() * 3);
    const wing = times(
      panels,
      (i) =>
        `<rect x="${136 + i * 15}" y="82" width="13" height="36" rx="2" fill="${b}" stroke="#fff" stroke-width="1.5"/><path d="M${136 + i * 15} 100h13" stroke="#ffffff88"/>`,
    );
    return [
      glow(100, 100, 70, a, 0.7),
      `<circle cx="60" cy="178" r="46" fill="${b}" opacity=".55"/>`,
      turn(
        Math.round(r() * 30) - 15,
        `<path d="M30 100H170" stroke="#cdd7f2" stroke-width="5"/>${wing}${turn(180, wing)}<path d="M100 66V44" stroke="#cdd7f2" stroke-width="4"/><circle cx="100" cy="42" r="6" fill="${a}"/><circle cx="100" cy="100" r="36" fill="#e9eefc"/><circle cx="100" cy="100" r="29" fill="#131c3f"/>`,
      ),
      letters(mark, 109, 25),
    ].join('');
  },
  road: ({ a, b }: Paint) =>
    `${glow(100, 84, 62, a, 0.9)}${ball(100, 80, 24, '#fffbe0', a)}<path d="M20 104H180V190H20Z" fill="${b}"/><path d="M20 104H180V190H20Z" fill="#070a1a99"/><path d="M94 104H106L150 190H50Z" fill="#1b2338"/><path d="M100 108V116M100 122V134M100 142V160M100 168V190" stroke="#fff" stroke-width="4"/><path d="M94 104L50 190M106 104L150 190" stroke="${a}" stroke-width="3"/>`,
  pulse: ({ a, b }: Paint) => {
    const beams = turn(28, `<path d="M100 100L82 20H118ZM100 100L82 180H118Z" fill="${a}" opacity=".55"/>`);
    const rings = times(
      3,
      (i) => `<circle cx="100" cy="100" r="${34 + i * 15}" fill="none" stroke="${b}" stroke-width="3" opacity="${n1(0.9 - i * 0.25)}"/>`,
    );
    return `${beams}${rings}${glow(100, 100, 44, '#fff', 0.9)}${ball(100, 100, 20, '#fff', a)}`;
  },
  gem: ({ a, b }: Paint) =>
    `${glow(100, 102, 70, a, 0.9)}<path d="M66 66H134L158 94L100 158L42 94Z" fill="${b}"/><path d="M66 66H134L120 94H80Z" fill="#fff" opacity=".75"/><path d="M80 94H120L100 158Z" fill="${a}"/><path d="M66 66L80 94H42ZM134 66L120 94H158Z" fill="${a}" opacity=".7"/><path d="M42 94H158M66 66L80 94L100 158L120 94L134 66" fill="none" stroke="#fff" stroke-width="2"/>${star(142, 60, 14)}${star(58, 130, 8)}`,
  camp: ({ a, b }: Paint) =>
    `${ball(138, 62, 14, '#fff', '#c9cfe4')}${star(66, 54, 8)}${star(96, 42, 5)}${hills('#0d1533', 128)}<path d="M20 140H180V190H20Z" fill="#060a18"/><path d="M100 78L148 148H52Z" fill="${b}"/><path d="M100 78L118 148H82Z" fill="${a}"/><path d="M100 78V70M100 78L92 68M100 78L108 68" stroke="#fff" stroke-width="3"/>${glow(100, 146, 30, a, 0.8)}`,
  chain: ({ a }: Paint) => {
    const dots: [number, number][] = [
      [46, 122],
      [70, 84],
      [104, 100],
      [126, 62],
      [156, 84],
      [138, 128],
      [96, 146],
    ];
    const path = dots.map(([x, y]) => `${x} ${y}`).join('L');
    const stars = dots.map(([x, y], i) => glow(x, y, 16, a, 0.9) + star(x, y, i % 2 ? 13 : 9)).join('');
    return `<path d="M${path}" fill="none" stroke="${a}" stroke-width="3" opacity=".8"/>${stars}`;
  },
  rally: ({ a, b }: Paint) => {
    const bat = (c: string) =>
      `<rect x="94" y="118" width="12" height="38" rx="5" fill="#e6c79a"/><ellipse cx="100" cy="92" rx="26" ry="30" fill="${c}"/><path d="M78 112H122" stroke="#fff" stroke-width="4"/>`;
    return `${glow(100, 90, 66, b, 0.6)}${turn(-38, bat(a), 100, 150)}${turn(38, bat(b), 100, 150)}${glow(100, 52, 22, '#fff')}${ball(100, 52, 10, '#fff', '#d3dcec')}`;
  },
  helm: ({ a, b }: Paint) => {
    const spokes = times(8, (i) =>
      turn(i * 45, `<rect x="96" y="32" width="8" height="54" rx="4" fill="${a}"/><circle cx="100" cy="34" r="7" fill="#fff"/>`),
    );
    return `${glow(100, 100, 72, a, 0.6)}${spokes}<circle cx="100" cy="100" r="44" fill="none" stroke="${b}" stroke-width="13"/><circle cx="100" cy="100" r="44" fill="none" stroke="#ffffff66" stroke-width="2"/>${ball(100, 100, 15, '#fff', a)}`;
  },
  sundial: ({ a, b }: Paint) => {
    const marks = times(12, (i) => {
      const at = (k: number) => `${n1(100 + k * Math.cos((i * Math.PI) / 6))} ${n1(116 + (k * Math.sin((i * Math.PI) / 6)) / 1.9)}`;
      return `<path d="M${at(44)}L${at(54)}" stroke="#2c3764" stroke-width="3"/>`;
    });
    return `${glow(140, 54, 44, a, 1)}${ball(144, 50, 14, '#fffbe0', a)}<ellipse cx="100" cy="122" rx="62" ry="34" fill="#4d5a86"/><ellipse cx="100" cy="116" rx="62" ry="34" fill="#cdd7f2"/><ellipse cx="100" cy="116" rx="50" ry="26" fill="none" stroke="${b}" stroke-width="3"/>${marks}<path d="M100 116L58 128L96 122Z" fill="#2c376488"/><path d="M92 118L100 62L112 116Z" fill="${b}"/><path d="M100 62L112 116L104 118Z" fill="${a}"/>`;
  },
  gift: ({ a, b }: Paint) => {
    const rays = times(7, (i) => turn(i * 24 - 72, `<path d="M98 92L94 34H106L102 92Z" fill="${a}" opacity=".5"/>`, 100, 100));
    return `${glow(100, 78, 66, a, 0.9)}${rays}${star(100, 60, 22)}${star(68, 70, 9, a)}${star(134, 68, 10, a)}<rect x="58" y="104" width="84" height="50" rx="5" fill="${b}"/><rect x="52" y="94" width="96" height="16" rx="4" fill="${a}"/><rect x="92" y="94" width="16" height="60" fill="#fff" opacity=".85"/>`;
  },
  prism: ({ a, b }: Paint) => {
    const bands = ['#ff5d5d', '#ff9d2e', '#ffd84a', '#3fcf8e', '#58b6f0', '#b08bff']
      .map((c, i) => `<path d="M114 ${94 + i * 2}L184 ${76 + i * 13}V${89 + i * 13}L114 ${96 + i * 2}Z" fill="${c}"/>`)
      .join('');
    return `<path d="M22 118L84 96" stroke="#fff" stroke-width="6"/>${bands}${glow(100, 100, 50, a, 0.5)}<path d="M100 54L142 132H58Z" fill="${b}" opacity=".55"/><path d="M100 54L142 132H58Z" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><path d="M100 54L112 132" stroke="#ffffff88" stroke-width="2"/>`;
  },
};

const badge = (
  id: string,
  name: string,
  says: string,
  needs: string,
  rank: number,
  colours: Colours,
  scene: keyof typeof SCENES,
  mark?: string,
): Badge => ({
  id,
  name,
  says,
  needs,
  rank,
  svg: emblem(rank, colours, id.length * 31 + Number(id.codePointAt(0)) * 7 + Number(id.codePointAt(id.length - 1)), SCENES[scene], mark),
});
const GOLD: Colours = ['#ffd866', '#ff9d2e', '#3a1a06'];
const MINT: Colours = ['#5dffd5', '#149e86', '#062a2c'];
const BLUE: Colours = ['#7cc4ff', '#2d6be0', '#0a1c4a'];
const VIOLET: Colours = ['#c3a6ff', '#6b4be8', '#1c0f4d'];
const ROSE: Colours = ['#ffa3cf', '#d63a86', '#3d0a2b'];
const FIRE: Colours = ['#ffd24a', '#ff5426', '#3d0a08'];
const ICE: Colours = ['#c9f4ff', '#58b6f0', '#0a2a4a'];

const LEAF: Colours = ['#b8f06a', '#4c9a2a', '#12290c'];
const TONES: Record<Tone, Colours> = { gold: GOLD, mint: MINT, blue: BLUE, violet: VIOLET, rose: ROSE, fire: FIRE, ice: ICE, leaf: LEAF };
const idOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const BADGES = [
  badge('first-light', 'First Light', 'The very first line of working code.', 'wins-1', 0, GOLD, 'dawn'),
  badge('boomerang', 'Boomerang Comet', 'Missed, swung round and came straight back.', 'comeback-1', 0, MINT, 'boomerang'),
  badge('twin-suns', 'Twin Suns', 'Two languages, one sky.', 'languages-2', 0, GOLD, 'twins'),
  badge('lift-off', 'Escape Velocity', 'The engines are lit.', 'coder-3', 0, BLUE, 'rocket'),
  badge('lookout', 'The Lookout', 'Five full days at the telescope.', 'active-5', 0, BLUE, 'observatory'),
  badge('strange-world', 'Strange New World', 'Went a way nobody expected.', 'alt-1', 0, MINT, 'alien'),
  badge('night-lantern', 'Night Lantern', 'Three nights, and the light still on.', 'daily-3', 0, GOLD, 'lantern'),
  badge('lost-found', 'Signal Found', 'First contact with another service.', 'topic-api-1', 0, MINT, 'satellite'),
  badge('solar-flare', 'Solar Flare', 'Seven days burning without a break.', 'daily-7', 1, FIRE, 'flare'),
  badge('ringbearer', 'Ringbearer', 'No gaps left to fill.', 'level-10', 1, GOLD, 'ringed'),
  badge('frostworld', 'Frostworld', 'A streak saved by the ice.', 'frozen-1', 1, ICE, 'frost'),
  badge('visitor', 'The Visitor', 'Seen only in the small hours.', 'hour-small', 1, MINT, 'visitor'),
  badge('meteor-shower', 'Meteor Shower', 'Ten right in a single day.', 'burst-10', 1, ROSE, 'meteors'),
  badge('astronaut', 'Deep Space', 'A long way from the ground.', 'coder-10', 1, BLUE, 'astronaut'),
  badge('aurora', 'Northern Lights', 'Two hundred and fifty lines of colour.', 'lines-250', 1, MINT, 'aurora'),
  badge('true-north', 'True North', 'Found the way without a map.', 'alt-5', 1, GOLD, 'compass'),
  badge('wormhole', 'Wormhole', 'Five languages, and a short cut between them.', 'languages-5', 2, VIOLET, 'wormhole'),
  badge('star-shield', 'Star Shield', 'Ten locks nobody will pick.', 'topic-security-10', 2, BLUE, 'shield'),
  badge('orrery', 'Clockwork Heavens', 'Thirty days, turning like clockwork.', 'daily-30', 2, GOLD, 'orrery'),
  badge('eclipse', 'Total Eclipse', 'Twenty-five in a row. Nothing got past.', 'run-25', 2, GOLD, 'eclipse'),
  badge('moons', 'Keeper of Moons', 'Seen every month of the year.', 'month-all', 2, VIOLET, 'moons'),
  badge('galaxy', 'Spiral Galaxy', 'A hundred answers, each one a star.', 'wins-100', 2, VIOLET, 'galaxy'),
  badge('phoenix', 'Phoenix Rising', 'Fell twenty-five times. Rose twenty-five times.', 'comeback-25', 2, FIRE, 'phoenix'),
  badge('starburst', 'Starburst', 'Too bright to look at.', 'coder-25', 2, ROSE, 'starburst'),
  badge('event-horizon', 'Event Horizon', 'Past the point of no return.', 'level-40', 3, FIRE, 'blackhole'),
  badge('star-dragon', 'Star Dragon', 'A hundred days of fire.', 'daily-100', 3, ['#8dffc4', '#1c8f6a', '#06281f'], 'dragon'),
  badge('world-tree', 'The World Tree', 'A year of days, each one a leaf of light.', 'days-365', 3, MINT, 'tree'),
  badge('star-gate', 'Star Gate', 'A hundred in a row opens any door.', 'run-100', 3, BLUE, 'gate'),
  badge('star-heart', 'Heart of a Star', 'Coder level forty, and still glowing.', 'coder-40', 3, ROSE, 'heart'),
  badge('infinity', 'Infinity', 'Two hundred medals, and counting.', 'collector-200', 3, VIOLET, 'infinity'),
  badge('big-bang', 'Big Bang', 'A thousand answers. A whole universe.', 'wins-1000', 3, ROSE, 'bigbang'),
  badge('crown', 'Crown of Stars', 'The very top. There is nothing left to hide.', 'level-50', 3, GOLD, 'crown'),
  ...FAMILIES.flatMap(({ scene, steps, mark }) =>
    steps.map(([needs, rank, tone, name, says]) => badge(idOf(name), name, says, needs, rank, TONES[tone], scene, mark)),
  ),
];
