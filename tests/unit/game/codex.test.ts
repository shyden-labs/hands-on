// The Hands-On hooks for OpenAI Codex (shyden-labs/hands-on#31), from its own documentation, read 2026-12-19:
// learn.chatgpt.com/docs/hooks and learn.chatgpt.com/docs/config-file/config-reference.
import { describe, expect, it } from 'vitest';
import { codexFiles, codexMessage, desktopAlert, installCodex, withoutOwnAlerts } from '../../../game/codex.ts';

const ROOT = '/code/hands-on';
const HOME = '/home/ada';
const HOOKS = `${HOME}/.codex/hooks.json`;
const CONFIG = `${HOME}/.codex/config.toml`;

/** Installs into a machine with these files on it. */
function install(files: Record<string, string> = {}, env: Record<string, string> = {}, times = 1) {
  const disk = new Map(Object.entries(files));
  const tools = {
    root: ROOT,
    home: HOME,
    env,
    read: (path: string) => disk.get(path) ?? '',
    save: (path: string, text: string) => void disk.set(path, text),
  };
  let said: string[] = [];
  for (let i = 0; i < times; i++) said = installCodex(tools);
  return { disk, said: said.join('\n') };
}
const command = (what: string) => ({ type: 'command', command: `node "${ROOT}/hooks/codex.mjs" ${what}`, timeout: 10 });

describe("Codex's files", () => {
  it('are in ~/.codex', () => {
    expect(codexFiles({ home: HOME, env: {} })).toEqual({ instructions: `${HOME}/.codex/AGENTS.md`, hooks: HOOKS, config: CONFIG });
  });
  it('are in CODEX_HOME when it is set', () => {
    expect(codexFiles({ home: HOME, env: { CODEX_HOME: '/opt/codex' } })).toEqual({
      instructions: '/opt/codex/AGENTS.md',
      hooks: '/opt/codex/hooks.json',
      config: '/opt/codex/config.toml',
    });
  });
});

