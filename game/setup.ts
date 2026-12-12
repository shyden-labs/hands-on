// The setup wizard's steps: makes a fresh copy of this repository belong to its new owner.

import { execFileSync } from 'node:child_process';
import { isOriginal } from './update.ts';

/**
 * Runs a command in the copy and keeps what it prints, so the wizard shows only its own messages. When the command
 * fails, what it said is the reason given.
 */
export function quietly(root: string): Wizard['run'] {
  return (command, args) => {
    try {
      return execFileSync(command, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (error) {
      const { stderr } = error as { stderr?: string };
      throw new Error(stderr?.trim() || (error as Error).message, { cause: error });
    }
  };
}

export interface Wizard {
  /** The new owner's time zone, such as Asia/Jakarta. */
  zone: string;
  ask: (question: string) => Promise<string>;
  say: (line: string) => void;
  write: (name: string, text: string) => void;
  /** Runs a command, and throws what it said if it fails. */
  run: (command: string, args: string[]) => string;
}

const FIRST = 'v0.1.0';
const because = (error: unknown) => (error as Error).message.trim();

async function askName({ ask }: Wizard): Promise<string> {
  for (;;) {
    const name = (await ask('What name should your page show? ')).trim();
    if (name) return name;
  }
}

function turnOnPages({ run }: Wizard): void {
  try {
    run('gh', ['api', '--method', 'POST', 'repos/{owner}/{repo}/pages', '-f', 'build_type=workflow']);
  } catch (error) {
    if (!because(error).includes('409')) throw error;
  }
}

/** The page's code comes from a release, and a fresh copy has none. */
function makeFirstRelease({ run }: Wizard): void {
  try {
    run('gh', ['release', 'view', FIRST]);
  } catch {
    run('gh', ['release', 'create', FIRST, '--title', FIRST, '--notes', 'The first version of this copy.']);
  }
}

/** One numbered menu: each choice's words and the value saved for it. The first is what Enter picks, when allowed. */
type Menu = readonly (readonly [words: string, value: string])[];

const AIS: Menu = [
  ['Claude Code', 'claude-code'],
  ['OpenAI Codex', 'codex'],
  ['Cursor', 'cursor'],
  ['Gemini CLI', 'gemini-cli'],
  ['GitHub Copilot', 'copilot'],
  ['Another coding AI', 'other'],
  ['A chat AI that reads no files', 'chat'],
];
const MODES: Menu = [
  ['Ask me at the start of every session', 'ask'],
  ['Always fully auto: the AI does the work', 'auto'],
  ['Always partially hands-on: I type the code that makes each test pass', 'partial'],
  ['Always fully hands-on: the AI only teaches and checks', 'full'],
];
const LIMITS: Menu = [
  ['Read and run checks', 'read-and-check'],
  ['Only read', 'read'],
  ['Run checks, and handle tickets, commits and pull requests', 'checks-and-paperwork'],
];
const NOTIFY: Menu = [
  ['Only in fully auto, when you may be away', 'fully-auto'],
  ['In every mode', 'always'],
  ['Never', 'never'],
];

/** Every numbered menu, by the key its answer is saved under in choices.json. */
export const CHOICES = { ai: AIS, mode: MODES, fullyHandsOn: LIMITS, notify: NOTIFY } as const;

/** Asks for one numbered choice until it gets one. With `enter`, pressing Enter picks the first. */
async function choose({ ask }: Wizard, question: string, menu: Menu, enter: boolean): Promise<string> {
  const lines = menu.map(([words], i) => `  ${i + 1}. ${words}${enter && i === 0 ? ' (press Enter)' : ''}`);
  for (;;) {
    const answer = (await ask(`${question}\n${lines.join('\n')}\nType its number: `)).trim();
    const first = menu[0]?.[1];
    if (!answer && enter && first) return first;
    const picked = /^\d+$/.test(answer) ? menu[Number(answer) - 1] : undefined;
    if (picked) return picked[1];
  }
}

/** Asks a yes or no question until it gets one; Enter means yes. */
async function yes({ ask }: Wizard, question: string): Promise<boolean> {
  for (;;) {
    const answer = (await ask(`${question} (Y/n) `)).trim().toLowerCase();
    if (['', 'y', 'yes'].includes(answer)) return true;
    if (['n', 'no'].includes(answer)) return false;
  }
}

/**
 * How the AI should treat the player, saved in choices.json for the skill and hooks to read. It stays on the player's
 * machine and is never published: it may hold their pronouns.
 */
async function askChoices(wizard: Wizard, name: string) {
  const call = (await wizard.ask(`What should the AI call you? (press Enter for ${name}) `)).trim() || name;
  const pronouns = (
    await wizard.ask('Your pronouns, such as she/her, he/him or they/them (press Enter to skip; the AI then uses they/them): ')
  ).trim();
  return {
    call,
    ...(pronouns && { pronouns }),
    ai: await choose(wizard, 'Which coding AI do you use?', AIS, false),
    mode: await choose(wizard, 'How hands-on by default?', MODES, true),
    fullyHandsOn: await choose(wizard, 'In fully hands-on, what may the AI still do itself?', LIMITS, true),
    notify: await choose(wizard, 'When should the AI notify you that it needs you?', NOTIFY, true),
    sound: await yes(wizard, 'Play a sound when the AI needs you?'),
  };
}

/** Sets the copy up. Returns whether every step worked. */
export async function setUp(wizard: Wizard): Promise<boolean> {
  const { run, say, write, zone } = wizard;
  if (isOriginal(run)) {
    say('This is the original, not a copy of it. Run this in your copy.');
    return false;
  }
  const name = await askName(wizard);
  const about = (await wizard.ask('A line about you, shown under your name (press Enter for none): ')).trim();
  const choices = await askChoices(wizard, name);
  const steps: [what: string, step: () => void][] = [
    ['Sign in to GitHub first, with: gh auth login. Checking it', () => run('gh', ['auth', 'status'])],
    [
      'Saving your name, time zone and choices',
      () => {
        write('player.json', `${JSON.stringify({ name, zone, ...(about && { about }) })}\n`);
        write('choices.json', `${JSON.stringify(choices)}\n`);
      },
    ],
    [
      'Turning on GitHub Pages',
      () => {
        turnOnPages(wizard);
      },
    ],
    [
      'Making the first release',
      () => {
        makeFirstRelease(wizard);
      },
    ],
    ['Turning publishing on', () => run('git', ['config', 'hands-on.publish', 'true'])],
    ['Publishing the page', () => run('node', ['record.mjs', '--publish'])],
  ];
  for (const [what, step] of steps) {
    try {
      step();
    } catch (error) {
      say(`${what} did not work: ${because(error)}. Put that right, then run this again.`);
      return false;
    }
    say(`Done: ${what.replace(/^.*\. /, '')}`);
  }
  say(`Ready, ${name}. Your page is being built: its address is under Settings, Pages, in your repository on GitHub.`);
  return true;
}
