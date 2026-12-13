// The warning's sound (shyden-labs/hands-on#167). Shyden heard macOS's Basso on 2026-12-13 ("that warning sound was
// pathetic. i don't feel warned by that") and chose the BIOS beeps: three sharp 1,000 Hz beeps in sounds/warning.wav,
// made by scripts/make-sounds.mjs, so every system plays the same sound. A program cannot reach the computer's own
// speaker. A sound that cannot play is skipped: it only draws attention, and never stops a step.
import { join } from 'node:path';

/** What playing a sound needs: the system, the copy's folder, a command runner, the terminal bell and a wait. */
export interface SoundTools {
  platform: string;
  root: string;
  run: (command: string, args: string[]) => string;
  bell: () => void;
  wait: (ms: number) => Promise<void>;
}

/** The first of these ways to play that works; whether one did. */
function first(run: SoundTools['run'], ways: [string, string[]][]): boolean {
  for (const [command, args] of ways) {
    try {
      run(command, args);
      return true;
    } catch {
      // The next way, if there is one.
    }
  }
  return false;
}

/** The BIOS beeps: macOS afplay, Windows' own sound player, Linux paplay or aplay, else the terminal bell three times. */
export async function warningSound(tools: SoundTools): Promise<void> {
  const file = join(tools.root, 'sounds', 'warning.wav');
  const ways: Record<string, [string, string[]][]> = {
    darwin: [['afplay', [file]]],
    win32: [['powershell', ['-NoProfile', '-NonInteractive', '-Command', `(New-Object System.Media.SoundPlayer '${file}').PlaySync()`]]],
  };
  const played = first(
    tools.run,
    ways[tools.platform] ?? [
      ['paplay', [file]],
      ['aplay', ['-q', file]],
    ],
  );
  if (played || tools.platform in ways) return;
  // Three bells, each after the last has sounded.
  tools.bell();
  await tools.wait(300);
  tools.bell();
  await tools.wait(300);
  tools.bell();
}
