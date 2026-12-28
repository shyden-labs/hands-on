// The warning, the wait, the yes and the backup before Hands-On changes how the player's AI behaves
// (shyden-labs/hands-on#165; Shyden, 2026-12-13: "display a warning and get the user to confirm it ... make it really
// stand out and wait several seconds ... make sure they understand that the action cannot be reversed so they should
// make a backup. We should automatically make a backup for them too. at the end, tell them what we backed up and where").
import { codexFiles } from './codex.ts';
import { copilotHooks } from './copilot.ts';
import { cursorHooks } from './cursor.ts';
import { geminiSettings } from './gemini.ts';
import { isAbsolute, join, relative } from 'node:path';

/** A file the change writes, and where its copy was put: none when it did not exist. */
export interface Backup {
  path: string;
  copy: string | undefined;
}

/** What a no is answered with. */
export const LEFT_AS_IT_WAS = 'Your coding AI was left as it was. To add Hands-On to it later, run npm run settings in your copy.';

/** How long the warning stays before it takes an answer, in seconds. */
const WAIT = 5;

/** The files a change to this AI writes: its always-on instructions, and its settings for the hooks. */
export function aiFiles(ai: string, { home, env }: { home: string; env: Record<string, string | undefined> }): string[] {
  switch (ai) {
    case 'claude-code':
      return [join(home, '.claude', 'CLAUDE.md'), join(home, '.claude', 'settings.json')];
    case 'codex':
      return Object.values(codexFiles({ home, env }));
    // Antigravity CLI reads the same always-on file (antigravity.google/docs/rules).
    case 'gemini-cli':
      return [join(home, '.gemini', 'GEMINI.md'), geminiSettings(home)];
    case 'antigravity':
      return [join(home, '.gemini', 'GEMINI.md')];
    case 'copilot':
      return [join(home, '.copilot', 'instructions', 'hands-on.instructions.md'), copilotHooks({ home, env })];
    case 'cursor':
      return [join(home, '.cursor', 'rules', 'hands-on.mdc'), cursorHooks(home)];
    default:
      return [];
  }
}

/** A path as the player knows it: ~ for the home folder. */
const shown = (path: string, home: string) => {
  const inside = relative(home, path);
  return inside && !inside.startsWith('..') && !isAbsolute(inside) ? join('~', inside) : path;
};

/** The art beside the heading: a warning triangle, and WARNING in block letters (drawn for Hands-On), row by row. */
const ART: [triangle: string, letters: string][] = [
  ['    /\\', '█   █   ███   ████   █   █  ███  █   █   ████'],
  ['   /  \\', '█   █  █   █  █   █  ██  █   █   ██  █  █    '],
  ['  / !! \\', '█ █ █  █████  ████   █ █ █   █   █ █ █  █  ██'],
  [' /  !!  \\', '██ ██  █   █  █  █   █  ██   █   █  ██  █   █'],
  ['/___..___\\', '█   █  █   █  █   █  █   █  ███  █   █   ███ '],
];

/**
 * The warning Shyden chose on 2026-12-13 (design A, shyden-labs/hands-on#167): CAUTION tape above and below a box in
 * bold white on red, with a warning triangle beside WARNING in block letters. Plain characters, so it shows in every
 * terminal; with no colour (no-color.org: NO_COLOR, or TERM=dumb) the tape and the box keep their words.
 */
function warning(lines: string[], env: Record<string, string | undefined>): string[] {
  const colour = !env['NO_COLOR'] && env['TERM'] !== 'dumb';
  const ESC = String.fromCharCode(27);
  const paint = (code: string, text: string) => (colour ? `${ESC}[${code}m${text}${ESC}[0m` : text);
  const art = ART.map(([triangle, letters]) => `${triangle.padEnd(13)}${letters}`);
  const body = [...art, '', `${' '.repeat(13)}WARNING: PRE-RELEASE SOFTWARE`, '', ...lines];
  const width = Math.max(...body.map((line) => line.length)) + 4;
  const segment = '  CAUTION  ';
  const tape = paint(
    '1',
    // As wide as the box: the last piece of tape is cut to fit.
    Array.from({ length: Math.ceil(width / segment.length) }, (_, at) =>
      paint(at % 2 ? '93;40' : '30;43', segment.slice(0, width - at * segment.length)),
    ).join(''),
  );
  return [tape, ...['', ...body, ''].map((line) => paint('1;97;41', `  ${line.padEnd(width - 2)}`)), tape];
}

