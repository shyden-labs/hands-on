// The Hands-On hooks for Cursor, now Grok Build (shyden-labs/hands-on#32), from its own documentation, read 2026-12-20:
// docs.grok.com/build/agents-window/hooks.
import { describe, expect, it } from 'vitest';
import { cursorContext, cursorMessage, installCursor } from '../../../game/cursor.ts';

const ROOT = '/code/hands-on';
const HOME = '/home/ada';
const HOOKS = `${HOME}/.cursor/hooks.json`;

/** Installs into a machine with these files on it. */
function install(files: Record<string, string> = {}, times = 1) {
  const disk = new Map(Object.entries(files));
  const tools = {
    root: ROOT,
    home: HOME,
    read: (path: string) => disk.get(path) ?? '',
    save: (path: string, text: string) => void disk.set(path, text),
  };
  let said: string[] = [];
  for (let i = 0; i < times; i++) said = installCursor(tools);
  return { saved: JSON.parse(disk.get(HOOKS) ?? '{}') as { version?: number; hooks: Record<string, unknown[]> }, said };
}
const ours = (what: string) => ({ command: `node "${ROOT}/hooks/cursor.mjs" ${what}`, timeout: 10 });

describe('installing the hooks', () => {
  it('runs one at the start of a session, and one when a turn ends', () => {
    expect(install().saved).toEqual({
      version: 1,
      hooks: { sessionStart: [ours('session-start')], stop: [ours('notify')] },
    });
  });
  it('keeps what is already there, and adds its own once however often it runs', () => {
    const theirs = { version: 1, hooks: { stop: [{ command: './audit.sh', loop_limit: 10 }], preCompact: [{ command: './a.sh' }] } };
    const { saved } = install({ [HOOKS]: JSON.stringify(theirs) }, 2);
    expect(saved.hooks).toEqual({ ...theirs.hooks, stop: [...theirs.hooks.stop, ours('notify')], sessionStart: [ours('session-start')] });
  });
  it("says to turn off Cursor's own notifications, as no file or hook can", () => {
    expect(install().said.join('\n')).toContain("Turn off Cursor's own notifications in its settings");
  });
});

it('gives the session its instructions as Cursor reads them', () => {
  expect(JSON.parse(cursorContext('Ask first.'))).toEqual({ additional_context: 'Ask first.' });
});

describe('what the alert says', () => {
  it.each([
    ['{"status":"completed"}', 'Cursor has finished its turn'],
    ['{"status":"error"}', 'Cursor stopped on an error'],
    ['', 'Cursor needs you'],
  ])('for %s', (event, message) => {
    expect(cursorMessage(event)).toBe(message);
  });
  it('is nothing when the player stopped the turn', () => {
    expect(cursorMessage('{"status":"aborted"}')).toBeUndefined();
  });
});
