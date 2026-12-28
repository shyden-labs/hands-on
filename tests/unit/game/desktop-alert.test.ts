// The desktop alert for the coding AIs that cannot show one for a hook (shyden-labs/hands-on#31, shyden-labs/hands-on#32).
import { describe, expect, it } from 'vitest';
import { desktopAlert } from '../../../game/desktop-alert.ts';

describe('the desktop alert, for an AI that cannot show one for a hook', () => {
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
