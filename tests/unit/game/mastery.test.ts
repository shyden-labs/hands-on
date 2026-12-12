// Medals for doing things well, not only often (shyden-labs/hands-on#38).
import { describe, expect, it } from 'vitest';
import { progress, STAGES } from '../../../game/engine.ts';
import { ACHIEVEMENTS } from '../../../game/list.ts';
import { ART, artOf } from '../../../game/medals.ts';
import type { Entry } from '../../../game/types.ts';
import { code, times } from './answers.ts';

const on = (date: string) => ({ at: `${date}T10:00` });
const DAY1 = on('2026-12-14');
const DAY2 = on('2026-12-15');
const miss = (over: Partial<Entry> = {}) => code({ ok: false, ...over });
/** How far towards one medal a log has gone. */
const have = (log: Entry[], id: string) => progress(log).achievements.find((a) => a.id === id)?.have;
const won = (log: Entry[], id: string) => have(log, id) === 1;
const steps = (card: string) => ACHIEVEMENTS.filter((a) => a.card === card);
const ONE_OFFS = ['mastery-clean', 'mastery-back', 'mastery-reclaim', 'mastery-sprint', 'mastery-unshaken'];

describe('the Mastery card', () => {
  const card = steps('mastery');
  it('holds the 10 stage medals in order, then the 5 one-off mastery medals', () => {
    expect(card.map((a) => a.id)).toEqual([...STAGES.map((_, s) => `stage-${s + 1}`), ...ONE_OFFS]);
    expect(new Set(card.map((a) => `${a.tab}/${a.group}/${a.title}`))).toEqual(new Set(['Progress/Mastery/Mastery']));
  });
  it('names each stage medal after its stage and says plainly what clears it', () => {
    STAGES.forEach(([stage], s) => {
      const medal = card[s];
      expect(medal?.name).toContain(stage);
      expect(medal?.what).toBe(`Clear stage ${s + 1}, ${stage}: difficulties ${s * 5 + 1} to ${s * 5 + 5}`);
    });
  });
  it('gives every stage medal the stage picture with its number on it, and each one-off a picture of its own', () => {
    STAGES.forEach((_, s) => {
      expect(artOf(`stage-${s + 1}`)).toEqual({ key: 'stage', word: String(s + 1) });
    });
    expect(ART['stage']?.[2]).toContain('>T</text>');
    for (const id of ONE_OFFS) expect(ART[artOf(id).key], id).toBeDefined();
    expect(new Set(ONE_OFFS.map((id) => artOf(id).key)).size).toBe(5);
  });
});

describe('clearing a stage', () => {
  it('takes climbing past its last difficulty', () => {
    expect(won(times(14), 'stage-1')).toBe(false);
    expect(won(times(15), 'stage-1')).toBe(true);
    expect(won(times(15), 'stage-2')).toBe(false);
    // Stage 9 is difficulties 41 to 45: reaching 46 takes 135 right.
    expect(won(times(134), 'stage-9')).toBe(false);
    expect(won(times(135), 'stage-9')).toBe(true);
  });
  it('takes three right in a row at difficulty 50 for the last stage', () => {
    expect(won(times(149), 'stage-10')).toBe(false);
    expect(won(times(150), 'stage-10')).toBe(true);
    expect(won([...times(149), miss(), ...times(3)], 'stage-10')).toBe(false);
  });
  it('stays won after dropping back into the stage', () => {
    expect(won([...times(15), miss(), miss()], 'stage-1')).toBe(true);
  });
});

