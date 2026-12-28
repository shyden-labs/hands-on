// The Hands-On hooks for GitHub Copilot in VS Code (shyden-labs/hands-on#34), from its own documentation, read 2026-12-20:
// code.visualstudio.com/docs/agent-customization/hooks and docs.github.com/en/copilot/reference/hooks-reference.
// VS Code's Copilot and Local sessions and Copilot CLI all read user hook files from the same folder.
import { join } from 'node:path';
import type { Machine } from './hooks.ts';

type Home = Pick<Machine, 'home'> & { env: Record<string, string | undefined> };

/** The hooks file of Hands-On's own, in Copilot's user hooks folder: ~/.copilot unless COPILOT_HOME says otherwise. */
export const copilotHooks = ({ home, env }: Home): string => join(env['COPILOT_HOME'] ?? join(home, '.copilot'), 'hooks', 'hands-on.json');

/**
 * Writes the Hands-On hooks file for Copilot in every project. It is Hands-On's own, so the player's other hook files
 * are never touched. Each hook runs from Hands-On's own folder: a project's folder may hold a program named node, and
 * Windows looks there first. Gives what to tell the player.
 */
export function installCopilot(tools: Pick<Machine, 'root' | 'save'> & Home): string[] {
  const { root, save } = tools;
  const hook = (what: string) => ({ type: 'command', command: `node "${root}/hooks/copilot.mjs" ${what}`, cwd: root, timeout: 10 });
  const file = {
    version: 1,
    hooks: {
      SessionStart: [hook('session-start')],
      notification: [{ matcher: 'permission_prompt', ...hook('notify') }],
      Stop: [hook('notify')],
    },
  };
  save(copilotHooks(tools), `${JSON.stringify(file, null, 2)}\n`);
  return ["Turn off Copilot's own notifications in its settings, so only Hands-On alerts you: no file or hook here can."];
}

/** What the session-start hook prints, in the form each of VS Code's sessions reads. */
export const copilotContext = (text: string): string =>
  JSON.stringify({ additionalContext: text, hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } });

/** Whether the session goes on from before, so the player was asked already. */
export function copilotResumes(stdin: string): boolean {
  const { source } = (stdin ? JSON.parse(stdin) : {}) as { source?: unknown };
  return source === 'resume';
}

/** Why Copilot needs the player, from the event it sends the hook. What it wrote is left out of the alert. */
export function copilotMessage(stdin: string): string {
  const event = (stdin ? JSON.parse(stdin) : {}) as { notification_type?: unknown; hook_event_name?: unknown };
  if (event.notification_type === 'permission_prompt') return 'Copilot needs your permission';
  if (event.hook_event_name === 'Stop') return 'Copilot has finished its turn';
  return 'Copilot needs you';
}
