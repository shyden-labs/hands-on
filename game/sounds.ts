// The warning's and the finish's sounds (shyden-labs/hands-on#167, shyden-labs/hands-on#168), chosen by Shyden on 2026-12-13 after hearing
// them on his Mac. A program cannot reach the computer's own speaker, so each system's own sounds, or the terminal bell
// where there are none to call on. A sound that cannot play is skipped: it only draws attention, and never stops a step.

/** What playing a sound needs: the system, a command runner, the terminal bell and a wait. */
export interface SoundTools {
  platform: string;
  run: (command: string, args: string[]) => string;
  bell: () => void;
  wait: (ms: number) => Promise<void>;
}

const MAC = '/System/Library/Sounds';

/** One sound: a macOS system sound, a Windows system sound, or the terminal bell. */
function once({ platform, run, bell }: SoundTools, mac: string, windows: string): void {
  try {
    if (platform === 'darwin') run('afplay', [`${MAC}/${mac}.aiff`]);
    else if (platform === 'win32')
      run('powershell', ['-NoProfile', '-NonInteractive', '-Command', `[System.Media.SystemSounds]::${windows}.Play()`]);
    else bell();
  } catch {
    // Skipped: see the note at the top.
  }
}

/** The same sound a number of times, a pause apart. */
async function times(tools: SoundTools, count: number, gap: number, mac: string, windows: string): Promise<void> {
  for (let n = 1; n <= count; n += 1) {
    once(tools, mac, windows);
    if (n < count) await tools.wait(gap);
  }
}

/** The warning's sound, three times: macOS Basso, Windows Exclamation, elsewhere the terminal bell. */
export function warningSound(tools: SoundTools): Promise<void> {
  return times(tools, 3, 300, 'Basso', 'Exclamation');
}

/** The finish's sound: on a Mac fireworks (Pop three times, then Hero), Windows Asterisk, elsewhere the bell once. */
export async function successSound(tools: SoundTools): Promise<void> {
  if (tools.platform === 'darwin') {
    await times(tools, 3, 150, 'Pop', 'Asterisk');
    await tools.wait(150);
    once(tools, 'Hero', 'Asterisk');
  } else once(tools, 'Hero', 'Asterisk');
}
