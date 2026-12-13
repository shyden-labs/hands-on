// Hands-On's own sound files, as Shyden chose them on 2026-12-13 (shyden-labs/hands-on#167, shyden-labs/hands-on#168):
// the BIOS beeps for the warning and the level-up run for the finish, made by scripts/make-sounds.mjs from these.
import { describe, expect, it } from 'vitest';
import { RATE, beeps, levelUp, square, wav } from '../../../game/sound-files.ts';

/** How many runs of sound there are, each after a stretch of silence (or the start). */
function runs(samples: number[]): number {
  let count = 0;
  let quiet = Number.POSITIVE_INFINITY;
  for (const sample of samples) {
    if (sample === 0) quiet += 1;
    else {
      if (quiet >= RATE * 0.05) count += 1;
      quiet = 0;
    }
  }
  return count;
}

describe('the sound files', () => {
  it('writes a mono 16-bit WAV file, at its rate, of the samples given', () => {
    const file = wav([0, 1, -1]);
    expect(file.subarray(0, 4).toString()).toBe('RIFF');
    expect(file.subarray(8, 16).toString()).toBe('WAVEfmt ');
    expect(file.readUInt16LE(22)).toBe(1);
    expect(file.readUInt32LE(24)).toBe(RATE);
    expect(file.readUInt16LE(34)).toBe(16);
    expect(file.readUInt32LE(40)).toBe(6);
    expect([file.readInt16LE(44), file.readInt16LE(46), file.readInt16LE(48)]).toEqual([0, 26000, -26000]);
  });

  it('keeps samples within full loudness', () => {
    const file = wav([2, -2]);
    expect([file.readInt16LE(44), file.readInt16LE(46)]).toEqual([26000, -26000]);
  });

  it('fades each note in and out, so it does not click', () => {
    const note = square(1000, 0.1);
    expect(note).toHaveLength(Math.round(RATE * 0.1));
    expect(note[0]).toBe(0);
    expect(Math.abs(note.at(-1) ?? 1)).toBe(0);
    expect(Math.max(...note)).toBeCloseTo(0.7);
  });

  it('makes the BIOS beeps: three beeps, about a second in all', () => {
    const sound = beeps();
    expect(runs(sound)).toBe(3);
    expect(sound.length / RATE).toBeCloseTo(0.96, 1);
  });

  it('makes the level-up run: one rising run, under a second', () => {
    const sound = levelUp();
    expect(runs(sound)).toBe(1);
    expect(sound.length / RATE).toBeCloseTo(0.875, 2);
  });
});