describe('installing the hooks', () => {
  it('runs one at the start of a session and after a clear, and one when Codex needs the player', () => {
    expect(JSON.parse(install().disk.get(HOOKS) ?? '{}')).toEqual({
      hooks: {
        SessionStart: [{ matcher: 'startup|clear', hooks: [command('session-start')] }],
        PermissionRequest: [{ hooks: [command('notify')] }],
        Stop: [{ hooks: [command('notify')] }],
      },
    });
  });
  it("never runs a node from the project's folder on Windows, where Codex starts a hook and cmd looks first", () => {
    const { hooks } = JSON.parse(install({}, { OS: 'Windows_NT' }).disk.get(HOOKS) ?? '{}') as {
      hooks: Record<string, { hooks: { command: string }[] }[]>;
    };
    const line = (what: string) => `set NoDefaultCurrentDirectoryInExePath=1&& node "${ROOT}/hooks/codex.mjs" ${what}`;
    expect(Object.values(hooks).flatMap((groups) => groups.flatMap((g) => g.hooks.map((h) => h.command)))).toEqual([
      line('session-start'),
      line('notify'),
      line('notify'),
    ]);
  });
  it('keeps the hooks already there, and adds its own once however often it runs', () => {
    const theirs = { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo hi', timeout: 3 }] }], PreToolUse: [] } };
    const saved = JSON.parse(install({ [HOOKS]: JSON.stringify(theirs) }, {}, 2).disk.get(HOOKS) ?? '{}') as {
      hooks: Record<string, unknown[]>;
    };
    expect(saved.hooks['Stop']).toEqual([...theirs.hooks.Stop, { hooks: [command('notify')] }]);
    expect(saved.hooks['PreToolUse']).toEqual([]);
    expect(saved.hooks['SessionStart']).toHaveLength(1);
  });
  it("turns off Codex's own alerts, says so, and says the hooks must be trusted in Codex first", () => {
    const { disk, said } = install({ [CONFIG]: 'model = "gpt"\n' });
    expect(disk.get(CONFIG)).toBe('model = "gpt"\n\n[tui]\nnotifications = false\n');
    expect(said).toContain("Codex's own alerts are off");
    expect(said).toContain('type /hooks');
  });
  it('leaves settings it cannot change safely as they were, and says what to change by hand', () => {
    const before = 'tui = { theme = "dark" }\n';
    const { disk, said } = install({ [CONFIG]: before });
    expect(disk.get(CONFIG)).toBe(before);
    expect(said).toContain(`set notifications to false for tui in ${CONFIG}`);
    expect(said).not.toContain('alerts are off');
    expect(said).toContain('type /hooks');
  });
});

describe("turning off Codex's own alerts in config.toml", () => {
  it.each([
    ['an empty file', '', '[tui]\nnotifications = false\n'],
    ['a file with no tui table', 'model = "x"', 'model = "x"\n\n[tui]\nnotifications = false\n'],
    ['a tui table without the setting', '[tui]\ntheme = "a"\n\n[b]\nc = 1\n', '[tui]\nnotifications = false\ntheme = "a"\n\n[b]\nc = 1\n'],
    ['the setting on', '[tui] # mine\nnotifications = true # loud\n', '[tui] # mine\nnotifications = false\n'],
    ['the setting as a list', '[tui]\nnotifications = ["agent-turn-complete"]\n', '[tui]\nnotifications = false\n'],
    ['the setting already off', '[tui]\nnotifications = false\n', '[tui]\nnotifications = false\n'],
    ['only a table inside tui', '[tui.presets.1]\nlabel = "a"\n', '[tui.presets.1]\nlabel = "a"\n\n[tui]\nnotifications = false\n'],
    ['the same setting in another table', '[a]\nnotifications = true\n', '[a]\nnotifications = true\n\n[tui]\nnotifications = false\n'],
    ['Windows line ends', '[tui]\r\nnotifications = true\r\n', '[tui]\r\nnotifications = false\r\n'],
  ])('changes %s', (_what, before, after) => {
    expect(withoutOwnAlerts(before)).toBe(after);
  });
  it.each([
    ['a list over several lines', '[tui]\nnotifications = [\n  "agent-turn-complete",\n]\n'],
    ['another list over several lines, which can hide the setting', '[tui]\nx = [\n  [1],\n]\nnotifications = true\n'],
    ['a value it does not know', '[tui]\nnotifications = "loud"\n'],
    ['text over several lines', '[tui]\nx = """\n[a]\n"""\nnotifications = true\n'],
    ['an inline table', 'tui = { notifications = true }\n'],
    ['a dotted setting', 'tui.notifications = true\n'],
    ['a quoted name', '["tui"]\nnotifications = true\n'],
  ])('leaves %s alone, as a wrong edit would stop Codex starting', (_what, before) => {
    expect(withoutOwnAlerts(before)).toBeUndefined();
  });
});

describe('what the alert says', () => {
  it.each([
    ['{"hook_event_name":"PermissionRequest","tool_name":"Bash"}', 'Codex needs your permission'],
    ['{"hook_event_name":"Stop","last_assistant_message":"private"}', 'Codex has finished its turn'],
    ['', 'Codex needs you'],
  ])('for %s', (event, message) => {
    expect(codexMessage(event)).toBe(message);
  });
});

describe('the desktop alert, which Codex has no way to show for a hook', () => {
  it('is a macOS notification, with its sound', () => {
    expect(desktopAlert({ show: true, sound: true }, 'Hi', 'darwin')).toEqual({
      command: '/usr/bin/osascript',
      args: ['-e', 'display notification "Hi" with title "Hands-On" sound name "Glass"'],
    });
  });
  it('is silent when the sound is off', () => {
    expect(desktopAlert({ show: true, sound: false }, 'Hi', 'darwin')?.args[1]).toBe('display notification "Hi" with title "Hands-On"');
    expect(desktopAlert({ show: true, sound: false }, 'Hi', 'linux')).toEqual({ command: 'notify-send', args: ['Hands-On', 'Hi'] });
  });
  it('is a desktop notification on Linux, with its sound', () => {
    expect(desktopAlert({ show: true, sound: true }, 'Hi', 'linux')).toEqual({
      command: 'notify-send',
      args: ['--hint=string:sound-name:message-new-instant', 'Hands-On', 'Hi'],
    });
  });
  it('is a balloon on Windows, with the beep only when the sound is on', () => {
    const loud = desktopAlert({ show: true, sound: true }, 'Hi', 'win32');
    expect(loud?.args.at(-1)).toContain("ShowBalloonTip(5000, 'Hands-On', 'Hi'");
    expect(loud?.args.at(-1)).toContain('SystemSounds');
    expect(desktopAlert({ show: true, sound: false }, 'Hi', 'win32')?.args.at(-1)).not.toContain('SystemSounds');
  });
  it("runs Windows's own PowerShell by its full path, as a hook starts in a folder that may hold another one", () => {
    const command = (env: Record<string, string>) => desktopAlert({ show: true, sound: true }, 'Hi', 'win32', env)?.command;
    expect(command({ SystemRoot: String.raw`D:\Win` })).toBe(String.raw`D:\Win\System32\WindowsPowerShell\v1.0\powershell.exe`);
    expect(command({})).toBe(String.raw`C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`);
  });
  it('is nothing when the choices allow none', () => {
    expect(desktopAlert({ show: false, sound: false }, 'Hi', 'darwin')).toBeUndefined();
  });
});
