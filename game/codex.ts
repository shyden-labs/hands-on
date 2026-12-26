// The Hands-On hooks for OpenAI Codex (shyden-labs/hands-on#31), from its own documentation, read 2026-12-19:
// learn.chatgpt.com/docs/hooks and learn.chatgpt.com/docs/config-file/config-reference.
import { join } from 'node:path';
import { addHooks, type HooksFile, type Machine } from './hooks.ts';

type Home = Pick<Machine, 'home'> & { env: Record<string, string | undefined> };

/** The files Hands-On writes for Codex, in the player's Codex folder: ~/.codex unless CODEX_HOME says otherwise. */
export function codexFiles({ home, env }: Home): { instructions: string; hooks: string; config: string } {
  const folder = env['CODEX_HOME'] ?? join(home, '.codex');
  return { instructions: join(folder, 'AGENTS.md'), hooks: join(folder, 'hooks.json'), config: join(folder, 'config.toml') };
}

/**
 * Codex's config.toml with its own alerts turned off, the rest as it was. Gives undefined when the setting is written in
 * a way this cannot change safely: a broken file would stop Codex starting, so the player changes that one by hand.
 */
export function withoutOwnAlerts(toml: string): string | undefined {
  if (/^\s*(?:tui\s*[.=]|\[?\s*["']tui["'])/m.test(toml)) return undefined;
  const lines = toml.split('\n');
  const table = lines.findIndex((line) => /^\s*\[\s*tui\s*\]/.test(line));
  if (table === -1) return `${toml.trim() ? `${toml.trimEnd()}\n\n` : ''}[tui]\nnotifications = false\n`;
  const end = lines[table]?.endsWith('\r') ? '\r' : '';
  const next = lines.findIndex((line, at) => at > table && /^\s*\[/.test(line));
  // A value over several lines can hold a line that looks like the next table, or hide the setting.
  const severalLines = /=\s*(?:\[(?!.*\]\s*(?:#.*)?$)|"""|''')/;
  if (lines.slice(table, next === -1 ? undefined : next).some((line) => severalLines.test(line))) return undefined;
  const setting = lines.findIndex((line, at) => at > table && (next === -1 || at < next) && /^\s*["']?notifications["']?\s*=/.test(line));
  const known = /=\s*(?:true|false|\[[^\]]*\])\s*(?:#.*)?$/;
  if (setting === -1) lines.splice(table + 1, 0, `notifications = false${end}`);
  else if (lines.some((line, at) => at === setting && known.test(line))) lines[setting] = `notifications = false${end}`;
  else return undefined;
  return lines.join('\n');
}

/**
 * Adds the Hands-On hooks to Codex for every project, keeping those already there, and turns off Codex's own alerts: a
 * hook cannot stop them, so the Hands-On hook alone decides when the player hears one. Codex has no notification event,
 * so it runs when Codex asks for approval and when a turn ends. Gives what to tell the player.
 */
export function installCodex(tools: Pick<Machine, 'root' | 'read' | 'save'> & Home): string[] {
  const { root, read, save } = tools;
  const { hooks, config } = codexFiles(tools);
  const before = read(hooks);
  const file = (before ? JSON.parse(before) : {}) as HooksFile;
  // On Windows, Codex runs a hook with cmd in the project's folder, where cmd looks for a program first: this stops it.
  const safely = tools.env['OS'] === 'Windows_NT' ? 'set NoDefaultCurrentDirectoryInExePath=1&& ' : '';
  // Codex waits for a hook before it asks the player, for 10 minutes unless told: ten seconds is plenty.
  const script = (what: string) => [{ type: 'command', command: `${safely}node "${root}/hooks/codex.mjs" ${what}`, timeout: 10 }];
  addHooks(file, {
    SessionStart: { matcher: 'startup|clear', hooks: script('session-start') },
    PermissionRequest: { hooks: script('notify') },
    Stop: { hooks: script('notify') },
  });
  save(hooks, `${JSON.stringify(file, null, 2)}\n`);
  const quiet = withoutOwnAlerts(read(config));
  if (quiet !== undefined) save(config, quiet);
  return [
    quiet === undefined
      ? `Codex's own alerts are still on: set notifications to false for tui in ${config}, so only Hands-On alerts you.`
      : "Codex's own alerts are off: Hands-On alerts you when your choices allow it.",
    'Codex runs a new hook only once you trust it: start codex, type /hooks, and trust the Hands-On ones.',
  ];
}

/** Why Codex needs the player, from the event it sends the hook on stdin. What Codex wrote is left out of the alert. */
export function codexMessage(stdin: string): string {
  const { hook_event_name: event } = (stdin ? JSON.parse(stdin) : {}) as { hook_event_name?: unknown };
  if (event === 'PermissionRequest') return 'Codex needs your permission';
  if (event === 'Stop') return 'Codex has finished its turn';
  return 'Codex needs you';
}

/**
 * The command that shows the player a desktop alert, or undefined when their choices allow none. Codex reads what a hook
 * prints, so the alert goes through the system's own notifier. `message` is one of codexMessage's, so it needs no escaping.
 * The notifiers are named in full, as a hook starts in the project's folder, where Windows looks for a command first.
 */
export function desktopAlert(
  alert: { show: boolean; sound: boolean },
  message: string,
  platform: string,
  env: Record<string, string | undefined> = {},
): { command: string; args: string[] } | undefined {
  if (!alert.show) return undefined;
  switch (platform) {
    case 'darwin': {
      const sound = alert.sound ? ' sound name "Glass"' : '';
      return { command: '/usr/bin/osascript', args: ['-e', `display notification "${message}" with title "Hands-On"${sound}`] };
    }
    case 'win32': {
      const sound = alert.sound ? '[System.Media.SystemSounds]::Asterisk.Play(); ' : '';
      const balloon =
        'Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $icon = New-Object System.Windows.Forms.NotifyIcon; ' +
        '$icon.Icon = [System.Drawing.SystemIcons]::Information; $icon.Visible = $true; ' +
        `${sound}$icon.ShowBalloonTip(5000, 'Hands-On', '${message}', 'Info'); Start-Sleep -Seconds 5; $icon.Dispose()`;
      const windows = env['SystemRoot'] ?? String.raw`C:\Windows`;
      return { command: String.raw`${windows}\System32\WindowsPowerShell\v1.0\powershell.exe`, args: ['-NoProfile', '-Command', balloon] };
    }
    default:
      return {
        command: 'notify-send',
        args: [...(alert.sound ? ['--hint=string:sound-name:message-new-instant'] : []), 'Hands-On', message],
      };
  }
}
