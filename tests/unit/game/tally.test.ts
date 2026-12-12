// Each medal names the one tally it reads, so working out the medals looks again only at the medals whose tally has
// changed since it last looked (shyden-labs/hands-on#61).
import { describe, expect, it } from 'vitest';
import { progress } from '../../../game/engine.ts';
import { ACHIEVEMENTS } from '../../../game/list.ts';
import type { Tally } from '../../../game/types.ts';
import { times } from './answers.ts';

/** A tally that notes the name of every value read from it, and answers each with an empty value of any kind. */
const noting = (read: Set<string>): Tally =>
  new Proxy({} as Tally, {
    get: (_target, key) => {
      read.add(String(key));
      return { size: 0, has: () => false, valueOf: () => 0 };
    },
  });

describe('each medal', () => {
  it('names the one tally it reads, and reads no other', () => {
    const wrong = ACHIEVEMENTS.filter((medal) => {
      const read = new Set<string>();
      medal.read(noting(read));
      return read.size !== 1 || !read.has(medal.tally);
    }).map((medal) => medal.id);
    expect(wrong).toEqual([]);
  });
});

describe('medals won by one answer', () => {
  // By their place in the list, so no hidden medal is named: in the list's order, then any won by collecting those.
  it('come in the same order as before medals were looked at by tally', () => {
    // By id, read from main before shyden-labs/hands-on#40 added cards: positions in the list move as cards are added,
    // and ids give no hidden medal away.
    const id = new Map(ACHIEVEMENTS.map((medal) => [medal.name, medal.id]));
    const won = progress(times(3)).entries.map((entry) => entry.earned.map((name) => id.get(name)));
    expect(won).toEqual([
      ['wins-1', 'projects-1', 'lang-TypeScript-1', 'hour-mid', 'day-1', 'month-11', 'season-dec', 'hidden-1', 'badges-1'],
      ['lang-TypeScript-2', 'hidden-11', 'collector-10'],
      ['level-2', 'perfect-3', 'active-1', 'flawless-1', 'run-3', 'burst-3', 'lang-TypeScript-3'],
    ]);
  });
});
