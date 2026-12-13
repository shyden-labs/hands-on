// Hands-On's own sound files (shyden-labs/hands-on#167, shyden-labs/hands-on#168). Not written yet: tests come first.
import { Buffer } from 'node:buffer';

export const RATE = 22050;
export const wav = (samples: number[]): Buffer => Buffer.from(samples.map(() => 0));
export const square = (hertz: number, seconds: number): number[] => [hertz, seconds].slice(0, 0);
export const beeps = (): number[] => [];
export const levelUp = (): number[] => [];
