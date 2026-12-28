// The desktop alert for the coding AIs that cannot show one for a hook (shyden-labs/hands-on#31, shyden-labs/hands-on#32).

/**
 * The command that shows the player a desktop alert, or undefined when their choices allow none. The AI reads what a hook
 * prints, so the alert goes through the system's own notifier. `message` is one of Hands-On's own, so it needs no escaping.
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
