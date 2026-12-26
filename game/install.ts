// Which coding AIs Hands-On has hooks for, and installing them (shyden-labs/hands-on#30, shyden-labs/hands-on#31, shyden-labs/hands-on#32).
import { codexFiles, installCodex } from './codex.ts';
import { cursorHooks, installCursor } from './cursor.ts';
import { installClaudeCode, type Machine } from './hooks.ts';

type Tools = Pick<Machine, 'root' | 'home' | 'read' | 'save'> & { env: Record<string, string | undefined> };

/** The installer for each coding AI that has hooks. Each gives what to tell the player. */
const INSTALLERS = new Map<string, (tools: Tools) => string[]>([
  ['claude-code', installClaudeCode],
  ['codex', installCodex],
  ['cursor', installCursor],
]);

/** Whether Hands-On has hooks for this AI. */
export const hasHooks = (ai: string): boolean => INSTALLERS.has(ai);

/** Installs this AI's hooks, if it has any, and gives what to tell the player. */
export const installHooks = (ai: string, tools: Tools): string[] => INSTALLERS.get(ai)?.(tools) ?? [];

/** Whether an earlier setup, from before this AI had hooks, still needs them: new files to warn about and back up. */
export function lacksHooks(ai: string, tools: Tools): boolean {
  const hooks = new Map([
    ['codex', codexFiles(tools).hooks],
    ['cursor', cursorHooks(tools.home)],
  ]).get(ai);
  return hooks !== undefined && !tools.read(hooks).includes(`hooks/${ai}.mjs`);
}
