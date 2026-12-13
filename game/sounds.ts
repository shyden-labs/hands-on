// The warning's and the finish's sounds (shyden-labs/hands-on#167, #168). Not written yet: its tests come first.

/** What playing a sound needs: the system, a command runner, the terminal bell and a wait. */
export interface SoundTools {
  platform: string;
  run: (command: string, args: string[]) => string;
  bell: () => void;
  wait: (ms: number) => Promise<void>;
}

/** The warning's sound, three times. */
export function warningSound(tools: SoundTools): Promise<void> {
  return tools.wait(0);
}

/** The finish's sound. */
export function successSound(tools: SoundTools): Promise<void> {
  return tools.wait(0);
}
