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

/** Sets the copy up. Returns whether every step worked. */
export async function setUp(wizard: Wizard): Promise<boolean> {
  const { run, say, write, zone } = wizard;
  if (isOriginal(run)) {
    say('This is the original, not a copy of it. Run this in your copy.');
    return false;
  }
  const name = await askName(wizard);
  const about = (await wizard.ask('A line about you, shown under your name (press Enter for none): ')).trim();
  const steps: [what: string, step: () => void][] = [
    ['Sign in to GitHub first, with: gh auth login. Checking it', () => run('gh', ['auth', 'status'])],
    [
      'Saving your name and time zone',
      () => {
        write('player.json', `${JSON.stringify({ name, zone, ...(about && { about }) })}\n`);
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
