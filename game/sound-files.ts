// Hands-On's own sound files, as Shyden chose them on 2026-12-13 after hearing them (shyden-labs/hands-on#167,
// shyden-labs/hands-on#168): the BIOS beeps (three sharp 1,000 Hz square-wave beeps) for the warning, and the level-up
// run (a fast square-wave run up the scale) for the finish. Made here, so they are Hands-On's own; written to sounds/
// by scripts/make-sounds.mjs.
import { Buffer } from 'node:buffer';

/** Samples a second: enough for these square waves, and half the size of CD quality. */
export const RATE = 22050;

/** A mono 16-bit WAV file of these samples, each from -1 to 1. */
export function wav(samples: number[]): Buffer {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((sample, at) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sample)) * 26000), at * 2));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

/** A square wave at this pitch for this long, with a 4 ms fade in and out so it does not click. */
export function square(hertz: number, seconds: number, loudness = 0.7): number[] {
  const count = Math.round(RATE * seconds);
  const fade = Math.round(RATE * 0.004);
  return Array.from({ length: count }, (_, at) => {
    const edge = Math.min(1, at / fade, (count - 1 - at) / fade);
    return ((at * hertz) / RATE) % 1 < 0.5 ? loudness * edge : -loudness * edge;
  });
}

const silence = (seconds: number) => Array.from({ length: Math.round(RATE * seconds) }, () => 0);

/** The BIOS beeps: three 1,000 Hz beeps of 0.2 s, 0.12 s apart. */
export const beeps = (): number[] => [1, 2, 3].flatMap(() => [...square(1000, 0.2), ...silence(0.12)]);

/** The level-up run: C, E, G, C, E, G, C rising fast, then the top C held. */
export const levelUp = (): number[] => [
  ...[523.25, 659.25, 783.99, 1046.5, 659.25, 783.99, 1046.5].flatMap((hertz) => square(hertz, 0.075, 0.8)),
  ...square(1046.5, 0.35, 0.8),
];
