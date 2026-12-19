// The badges past the first 32 (shyden-labs/hands-on#43): families that climb one kind of medal, each step recoloured and
// in a grander frame. badges.ts draws them. Every language is a world to settle, and every skill a craft in orbit.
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
  | 'boomerang'
  | 'camp'
  | 'chain'
  | 'compass'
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

const CLIMBS: Family[] = [
  {
    scene: 'dawn',
    steps: [
      ['wins-25', 0, 'rose', 'Second Sunrise', 'It came up again, and so did you.'],
      ['wins-500', 2, 'fire', 'High Noon', 'Five hundred answers, and no shadows.'],
      ['wins-5000', 3, 'ice', 'Endless Summer', 'Five thousand answers, and the sun never set.'],
    ],
  },
  {
    scene: 'boomerang',
    steps: [
      ['comeback-5', 0, 'rose', 'Quick Return', 'Back before anyone noticed.'],
      ['comeback-100', 2, 'gold', 'Elastic Orbit', 'However far it goes, it always comes back.'],
      ['comeback-500', 3, 'violet', 'Never Gone Long', 'Five hundred returns. The comet knows the way.'],
    ],
  },
  {
    scene: 'twins',
    steps: [
      ['langday-2', 0, 'rose', 'Double Sunset', 'Two languages before the day was out.'],
      ['langday-3', 1, 'violet', 'Triple Star', 'Three languages in one day.'],
      ['langday-5', 2, 'mint', 'Five-Sun Sky', 'Five languages in one day. Bring shade.'],
    ],
  },
  {
    scene: 'rocket',
    steps: [
      ['coder-5', 0, 'rose', 'Second Stage', 'The first engine has done its job.'],
      ['coder-15', 1, 'mint', 'Cruising Speed', 'Smooth, quiet and very fast.'],
      ['coder-30', 2, 'violet', 'Faster Than Light', 'Coder level thirty. The stars are streaks now.'],
      ['coder-100', 3, 'fire', 'Edge of Everything', 'Coder level one hundred. The map ends here.'],
    ],
  },
  {
    scene: 'observatory',
    steps: [
      ['active-25', 1, 'violet', 'Night Shift', 'Twenty-five full days at the telescope.'],
      ['active-100', 2, 'mint', 'Mountain Dome', 'A hundred full days, high above the clouds.'],
      ['active-500', 3, 'gold', 'Keeper of the Sky', 'Five hundred full days. The sky is in good hands.'],
    ],
  },
  {
    scene: 'alien',
    steps: [
      ['alt-25', 1, 'violet', 'Stranger Still', 'Twenty-five ways nobody expected.'],
      ['alt-100', 2, 'rose', 'Local Customs', 'A hundred other ways, and all of them work.'],
      ['alt-500', 3, 'gold', 'Honorary Alien', 'Five hundred other ways. They have made you one of them.'],
    ],
  },
  {
    scene: 'lantern',
    steps: [
      ['daily-14', 1, 'mint', 'Fortnight Flame', 'Two weeks, and the light still on.'],
      ['daily-50', 2, 'blue', 'Lighthouse', 'Fifty days. Ships steer by it.'],
      ['daily-365', 3, 'rose', 'Eternal Flame', 'A whole year, and it never went out.'],
    ],
  },
  {
    scene: 'satellite',
    steps: [
      ['actions-10', 0, 'blue', 'Ground Control', 'Ten steps run by hand.'],
      ['actions-100', 1, 'gold', 'Uplink', 'A hundred steps run by hand, loud and clear.'],
      ['actions-1000', 2, 'violet', 'Mission Control', 'A thousand steps run by hand.'],
      ['actions-5000', 3, 'fire', 'Deep Space Network', 'Five thousand steps. They can hear you from anywhere.'],
    ],
  },
  {
    scene: 'flare',
    steps: [
      ['burst-5', 0, 'gold', 'Small Spark', 'Five right in a single day.'],
      ['burst-20', 2, 'rose', 'Chain Reaction', 'Twenty right in a single day.'],
      ['burst-50', 3, 'violet', 'Supernova', 'Fifty right in a single day. Seen from other galaxies.'],
    ],
  },
  {
    scene: 'ringed',
    steps: [
      ['level-20', 1, 'ice', 'Second Ring', 'Difficulty twenty, and whole lines from memory.'],
      ['level-30', 2, 'rose', 'Ring System', 'Difficulty thirty, with only a first line to go on.'],
    ],
  },
  {
    scene: 'frost',
    steps: [
      ['freeze-1', 0, 'blue', 'First Frost', 'A freeze in the bank for a busy day.'],
      ['freeze-10', 1, 'mint', 'Permafrost', 'Ten freezes earned, and not one melted.'],
      ['freeze-50', 2, 'violet', 'Ice Age', 'Fifty freezes earned.'],
    ],
  },
  {
    scene: 'visitor',
    steps: [
      ['morning-10', 0, 'gold', 'Dawn Visitor', 'Landed ten times before nine.'],
      ['morning-100', 1, 'rose', 'Crack of Dawn', 'A hundred answers before nine.'],
      ['morning-500', 2, 'blue', 'Before the Birds', 'Five hundred answers before nine.'],
    ],
  },
  {
    scene: 'meteors',
    steps: [
      ['double-1', 0, 'blue', 'Twice the Wishes', 'Double the daily target.'],
      ['double-25', 1, 'gold', 'Falling Gold', 'Twenty-five days of double.'],
      ['double-100', 2, 'mint', 'Sky Full of Wishes', 'A hundred days of double.'],
    ],
  },
  {
    scene: 'astronaut',
    steps: [
      ['keptgoing-10', 0, 'mint', 'Space Walk', 'Ten days on one project.'],
      ['keptgoing-60', 1, 'violet', 'Long Mission', 'Sixty days on one project.'],
      ['keptgoing-200', 2, 'gold', 'Life in Orbit', 'Two hundred days on one project. It has your name on it.'],
    ],
  },
  {
    scene: 'aurora',
    steps: [
      ['lines-1000', 1, 'violet', 'Solar Wind', 'A thousand lines of colour.'],
      ['lines-10000', 2, 'rose', 'Curtains of Light', 'Ten thousand lines of colour.'],
      ['lines-100000', 3, 'ice', 'Polar Night', 'A hundred thousand lines, right across the sky.'],
    ],
  },
  {
    scene: 'compass',
    steps: [
      ['kept-5', 0, 'rose', 'Own Bearing', 'Kept to your own course five times.'],
      ['kept-50', 2, 'mint', 'Off the Map', 'Fifty times, your own way was the way.'],
      ['kept-250', 3, 'blue', 'Map Maker', 'Two hundred and fifty of your own ways. Others follow them now.'],
    ],
  },
  {
    scene: 'wormhole',
    steps: [
      ['switches-5', 0, 'blue', 'Short Cut', 'From project to project in no time.'],
      ['switches-20', 1, 'rose', 'Folded Space', 'Twenty jumps between projects in one day.'],
      ['switches-50', 3, 'mint', 'Everywhere at Once', 'Fifty jumps between projects in one day.'],
    ],
  },
  {
    scene: 'shield',
    steps: [
      ['nofreeze-14', 0, 'mint', 'Thin Shield', 'Two weeks, and no freeze needed.'],
      ['nofreeze-60', 1, 'violet', 'Force Field', 'Sixty days, and no freeze needed.'],
      ['nofreeze-365', 3, 'gold', 'Unbroken', 'A whole year, and no freeze needed.'],
    ],
  },
  {
    scene: 'orrery',
    steps: [
      ['weekrun-4', 1, 'mint', 'Well Wound', 'Four perfect weeks in a row.'],
      ['weekrun-26', 2, 'rose', 'Perpetual Motion', 'Half a year of perfect weeks.'],
      ['weekrun-104', 3, 'ice', 'Music of the Spheres', 'Two years of perfect weeks, all in tune.'],
    ],
  },
  {
    scene: 'eclipse',
    steps: [
      ['flawless-5', 0, 'violet', 'Partial Eclipse', 'Five full days without a miss.'],
      ['flawless-50', 1, 'mint', 'Ring of Light', 'Fifty full days without a miss.'],
      ['flawless-250', 3, 'rose', 'Perfect Shadow', 'Two hundred and fifty full days without a miss.'],
    ],
  },
  {
    scene: 'moons',
    steps: [
      ['monthly-1', 0, 'gold', 'Full Moon', 'One whole month, every day of it.'],
      ['monthly-6', 1, 'mint', 'Six Full Moons', 'Six whole months.'],
      ['monthly-24', 3, 'ice', 'Master of Tides', 'Twenty-four whole months. The sea asks you first.'],
    ],
  },
  {
    scene: 'galaxy',
    steps: [
      ['xp-1000', 0, 'mint', 'Star Dust', 'A thousand XP, and every grain shines.'],
      ['xp-10000', 1, 'gold', 'Spiral Arm', 'Ten thousand XP.'],
      ['xp-100000', 2, 'rose', 'Galaxy Cluster', 'A hundred thousand XP.'],
      ['xp-1000000', 3, 'ice', 'Supercluster', 'A million XP. There are no bigger maps.'],
    ],
  },
  {
    scene: 'phoenix',
    steps: [
      ['again-1', 0, 'gold', 'First Feather', 'Lost a streak, and built another.'],
      ['again-5', 1, 'rose', 'Ash and Ember', 'Five streaks rebuilt from nothing.'],
      ['again-25', 3, 'violet', 'Always Rising', 'Twenty-five streaks rebuilt. Nothing keeps you down.'],
    ],
  },
  {
    scene: 'starburst',
    steps: [
      ['bests-3', 0, 'gold', 'Brighter Than Before', 'Three days better than every day before.'],
      ['bests-10', 1, 'mint', 'Brightest Yet', 'Ten personal bests.'],
      ['bests-25', 3, 'blue', 'Outshone Yourself', 'Twenty-five personal bests.'],
    ],
  },
  {
    scene: 'heart',
    steps: [
      ['days-7', 0, 'mint', 'First Heartbeat', 'Seven different days of code.'],
      ['days-100', 1, 'gold', 'Strong Pulse', 'A hundred different days of code.'],
      ['days-1000', 3, 'fire', 'Heart of Gold', 'A thousand different days of code.'],
    ],
  },
  {
    scene: 'tree',
    steps: [
      ['anniversary-1', 1, 'leaf', 'Sapling', 'A year since the first answer, and growing.'],
      ['anniversary-5', 2, 'gold', 'Old Growth', 'Five years of rings.'],
      ['anniversary-10', 3, 'violet', 'Ancient Forest', 'Ten years. Whole worlds live in its branches.'],
    ],
  },
  {
    scene: 'gate',
    steps: [
      ['projects-3', 0, 'mint', 'Side Gate', 'Three projects, three ways in.'],
      ['projects-10', 1, 'gold', 'Crossroads', 'Ten projects.'],
      ['projects-25', 2, 'rose', 'Grand Junction', 'Twenty-five projects, and you know every platform.'],
    ],
  },
  {
    scene: 'infinity',
    steps: [
      ['collector-50', 0, 'blue', 'Full Pockets', 'Fifty medals.'],
      ['collector-500', 2, 'gold', 'Trophy Room', 'Five hundred medals. Time for a bigger shelf.'],
      ['collector-1000', 3, 'fire', 'Beyond Counting', 'A thousand medals.'],
    ],
  },
  {
    scene: 'road',
    steps: [
      ['marathon-1', 0, 'gold', 'Long Road', 'Right in the morning, and right twelve hours on.'],
      ['marathon-25', 1, 'mint', 'Second Wind', 'Twenty-five marathon days.'],
      ['marathon-100', 2, 'violet', 'Ultra Distance', 'A hundred marathon days.'],
      ['marathon-500', 3, 'fire', 'Round the Sun on Foot', 'Five hundred marathon days.'],
    ],
  },
  {
    scene: 'pulse',
    steps: [
      ['metronome-3', 0, 'blue', 'Steady Beat', 'Three days, the same number each time.'],
      ['metronome-7', 1, 'rose', 'Pulsar', 'A week on the beat.'],
      ['metronome-30', 2, 'mint', 'Cosmic Clock', 'Thirty days on the beat. Set your watch by it.'],
    ],
  },
  {
    scene: 'gem',
    steps: [
      ['tiny-1', 0, 'mint', 'Rough Diamond', 'One line, and a hard one.'],
      ['tiny-25', 1, 'rose', 'Cut Stone', 'Twenty-five hard one-liners.'],
      ['tiny-100', 2, 'ice', 'Crown Jewel', 'A hundred hard one-liners, each one polished.'],
    ],
  },
  {
    scene: 'camp',
    steps: [
      ['weekend-1', 0, 'gold', 'Under the Stars', 'Both days of a weekend.'],
      ['weekend-10', 1, 'mint', 'Base Camp', 'Ten whole weekends.'],
      ['weekend-50', 2, 'rose', 'Summit Camp', 'Fifty whole weekends. What a view.'],
    ],
  },
  {
    scene: 'chain',
    steps: [
      ['combo-1', 0, 'ice', 'Join the Dots', 'Ten in a row, and a shape appears.'],
      ['combo-25', 1, 'gold', 'Star Chart', 'Twenty-five top combos.'],
      ['combo-100', 2, 'violet', 'New Constellation', 'A hundred top combos. This one is yours to name.'],
    ],
  },
  {
    scene: 'rally',
    steps: [
      ['partialdays-1', 0, 'mint', 'First Rally', 'Your turn, its turn, your turn.'],
      ['partialdays-25', 1, 'blue', 'Good Volley', 'Twenty-five days of taking turns.'],
      ['partialdays-100', 2, 'fire', 'Perfect Partners', 'A hundred days of taking turns.'],
    ],
  },
  {
    scene: 'helm',
    steps: [
      ['fulldays-1', 0, 'gold', 'Hands on the Wheel', 'You steered all day.'],
      ['fulldays-25', 1, 'violet', 'Steady Helm', 'Twenty-five days at the wheel.'],
      ['fulldays-100', 2, 'mint', 'Star Captain', 'A hundred days at the wheel. The crew salutes.'],
    ],
  },
  {
    scene: 'sundial',
    steps: [
      ['hours-6', 0, 'gold', 'Shadow Clock', 'Six different hours of the day.'],
      ['hours-12', 1, 'rose', 'Halfway Round', 'Twelve different hours of the day.'],
      ['hours-24', 3, 'blue', 'All Hours', 'Every hour there is.'],
    ],
  },
  {
    scene: 'gift',
    steps: [
      ['lucky-sevens', 0, 'rose', 'Lucky Star', 'Right place, right time.'],
      ['palindrome-1', 1, 'mint', 'Mirror Moon', 'The same from either side.'],
      ['turn-all', 2, 'gold', 'Full Orbit', 'Both equinoxes and both solstices.'],
      ['round-10000', 3, 'violet', 'Perfect Round', 'All those noughts in a row.'],
    ],
  },
  {
    scene: 'prism',
    steps: [
      ['onelang-4', 0, 'ice', 'Split Light', 'One language, four skills.'],
      ['onelang-10', 1, 'violet', 'Full Spectrum', 'One language, ten skills.'],
      ['onelang-32', 3, 'gold', 'Every Colour There Is', 'One language, and every skill in the game.'],
    ],
  },
];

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