/** Shows the warning, waits, and asks until it gets a yes or a no: whether the player said yes. */
export async function agreeToChange(
  {
    env,
    home,
    say,
    ask,
    pause,
    sound,
  }: {
    env: Record<string, string | undefined>;
    home: string;
    say: (line: string) => void;
    ask: (question: string) => Promise<string>;
    pause: (seconds: number) => Promise<void>;
    /** The warning's sound, when the player has sound on. */
    sound?: (() => Promise<void>) | undefined;
  },
  files: string[],
): Promise<boolean> {
  say('');
  for (const line of warning(
    [
      'Hands-On is a pre-release: it is likely to contain bugs, and a bug',
      "could be fatal to your coding AI's setup or your work.",
      'Do not run it on production systems, or on a computer whose work you',
      'cannot afford to lose.',
      '',
      'This step changes how your coding AI behaves in every project.',
      'Hands-On adds itself to these files:',
      ...files.map((file) => `  ${shown(file, home)}`),
      '',
      'Hands-On cannot undo this. A backup of these files is made first, and',
      'you are told where it is at the end: make a copy of your own too.',
    ],
    env,
  ))
    say(line);
  // Drawn to it by sound as it shows, when the player has sound on (shyden-labs/hands-on#167).
  if (sound) await sound();
  say('');
  say(`Read it first: you can answer in ${WAIT} seconds.`);
  await pause(WAIT);
  for (;;) {
    const answer = (await ask('Accept this warning and continue? (y/n) ')).trim().toLowerCase();
    if (['y', 'yes'].includes(answer)) return true;
    if (['n', 'no'].includes(answer)) return false;
    say('This one needs an answer: type y or n.');
  }
}

/** Where a file's copy goes in this backup: its path under the home folder, or its whole path when outside it. */
function copyOf(path: string, folder: string, home: string): string {
  const inside = relative(home, path);
  return join(
    folder,
    inside && !inside.startsWith('..') && !isAbsolute(inside) ? inside : path.replace(/^[A-Za-z]:/, '').replace(/^[\\/]+/, ''),
  );
}

/** Copies each file that exists before it is changed, into one folder for this change, named for the time. */
export function backUp(
  {
    home,
    now,
    read,
    exists,
    save,
  }: {
    home: string;
    now: Date;
    read: (path: string) => string;
    exists: (path: string) => boolean;
    save: (path: string, text: string) => void;
  },
  files: string[],
): Backup[] {
  const folder = join(
    home,
    '.hands-on',
    'backups',
    now
      .toISOString()
      .replace(/\.\d+Z$/, 'Z')
      .replaceAll(':', '-'),
  );
  return files.map((path) => {
    if (!exists(path)) return { path, copy: undefined };
    const copy = copyOf(path, folder, home);
    save(copy, read(path));
    return { path, copy };
  });
}

/** What was backed up, where, and how to put it back; and which files are new. */
export function backupReport(backups: Backup[], home: string): string[] {
  const kept = backups.filter((backup): backup is { path: string; copy: string } => backup.copy !== undefined);
  const added = backups.filter((backup) => backup.copy === undefined);
  return [
    ...(kept.length ? ['Backed up before the change:'] : []),
    ...kept.flatMap(({ path, copy }) => [
      `  ${shown(path, home)}`,
      `    copy: ${shown(copy, home)}`,
      `    to put it back: cp "${copy}" "${path}"`,
    ]),
    ...(added.length ? ['New, so nothing to back up (to undo, delete it):'] : []),
    ...added.map(({ path }) => `  ${shown(path, home)}`),
  ];
}
