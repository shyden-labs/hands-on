// The sound that draws the player to the warning (shyden-labs/hands-on#167), chosen by Shyden on 2026-12-13 after
// hearing it: the BIOS beeps, in a sound file of Hands-On's own, played the same way on every system.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { warningSound } from '../../../game/sounds.ts';

function machine(platform: string, fails = false) {
  const events: string[] = [];
  const tools = {
    platform,
    run: (command: string, args: string[]) => {
      events.push([command, ...args].join(' '));
      if (fails) throw new Error('no sound here');
      return '';
    },
    bell: () => void events.push('bell'),
    wait: (ms: number) => {
      events.push(`wait ${ms}`);
      return Promise.resolve();
    },
  };
  return { tools, events };
}

// Shyden heard Basso and said "that warning sound was pathetic"; he chose the BIOS beeps: three sharp 1,000 Hz
// beeps, in sounds/warning.wav, made for Hands-On and played the same way everywhere (shyden-labs/hands-on#167).
describe('the warning sound', () => {
  const WAV = '/code/hands-on/sounds/warning.wav';

  it('plays the BIOS beeps on a Mac', async () => {
    const { tools, events } = machine('darwin');
    await warningSound({ ...tools, root: '/code/hands-on' });
    expect(events).toEqual([`afplay ${WAV}`]);
  });

  it("plays them with Windows' own sound player", async () => {
    const { tools, events } = machine('win32');
    await warningSound({ ...tools, root: '/code/hands-on' });
    expect(events).toEqual([`powershell -NoProfile -NonInteractive -Command (New-Object System.Media.SoundPlayer '${WAV}').PlaySync()`]);
  });

  it('plays them with paplay on Linux', async () => {
    const { tools, events } = machine('linux');
    await warningSound({ ...tools, root: '/code/hands-on' });
    expect(events).toEqual([`paplay ${WAV}`]);
  });

  it('falls back to aplay, then to the terminal bell three times', async () => {
    const events: string[] = [];
    const tools = {
      platform: 'linux',
      root: '/code/hands-on',
      run: (command: string, args: string[]) => {
        events.push([command, ...args].join(' '));
        throw new Error(`${command}: not found`);
      },
      bell: () => void events.push('bell'),
      wait: (ms: number) => {
        events.push(`wait ${ms}`);
        return Promise.resolve();
      },
    };
    await warningSound(tools);
    expect(events).toEqual([`paplay ${WAV}`, `aplay -q ${WAV}`, 'bell', 'wait 300', 'bell', 'wait 300', 'bell']);
  });

  it('carries on quietly when a sound cannot play', async () => {
    const { tools } = machine('darwin', true);
    await expect(warningSound({ ...tools, root: '/code/hands-on' })).resolves.toBeUndefined();
  });

  it('ships the BIOS beeps: three beeps at 1,000 Hz, about a second in all', () => {
    const wav = readFileSync('sounds/warning.wav');
    expect(wav.subarray(0, 4).toString()).toBe('RIFF');
    const rate = wav.readUInt32LE(24);
    const samples = wav.readUInt32LE(40) / 2;
    expect(samples / rate).toBeGreaterThan(0.8);
    expect(samples / rate).toBeLessThan(1.2);
    // Beeps are runs of sound between silences.
    let beeps = 0;
    let quiet = true;
    for (let at = 0; at < samples; at += 1) {
      const loud = Math.abs(wav.readInt16LE(44 + at * 2)) > 1000;
      if (loud && quiet) beeps += 1;
      if (loud) quiet = false;
      else if (wav.readInt16LE(44 + at * 2) === 0 && !quiet) {
        // A beep ends only after a run of silence, not at one zero crossing.
        let still = 0;
        while (at + still < samples && wav.readInt16LE(44 + (at + still) * 2) === 0) still += 1;
        if (still > rate * 0.05) quiet = true;
      }
    }
    expect(beeps).toBe(3);
  });
});
