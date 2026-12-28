// The Hands-On hooks for Gemini CLI (shyden-labs/hands-on#33), from its own documentation, read 2026-12-20:
// github.com/google-gemini/gemini-cli, docs/hooks/index.md, docs/hooks/reference.md and docs/reference/configuration.md.
// On Windows it runs hooks through PowerShell, which never runs a program from the current folder by its bare name.
import { join } from 'node:path';
import { addHooks, type HooksFile, type Machine } from './hooks.ts';

interface Settings extends HooksFile {
  general?: Record<string, unknown>;
}

/** Gemini CLI's settings for every project, where its hooks live too. */
export const geminiSettings = (home: string): string => join(home, '.gemini', 'settings.json');

/**
 * Adds the Hands-On hooks to Gemini CLI for every project, keeping the settings and hooks already there, and turns off
 * its own alerts, so the Hands-On hook alone decides when the player hears one. Gives what to tell the player.
 */
export function installGemini({ root, home, read, save }: Pick<Machine, 'root' | 'home' | 'read' | 'save'>): string[] {
  const path = geminiSettings(home);
  const before = read(path);
  let settings: Settings;
  try {
    settings = (before ? JSON.parse(before) : {}) as Settings;
  } catch {
    // Gemini CLI allows comments in its settings, and writing the file back would lose them.
    return [`The Hands-On hooks are not installed: ${path} has comments or other text that is not plain JSON, which would be lost.`];
  }
  // Gemini CLI waits for a hook for a minute unless told, and counts in milliseconds: ten seconds is plenty.
  const script = (what: string) => [{ type: 'command', command: `node "${root}/hooks/gemini.mjs" ${what}`, timeout: 10_000 }];
  // No matcher: Gemini CLI matches a session's source exactly, and the hook itself leaves a resumed session alone.
  addHooks(settings, {
    SessionStart: { hooks: script('session-start') },
    Notification: { hooks: script('notify') },
    AfterAgent: { hooks: script('notify') },
  });
  settings.general = { ...settings.general, enableNotifications: false };
  save(path, `${JSON.stringify(settings, null, 2)}\n`);
  return ["Gemini CLI's own alerts are off: Hands-On alerts you when your choices allow it."];
}

/** What the session-start hook prints for Gemini CLI to add to the session. */
export const geminiContext = (text: string): string =>
  JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } });

/** Whether the session goes on from before, so the player was asked already. */
export function geminiResumes(stdin: string): boolean {
  const { source } = (stdin ? JSON.parse(stdin) : {}) as { source?: unknown };
  return source === 'resume';
}

/** Why Gemini CLI needs the player, from the event it sends the hook. What it wrote is left out of the alert. */
export function geminiMessage(stdin: string): string {
  const { hook_event_name: event } = (stdin ? JSON.parse(stdin) : {}) as { hook_event_name?: unknown };
  if (event === 'Notification') return 'Gemini CLI needs your permission';
  if (event === 'AfterAgent') return 'Gemini CLI has finished its turn';
  return 'Gemini CLI needs you';
}
