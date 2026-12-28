// The Hands-On hooks for Cursor, now Grok Build (shyden-labs/hands-on#32), from its own documentation, read 2026-12-20:
// docs.grok.com/build/agents-window/hooks. User hooks run from ~/.cursor, and on Windows through PowerShell.
import { join } from 'node:path';
import type { Machine } from './hooks.ts';

interface Entry {
  command: string;
  [setting: string]: unknown;
}
interface CursorHooks {
  version?: number;
  hooks?: Record<string, Entry[]>;
  [setting: string]: unknown;
}

/** Cursor's hooks file for every project. */
export const cursorHooks = (home: string): string => join(home, '.cursor', 'hooks.json');

/**
 * Adds the Hands-On hooks to Cursor for every project, keeping those already there. Cursor has no event for a permission
 * prompt, so the alert comes when a turn ends. Gives what to tell the player.
 */
export function installCursor({ root, home, read, save }: Pick<Machine, 'root' | 'home' | 'read' | 'save'>): string[] {
  const path = cursorHooks(home);
  const before = read(path);
  const file = (before ? JSON.parse(before) : {}) as CursorHooks;
  file.version ??= 1;
  const hooks = (file.hooks ??= {});
  const ours = { sessionStart: 'session-start', stop: 'notify' };
  for (const [event, what] of Object.entries(ours)) {
    const command = `node "${root}/hooks/cursor.mjs" ${what}`;
    const there = (hooks[event] ??= []);
    if (!there.some((entry) => entry.command === command)) there.push({ command, timeout: 10 });
  }
  save(path, `${JSON.stringify(file, null, 2)}\n`);
  return ["Turn off Cursor's own notifications in its settings, so only Hands-On alerts you: no file or hook here can."];
}

/** What the session-start hook prints for Cursor to add to the session. */
export const cursorContext = (text: string): string => JSON.stringify({ additional_context: text });

/** Why Cursor needs the player when a turn ends, or undefined when the player stopped it themselves. */
export function cursorMessage(stdin: string): string | undefined {
  const { status } = (stdin ? JSON.parse(stdin) : {}) as { status?: unknown };
  if (status === 'aborted') return undefined;
  if (status === 'completed') return 'Cursor has finished its turn';
  if (status === 'error') return 'Cursor stopped on an error';
  return 'Cursor needs you';
}
