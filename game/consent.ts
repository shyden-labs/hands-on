// The warning, the wait, the yes and the backup before Hands-On changes how the player's AI behaves
// (shyden-labs/hands-on#165). Not written yet: its tests come first.

/** A file the change writes, and where its copy was put: none when it did not exist. */
export interface Backup {
  path: string;
  copy: string | undefined;
}

/** The files a change to this AI writes. */
export function aiFiles(ai: string, where: { home: string; env: Record<string, string | undefined> }): string[] {
  return [ai, where.home].slice(0, 0);
}

/** Shows the warning, waits, and asks: whether the player said yes. */
export function agreeToChange(
  tools: {
    env: Record<string, string | undefined>;
    home: string;
    say: (line: string) => void;
    ask: (question: string) => Promise<string>;
    pause: (seconds: number) => Promise<void>;
  },
  files: string[],
): Promise<boolean> {
  tools.say(files.join(''));
  return Promise.resolve(false);
}

/** Copies each file that exists before it is changed. */
export function backUp(
  tools: {
    home: string;
    now: Date;
    read: (path: string) => string;
    exists: (path: string) => boolean;
    save: (path: string, text: string) => void;
  },
  files: string[],
): Backup[] {
  return files.slice(0, 0).map((path) => ({ path, copy: tools.home }));
}

/** What was backed up, where, and how to put it back. */
export function backupReport(backups: Backup[], home: string): string[] {
  return backups.map(({ path }) => path + home).slice(0, 0);
}