describe('the one-off mastery medals', () => {
  it('Clean Climb: a whole stage, from its first difficulty to past its last, without a miss', () => {
    expect(won(times(15), 'mastery-clean')).toBe(true);
    expect(won([...times(2), miss(), ...times(13)], 'mastery-clean')).toBe(false);
    // Stage 1 had a miss; stage 2, entered at difficulty 6 and left at 11, had none.
    expect(won([...times(2), miss(), ...times(15)], 'mastery-clean')).toBe(false);
    expect(won([...times(2), miss(), ...times(30)], 'mastery-clean')).toBe(true);
  });
  it('Bounce Back: win back a lost difficulty the same day', () => {
    expect(won([...times(6, DAY1), miss(DAY1), ...times(3, DAY1)], 'mastery-back')).toBe(true);
    expect(won([...times(6, DAY1), miss(DAY1), ...times(2, DAY1)], 'mastery-back')).toBe(false);
    expect(won([...times(6, DAY1), miss(DAY1), ...times(3, DAY2)], 'mastery-back')).toBe(false);
  });
  it('Reclaimed: drop out of a stage and climb back into it, on any day', () => {
    expect(won([...times(15, DAY1), miss(DAY1), ...times(3, DAY2)], 'mastery-reclaim')).toBe(true);
    expect(won([...times(15, DAY1), miss(DAY1), ...times(2, DAY2)], 'mastery-reclaim')).toBe(false);
    // Losing a difficulty inside a stage is not losing the stage.
    expect(won([...times(18, DAY1), miss(DAY1), ...times(3, DAY2)], 'mastery-reclaim')).toBe(false);
  });
  it('Stage in a Day: enter a stage at its first difficulty and clear it the same day', () => {
    expect(won(times(15, DAY1), 'mastery-sprint')).toBe(true);
    expect(won([...times(10, DAY1), ...times(5, DAY2)], 'mastery-sprint')).toBe(false);
    expect(won([...times(10, DAY1), ...times(20, DAY2)], 'mastery-sprint')).toBe(true);
    // Dropping out of stage 2 and climbing back in is not clearing stage 1 in a day.
    expect(won([...times(10, DAY1), ...times(5, DAY2), miss(DAY2), ...times(3, DAY2)], 'mastery-sprint')).toBe(false);
  });
  it('Unshaken: 10 right in a row at difficulty 26 or higher', () => {
    // 75 right reach difficulty 26.
    expect(won(times(84), 'mastery-unshaken')).toBe(false);
    expect(won(times(85), 'mastery-unshaken')).toBe(true);
    expect(won([...times(80), miss(), ...times(9)], 'mastery-unshaken')).toBe(false);
  });
});

describe('perfect days', () => {
  it('is a ladder of its own: the most right in one day without a single miss', () => {
    expect(steps('perfect')).toHaveLength(25);
    expect(steps('perfect')[0]).toMatchObject({ id: 'perfect-3', goal: 3, what: 'Get 3 right in one day without a miss' });
    expect(have(times(5, DAY1), 'perfect-5')).toBe(5);
  });
  it('does not count a day with a miss in it, even one before the first right answer', () => {
    expect(have([miss(DAY1), ...times(3, DAY1)], 'perfect-3')).toBe(0);
    expect(have([...times(2, DAY1), miss(DAY1), ...times(3, DAY1)], 'perfect-3')).toBe(2);
    expect(have([miss(DAY1), ...times(3, DAY2)], 'perfect-3')).toBe(3);
  });
});

describe('right first time at a high difficulty', () => {
  it('is a ladder of its own, from difficulty 26', () => {
    expect(steps('first')).toHaveLength(25);
    expect(steps('first')[0]).toMatchObject({ id: 'first-1', goal: 1, what: 'Get 1 piece right first time at difficulty 26 or higher' });
  });
  it('counts each right answer at difficulty 26 or higher that was not a second try or shown', () => {
    expect(have(times(75), 'first-5')).toBe(0);
    expect(have(times(78), 'first-5')).toBe(3);
    expect(have([...times(78), miss(), code()], 'first-5')).toBe(3);
    expect(have([...times(78), code({ given: true })], 'first-5')).toBe(3);
  });
});

it('gives every new medal a name no other medal has', () => {
  expect(new Set(ACHIEVEMENTS.map((a) => a.name)).size).toBe(ACHIEVEMENTS.length);
});
