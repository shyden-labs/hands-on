// The sounds that draw the player to the warning and celebrate the finish (shyden-labs/hands-on#167, shyden-labs/hands-on#168), chosen by
// Shyden on 2026-12-13 after hearing them: the warning 3 times (macOS Basso), the finish as fireworks (macOS Pop three
// times, then Hero). A program cannot reach the computer's own speaker, so each system's sounds or the terminal bell.
import { describe, expect, it } from 'vitest';
import { successSound, warningSound } from '../../../game/sounds.ts';

const SOUNDS = '/System/Library/Sounds';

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

const windows = (sound: string) => `powershell -NoProfile -NonInteractive -Command [System.Media.SystemSounds]::${sound}.Play()`;

describe('the warning sound', () => {
  it('plays Basso three times on a Mac', async () => {
    const { tools, events } = machine('darwin');
    await warningSound(tools);
    const basso = `afplay ${SOUNDS}/Basso.aiff`;
    expect(events).toEqual([basso, 'wait 300', basso, 'wait 300', basso]);
  });

  it("plays Windows' Exclamation three times", async () => {
    const { tools, events } = machine('win32');
    await warningSound(tools);
    expect(events).toEqual([windows('Exclamation'), 'wait 300', windows('Exclamation'), 'wait 300', windows('Exclamation')]);
  });

  it('rings the terminal bell three times elsewhere', async () => {
    const { tools, events } = machine('linux');
    await warningSound(tools);
    expect(events).toEqual(['bell', 'wait 300', 'bell', 'wait 300', 'bell']);
  });

  it('carries on quietly when a sound cannot play', async () => {
    const { tools } = machine('darwin', true);
    await expect(warningSound(tools)).resolves.toBeUndefined();
  });
});

describe('the success sound', () => {
  it('plays fireworks on a Mac: Pop three times, then Hero', async () => {
    const { tools, events } = machine('darwin');
    await successSound(tools);
    const pop = `afplay ${SOUNDS}/Pop.aiff`;
    expect(events).toEqual([pop, 'wait 150', pop, 'wait 150', pop, 'wait 150', `afplay ${SOUNDS}/Hero.aiff`]);
  });

  it("plays Windows' Asterisk once", async () => {
    const { tools, events } = machine('win32');
    await successSound(tools);
    expect(events).toEqual([windows('Asterisk')]);
  });

  it('rings the terminal bell once elsewhere', async () => {
    const { tools, events } = machine('linux');
    await successSound(tools);
    expect(events).toEqual(['bell']);
  });

  it('carries on quietly when a sound cannot play', async () => {
    const { tools } = machine('win32', true);
    await expect(successSound(tools)).resolves.toBeUndefined();
  });
});
