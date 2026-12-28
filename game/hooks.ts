// The hooks that make an AI coding tool keep to Hands-On, starting with Claude Code (shyden-labs/hands-on#30).
// Each takes the machine as plain functions, so the script that runs them (hooks/claude-code.mjs) stays thin.

import type { Mode } from './types.ts';

/** Where the session's mode is saved for the other hooks, under the player's home: `auto`, `partial` or `full`. */
export const MODE_FILE = '.hands-on/mode';
const MODES = new Set<string>(['auto', 'partial', 'full'] satisfies Mode[]);
/** Where a Claude Code session's own mode is, under the player's home, for a player who runs several at once. */
const SESSION_MODES = '.claude/run/hands-on';

/** The player's machine, as the hooks see it. `read` gives '' for a file that is not there. */
export interface Machine {
  root: string;
  home: string;
  read: (path: string) => string;
  save: (path: string, text: string) => void;
  remove: (path: string) => void;
}

/** Whether a word names a mode. */
export function isMode(word: unknown): word is Mode {
  return typeof word === 'string' && MODES.has(word);
}

/**
 * The mode of the session recording a result (shyden-labs/hands-on#41): the session's own, else the last one saved, else
 * fully auto, as the skill says. `session` is Claude Code's id for it, or '' in any other tool.
 */
export function modeNow({ home, session, read }: Pick<Machine, 'home' | 'read'> & { session: string }): Mode {
  const own = /^[\w-]+$/.test(session) ? read(`${home}/${SESSION_MODES}/${session}`).trim() : '';
  return [own, read(`${home}/${MODE_FILE}`).trim()].find(isMode) ?? 'auto';
}

interface Choices {
  mode?: string;
  notify?: string;
  sound?: boolean;
}
/** What the wizard saved, or the skill's defaults when the player has not run it. */
function choicesOf({ root, read }: Machine): Choices {
  const saved = read(`${root}/choices.json`);
  return { mode: 'ask', notify: 'fully-auto', sound: true, ...(saved ? (JSON.parse(saved) as Choices) : {}) };
}

/**
 * What the AI is told at the start of a session or after a clear. A mode the player always wants is used without
 * asking and saved; otherwise the last session's mode is forgotten until the player answers.
 */
export function sessionStart(machine: Machine): string {
  const { root, home, save, remove } = machine;
  const { mode = 'ask' } = choicesOf(machine);
  const skill = `Hands-On: follow ${root}/skills/hands-on/SKILL.md, starting with its "Start of a session".`;
  if (MODES.has(mode)) {
    save(`${home}/${MODE_FILE}`, `${mode}\n`);
    return `${skill} This session is ${mode}, as the player chose: do not ask.`;
  }
  remove(`${home}/${MODE_FILE}`);
  return `${skill} Before any other work, ask how hands-on the player wants to be, then save the answer to ~/${MODE_FILE}.`;
}

/** Whether to show an alert that the AI needs the player, and whether to play its sound. */
export function alertFor(machine: Machine): { show: boolean; sound: boolean } {
  const { notify, sound } = choicesOf(machine);
  // A session whose mode is not chosen yet works as fully auto, as the skill says.
  const mode = machine.read(`${machine.home}/${MODE_FILE}`).trim() || 'auto';
  const show = notify === 'always' || (notify === 'fully-auto' && mode === 'auto');
  return { show, sound: show && sound === true };
}

/**
 * What the notification hook prints for Claude Code, and the sound it plays. The alert goes out as a desktop
 * notification sequence the terminal shows; the message is kept to one line with nothing that could end it early.
 */
export function alertOutput(
  alert: { show: boolean; sound: boolean },
  message: string,
  platform: string,
): { print: string; play?: [string, string[]] } {
  const mac = alert.sound && platform === 'darwin';
  const bell = alert.sound && !mac ? '\u0007' : '';
  const line = message.replaceAll(/[\p{Cc};]/gu, ' ');
  const shown = alert.show ? `\u001b]777;notify;Hands-On;${line}\u0007` : '';
  const sequence = shown + bell;
  return {
    print: sequence ? JSON.stringify({ terminalSequence: sequence }) : '',
    ...(mac && { play: ['afplay', ['/System/Library/Sounds/Glass.aiff']] as [string, string[]] }),
  };
}

type Handler = { type: string; command: string; timeout?: number };
type Group = { matcher?: string; hooks: Handler[] };
/** A settings file holding hooks, in the shape Claude Code and Codex share. */
export interface HooksFile {
  hooks?: Record<string, Group[]>;
}
interface Settings extends HooksFile {
  preferredNotifChannel?: string;
}

/** Adds a group of hooks to each event, keeping those already there; one whose command is there already is left out. */
export function addHooks(file: HooksFile, groups: Record<string, Group>): void {
  const hooks = (file.hooks ??= {});
  for (const [event, group] of Object.entries(groups)) {
    const there = (hooks[event] ??= []);
    const command = group.hooks[0]?.command;
    if (!there.some((g) => g.hooks.some((h) => h.command === command))) there.push(group);
  }
}

/**
 * Adds the Hands-On hooks to Claude Code's settings for every project, keeping everything already there, and turns
 * off Claude Code's own alerts: a hook cannot stop them, so the Hands-On hook alone decides when the player hears one.
 * Gives what to tell the player.
 */
export function installClaudeCode({ root, home, read, save }: Pick<Machine, 'root' | 'home' | 'read' | 'save'>): string[] {
  const path = `${home}/.claude/settings.json`;
  const before = read(path);
  const settings = (before ? JSON.parse(before) : {}) as Settings;
  const script = (what: string) => [{ type: 'command', command: `node "${root}/hooks/claude-code.mjs" ${what}` }];
  addHooks(settings, {
    SessionStart: { matcher: 'startup|clear', hooks: script('session-start') },
    Notification: { hooks: script('notify') },
  });
  settings.preferredNotifChannel = 'notifications_disabled';
  save(path, `${JSON.stringify(settings, null, 2)}\n`);
  return ["Claude Code's own alerts are off: Hands-On alerts you when your choices allow it."];
}

/** The message in the event Claude Code sends a notification hook on stdin, or a plain line when it has none. */
export function messageOf(stdin: string): string {
  const { message } = (stdin ? JSON.parse(stdin) : {}) as { message?: unknown };
  return typeof message === 'string' ? message : 'Claude needs you';
}
