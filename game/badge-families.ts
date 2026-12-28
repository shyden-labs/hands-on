// The badges past the first 32 (shyden-labs/hands-on#43): families that climb one kind of medal, each step recoloured and
// in a grander frame. badges.ts draws them. Every language is a world to settle, and every skill a craft in orbit.
import climbs from './badge-climbs.json' with { type: 'json' };
import { LANGUAGES, TOPICS } from './list.ts';
import { pick } from './pick.ts';

export type Tone = 'gold' | 'mint' | 'blue' | 'violet' | 'rose' | 'fire' | 'ice' | 'leaf';
/** One badge of a family: the medal that unlocks it, its frame (0 to 3), its colours, its name and what it says. */
export type Step = [needs: string, rank: number, tone: Tone, name: string, says: string];
/** The pictures badges.ts can draw that a family uses. */
export type SceneName =
  | 'alien'
  | 'astronaut'
  | 'aurora'
  | 'binary'
  | 'boomerang'
  | 'camp'
  | 'chain'
  | 'compass'
  | 'constellation'
  | 'convoy'
  | 'dawn'
  | 'eclipse'
  | 'flare'
  | 'frost'
  | 'galaxy'
  | 'gate'
  | 'gem'
  | 'gift'
  | 'heart'
  | 'helm'
  | 'infinity'
  | 'lantern'
  | 'meteors'
  | 'moons'
  | 'observatory'
  | 'orrery'
  | 'phoenix'
  | 'prism'
  | 'pulse'
  | 'rally'
  | 'ringed'
  | 'road'
  | 'rocket'
  | 'satellite'
  | 'shield'
  | 'starburst'
  | 'station'
  | 'sundial'
  | 'tree'
  | 'twins'
  | 'visitor'
  | 'world'
  | 'wormhole';
interface Family {
  scene: SceneName;
  steps: Step[];
  /** A few letters drawn in the picture, where the scene has a place for them. */
  mark?: string;
}

/** The families that climb one kind of medal, kept as data. */
const CLIMBS = climbs as Family[];

const TONES: Tone[] = ['blue', 'gold', 'fire', 'mint', 'rose', 'violet', 'ice', 'leaf'];
/** One of the colours, going round them again past the last. */
const toneAt = (i: number): Tone => pick(TONES, i % TONES.length);
const SHORT: Record<string, string> = {
  TypeScript: 'TS',
  JavaScript: 'JS',
  YAML: 'YML',
  Shell: 'SH',
  Kotlin: 'KT',
  Swift: 'SW',
  Python: 'PY',
  JSON: '{ }',
  Rust: 'RS',
  Java: 'JV',
  Markdown: 'MD',
  Ruby: 'RB',
};
const worlds = LANGUAGES.map((l, i): Family => ({
  scene: 'world',
  mark: SHORT[l] ?? l,
  steps: [
    [`lang-${l}-10`, 0, toneAt(i), `${l} Outpost`, `A first base on planet ${l}.`],
    [`lang-${l}-100`, 1, toneAt(i + 3), `${l} Colony`, `A hundred answers, and planet ${l} feels like home.`],
    [`lang-${l}-500`, 2, toneAt(i + 5), `${l} Homeworld`, `They named a city after you on planet ${l}.`],
  ],
}));
const crafts = TOPICS.map(([id, , , many, theme], i): Family => ({
  scene: 'station',
  mark: theme
    .split(/[\s-]+/)
    .map((word) => word.charAt(0))
    .join('')
    .toUpperCase(),
  steps: [
    [`topic-${id}-25`, 0, toneAt(i), `${theme} Probe`, `Twenty-five ${many}, sent out to explore.`],
    [`topic-${id}-100`, 2, toneAt(i + 3), `${theme} Station`, `A hundred ${many}, and still in orbit.`],
  ],
}));

export const FAMILIES: Family[] = [...CLIMBS, ...worlds, ...crafts];
