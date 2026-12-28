// The setup wizard's steps: makes a fresh copy of this repository belong to its new owner.

import { SIGN_IN } from './sign-in.ts';
import { codexFiles } from './codex.ts';
import { agreeToChange, aiFiles, backUp, backupReport, LEFT_AS_IT_WAS, type Backup } from './consent.ts';
import { hasHooks, installHooks, lacksHooks } from './install.ts';
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { DEPENDABOT, withoutVersionUpdates } from './dependabot.ts';
import { refreshLanguages } from './languages.ts';
import { isOriginal, liveVersion } from './update.ts';

/**
 * Runs a command in the copy and keeps what it prints, so the wizard shows only its own messages. When the command
 * fails, what it said is the reason given.
 */
/** Long enough for the slowest command, npm ci; a call past it is stopped and named (shyden-labs/hands-on#175). */
const LIMIT_MS = 10 * 60 * 1000;

/** A time limit in words: seconds under a minute, else minutes. */
const inWords = (ms: number) => (ms < 60_000 ? String(ms / 1000) + ' seconds' : String(ms / 60_000) + ' minutes');

/** A test can shorten the limit with this, to watch a real install stop on a hung call (shyden-labs/hands-on#175). */
const LIMIT_SETTING = 'HANDS_ON_CALL_LIMIT_SECONDS';

/** The limit set in the environment, else 10 minutes; anything but a whole number of seconds above 0 is refused. */
function limitSet(): number {
  const value = process.env[LIMIT_SETTING];
  if (!value) return LIMIT_MS;
  if (!/^[1-9]\d*$/.test(value)) {
    throw new Error(`${LIMIT_SETTING} must be a whole number of seconds above 0, not ${JSON.stringify(value)}.`);
  }
  return Number(value) * 1000;
}

/** Runs commands in the copy, each stopped after `limitMs` (10 minutes in the install) naming itself. */
export function quietly(root: string, limitMs = limitSet()): Wizard['run'] {
  return (command, args, input) => {
    try {
      // Input, such as a secret, goes in on stdin so it never shows in the list of running commands.
      return execFileSync(command, args, {
        cwd: root,
        encoding: 'utf8',
        input,
        stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
        timeout: limitMs,
      });
    } catch (error) {
      const { stderr, code } = error as { stderr?: string; code?: string };
      if (code === 'ETIMEDOUT') {
        throw new Error(`\`${[command, ...args].join(' ')}\` did not finish within ${inWords(limitMs)}, so it was stopped.`, {
          cause: error,
        });
      }
      throw new Error(stderr?.trim() || (error as Error).message, { cause: error });
    }
  };
}

export interface Wizard {
  /** The new owner's time zone, such as Asia/Jakarta. */
  zone: string;
  ask: (question: string) => Promise<string>;
  /** Asks for a secret: what is typed or pasted is not shown. */
  askHidden: (question: string) => Promise<string>;
  /** The time now, which dates the update token's expiry. */
  now: Date;
  say: (line: string) => void;
  write: (name: string, text: string) => void;
  /** The copy's own folder, and the player's home folder, as absolute paths. */
  root: string;
  home: string;
  env: Record<string, string | undefined>;
  /** What follows npm run setup --: --new-token replaces a saved update token (shyden-labs/hands-on#183). */
  args: string[];
  /** Reads a file outside the copy by absolute path: empty when there is none. */
  read: (path: string) => string;
  /** Saves a file outside the copy by absolute path, making its folders. */
  save: (path: string, text: string) => void;
  /** Whether a file outside the copy is there, by absolute path. */
  exists: (path: string) => boolean;
  /** Waits, throwing away whatever is typed meanwhile (shyden-labs/hands-on#165). */
  pause: (seconds: number) => Promise<void>;
  /** Plays the warning's or the finish's sound (shyden-labs/hands-on#167). */
  playSound: (kind: 'warning') => Promise<void>;
  /** Runs a command, giving it input to read when there is some, and throws what it said if it fails. */
  run: (command: string, args: string[], input?: string) => string;
  /** Opens an address in the player's browser (shyden-labs/hands-on#185; shyden-labs/hands-on#188 reuses it). */
  open: (url: string) => void;
  /** Asks an address for JSON. */
  get: (url: string) => Promise<unknown>;
  /** The shared app the copy's page signs in with: SIGN_IN unless a test says. */
  signIn?: { worker: string; clientId: string; app: string };
}

/** The command that opens an address in the browser, on each system. */
export function opener(platform: NodeJS.Platform, url: string): [command: string, args: string[]] {
  if (platform === 'darwin') return ['open', [url]];
  if (platform === 'win32') return ['cmd', ['/c', 'start', '""', url]];
  return ['xdg-open', [url]];
}

/**
 * Has the shared Hands-On app installed on the copy, so its page can sign its owner in (shyden-labs/hands-on#185):
 * opens the app's install page, then asks the sign-in Worker every 5 seconds, for up to 10 minutes, until it is.
 */
async function letPageSignIn({ run, say, open, get, pause }: Wizard, { worker, app }: { worker: string; app: string }): Promise<void> {
  const origin = run('git', ['remote', 'get-url', 'origin']).trim();
  const repo = /github\.com[/:]([\w-]+\/[\w.-]+?)(?:\.git)?$/.exec(origin)?.[1];
  if (!repo) throw new Error(`git's origin, ${origin}, is not a GitHub repository`);
  const installed = async () => ((await get(`${worker}/installed?repo=${repo}`)) as { installed?: boolean }).installed === true;
  if (await installed()) return;
  const address = `https://github.com/apps/${app}/installations/new`;
  say(`Opening ${address} so your page can sign you in. If it does not open, go there yourself.`);
  try {
    open(address);
  } catch {
    // No browser here: the address is printed above.
  }
  for (let tries = 0; tries < 120; tries++) {
    await pause(5);
    if (await installed()) return;
  }
  throw new Error(`the Hands-On app was not installed on ${repo} within 10 minutes`);
}

const because = (error: unknown) => (error as Error).message.trim();

/** A step that ran says Done; one the player said no to gives back 'skipped', and says Skipped. */
const SKIPPED = 'skipped';

/** Said when a required question gets Enter alone: only optional questions move on (shyden-labs/hands-on#140). */
export const NEEDED = 'This one needs an answer.';

/** Asks a required question until it gets a non-empty answer, saying why when Enter alone was pressed. */
export async function needed({ ask, say }: Pick<Wizard, 'ask' | 'say'>, question: string): Promise<string> {
  for (;;) {
    const answer = (await ask(question)).trim();
    if (answer) return answer;
    say(NEEDED);
  }
}

const askName = (wizard: Wizard) => needed(wizard, 'What name should your page show? ');

/** Said when setup runs again on a copy set up before and keeps its answers (shyden-labs/hands-on#208). */
export const KEPT = 'Your answers were kept: change them with npm run settings';

/**
 * What a copy set up before saved in one of its files, or nothing. Running setup again keeps these answers and asks only
 * what is missing, as an upgrade keeps a user's configuration (shyden-labs/hands-on#208; Debian's debconf asks a question
 * already seen only once).
 */
function savedIn({ read, root }: Pick<Wizard, 'read' | 'root'>, name: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(read(`${root}/${name}`) || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : undefined);

function turnOnPages({ run }: Wizard): void {
  try {
    run('gh', ['api', '--method', 'POST', 'repos/{owner}/{repo}/pages', '-f', 'build_type=workflow']);
  } catch (error) {
    if (!because(error).includes('409')) throw error;
  }
}

/** The secret the copy's daily look for a new release uses (shyden-labs/hands-on#66). */
const TOKEN = 'HANDS_ON_UPDATE_TOKEN';
/** The longest a token made on GitHub's page may last; the daily token check warns before it runs out. */
const TOKEN_DAYS = 366;

/** Has the owner make a token that may update this one repository, and saves it where the daily job reads it. */
/** The saved token's expiry, when the copy has the token and its expiry can be read. */
function savedTokenExpiry(run: Wizard['run']): Date | undefined {
  if (!run('gh', ['secret', 'list', '--json', 'name', '--jq', '.[].name']).split('\n').includes(TOKEN)) return undefined;
  try {
    const expires = new Date(run('gh', ['variable', 'get', `${TOKEN}_EXPIRES`]).trim());
    return Number.isNaN(expires.getTime()) ? undefined : expires;
  } catch {
    return undefined;
  }
}

async function saveUpdateToken({ run, say, askHidden, now, args, open }: Wizard): Promise<void> {
  // Running the setup again keeps a token with more than 30 days left (shyden-labs/hands-on#96).
  const saved = savedTokenExpiry(run);
  if (!args.includes('--new-token') && saved && saved.getTime() - now.getTime() > 30 * 24 * 60 * 60 * 1000) {
    say(`The update token is already saved, and lasts until ${saved.toISOString().slice(0, 10)}.`);
    return;
  }
  const owner = run('gh', ['repo', 'view', '--json', 'owner', '--jq', '.owner.login']).trim();
  const page = new URL('https://github.com/settings/personal-access-tokens/new');
  const fields = { name: 'Hands-On updates', target_name: owner, expires_in: `${TOKEN_DAYS}` };
  for (const [field, value] of Object.entries(fields)) page.searchParams.set(field, value);
  for (const permission of ['contents', 'pull_requests', 'workflows']) page.searchParams.set(permission, 'write');
  say('New Hands-On releases reach your copy by themselves, with a token only your copy can use.');
  // It opens by itself, as the app's install page does (shyden-labs/hands-on#188); the address is printed for when not.
  say(`Open ${page.href}`);
  try {
    open(page.href);
  } catch {
    // No browser here: the address is printed above.
  }
  say('Under "Repository access", pick "Only select repositories" and choose hands-on, then press "Generate token" and copy it.');
  const token = (await askHidden('Paste the token here (it shows as stars): ')).trim();
  if (!token) throw new Error('no token was pasted');
  run('gh', ['secret', 'set', TOKEN], token);
  const expires = new Date(now.getTime() + TOKEN_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  run('gh', ['variable', 'set', `${TOKEN}_EXPIRES`, '--body', expires]);
}

/** The rule on the copy's main: changes arrive by pull request, and merge once the one ready check passes. */
const RULESET = {
  name: 'main',
  target: 'branch',
  enforcement: 'active',
  conditions: { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } },
  rules: [
    { type: 'deletion' },
    { type: 'non_fast_forward' },
    {
      type: 'pull_request',
      parameters: {
        required_approving_review_count: 0,
        dismiss_stale_reviews_on_push: false,
        require_code_owner_review: false,
        require_last_push_approval: false,
        required_review_thread_resolution: false,
        allowed_merge_methods: ['squash'],
      },
    },
    {
      type: 'required_status_checks',
      // Not strict: an update left waiting for main to move would never merge on its own.
      parameters: { strict_required_status_checks_policy: false, required_status_checks: [{ context: 'ready' }] },
    },
  ],
};

/**
 * Turns off Dependabot's version updates in the copy, which takes new versions from each release instead
 * (shyden-labs/hands-on#98). The change goes through GitHub, so it needs no git name on the player's machine, and comes
 * before main is protected; the copy's folder is then brought level with it.
 */
function turnOffVersionUpdates({ read, root, run }: Wizard): void {
  const settings = read(join(root, DEPENDABOT));
  const quiet = withoutVersionUpdates(settings);
  if (quiet === settings) return;
  const path = `repos/{owner}/{repo}/contents/${DEPENDABOT}`;
  const sha = run('gh', ['api', path, '--jq', '.sha']).trim();
  const change = {
    message: 'chore: no Dependabot version updates in a copy (Refs shyden-labs/hands-on#98)',
    content: Buffer.from(quiet).toString('base64'),
    sha,
  };
  run('gh', ['api', '--method', 'PUT', path, '--input', '-'], JSON.stringify(change));
  run('git', ['pull', '--ff-only']);
}

/** Turns on auto-merge, and protects main so an update merges only once its checks pass. */
function letUpdatesMerge({ run }: Wizard): void {
  run('gh', ['api', '--method', 'PATCH', 'repos/{owner}/{repo}', '-F', 'allow_auto_merge=true']);
  const rulesets = JSON.parse(run('gh', ['api', 'repos/{owner}/{repo}/rulesets'])) as { name: string }[];
  if (rulesets.some(({ name }) => name === RULESET.name)) return;
  run('gh', ['api', '--method', 'POST', 'repos/{owner}/{repo}/rulesets', '--input', '-'], JSON.stringify(RULESET));
}

/**
 * The page's code comes from a release, and a fresh copy has none. Its first is named after the original's live release,
 * which the copy was made from or is newer than, so the daily look for releases never takes it back to older code
 * (shyden-labs/hands-on#81).
 */
function makeFirstRelease({ run }: Wizard): void {
  try {
    run('gh', ['release', 'view', '--json', 'tagName', '--jq', '.tagName']);
  } catch {
    const first = liveVersion(run);
    run('gh', ['release', 'create', first, '--title', first, '--notes', 'The first version of this copy.']);
  }
}

/** One numbered menu: each choice's words and the value saved for it. The first is what Enter picks, when allowed. */
export type Menu = readonly (readonly [words: string, value: string])[];

const AIS: Menu = [
  ['Claude Code', 'claude-code'],
  ['OpenAI Codex', 'codex'],
  ['Cursor (now Grok Build)', 'cursor'],
  ['Gemini CLI', 'gemini-cli'],
  ['Antigravity CLI', 'antigravity'],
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
/** Asks for one of a menu's choices by number: a required question, so Enter alone asks again. */
export async function choose(tools: Pick<Wizard, 'ask' | 'say'>, question: string, menu: Menu): Promise<string> {
  const lines = menu.map(([words], i) => `  ${i + 1}. ${words}`);
  for (;;) {
    const answer = await needed(tools, `${question}\n${lines.join('\n')}\nType its number: `);
    const picked = /^\d+$/.test(answer) ? menu[Number(answer) - 1] : undefined;
    if (picked) return picked[1];
  }
}

/**
 * How the AI should treat the player, saved in choices.json for the skill and hooks to read. It stays on the player's
 * machine and is never published. The wizard asks only which AI; the rest start at these
 * defaults and change with npm run settings (shyden-labs/hands-on#90).
 */
export const defaultChoices = (name: string, ai: string) => ({
  call: name,
  ai,
  mode: 'ask',
  fullyHandsOn: 'read-and-check',
  notify: 'fully-auto',
  sound: true,
});

/** The line that makes the player's AI use Hands-On every session. */
const lineFor = (root: string) => `Hands-On: at the start of every session, read ${root}/skills/hands-on/SKILL.md and follow it.`;

/** Whether the AI's own instructions already hold Hands-On's line, as an earlier setup left them. */
function usesHandsOn(wizard: Pick<Wizard, 'home' | 'env' | 'read' | 'root'>, ai: string): boolean {
  const path = instructionsFor(ai, wizard)?.path;
  return path !== undefined && wizard.read(path).includes(lineFor(wizard.root));
}

/**
 * Where each AI reads the player's own instructions for every project, and how the file starts. A shared file gets the
 * line added; a file of Hands-On's own is written whole.
 */
function instructionsFor(ai: string, { home, env }: Pick<Wizard, 'home' | 'env'>): { path: string; head?: string } | undefined {
  switch (ai) {
    case 'claude-code':
      return { path: `${home}/.claude/CLAUDE.md` };
    case 'codex':
      return { path: codexFiles({ home, env }).instructions };
    // Antigravity CLI reads the same always-on file, with no front matter (antigravity.google/docs/rules).
    case 'gemini-cli':
    case 'antigravity':
      return { path: `${home}/.gemini/GEMINI.md` };
    case 'copilot':
      return { path: `${home}/.copilot/instructions/hands-on.instructions.md`, head: "---\napplyTo: '**'\n---\n\n" };
    case 'cursor':
      return { path: `${home}/.cursor/rules/hands-on.mdc`, head: '---\nalwaysApply: true\n---\n\n' };
    default:
      return undefined;
  }
}

/**
 * The command that starts each coding AI in a terminal, from each tool's own documentation (read 2026-12-13):
 * code.claude.com/docs/en/quickstart, github.com/openai/codex, cursor.com/cli, github.com/google-gemini/gemini-cli,
 * antigravity.google/docs/cli/getting-started and github.com/github/copilot-cli. Another coding AI, or a chat AI, has no one command (shyden-labs/hands-on#125).
 */
const START = new Map<unknown, string>([
  ['claude-code', 'claude'],
  ['codex', 'codex'],
  ['cursor', 'agent'],
  ['gemini-cli', 'gemini'],
  ['antigravity', 'agy'],
  ['copilot', 'copilot'],
]);

/** The command that starts the coding AI saved in choices.json's text, or '' when there is none. */
export function startCommand(choices: string): string {
  try {
    // A Map, so a saved value such as "constructor" or a number finds nothing, as an unknown AI does.
    const { ai } = JSON.parse(choices) as { ai?: unknown };
    return START.get(ai) ?? '';
  } catch {
    return '';
  }
}

/** Tells the player's AI to use Hands-On every session, once, keeping whatever its file already says. */
export function tellTheAi(wizard: Pick<Wizard, 'read' | 'save' | 'say' | 'root' | 'home' | 'env'>, ai: string): void {
  const { read, save, say, root } = wizard;
  const line = lineFor(root);
  const where = instructionsFor(ai, wizard);
  if (!where) {
    say(
      ai === 'chat'
        ? `Paste this into your chat at the start of every session, with the skill file it names: ${line}`
        : `Add this line to your AI's instructions for every project: ${line}`,
    );
    return;
  }
  if (where.head !== undefined) save(where.path, `${where.head}${line}\n`);
  else {
    const before = read(where.path);
    if (!before.includes(line)) save(where.path, before ? `${before.trimEnd()}\n\n${line}\n` : `${line}\n`);
  }
  if (ai === 'cursor') say(`If Cursor does not pick that up, paste this into Cursor's Settings, Rules, User Rules: ${line}`);
}

/** Sets the copy up. Returns whether every step worked. */
export async function setUp(wizard: Wizard): Promise<boolean> {
  try {
    return await setUpSteps(wizard);
  } catch (error) {
    // A step that fails stops the wizard with its own reason, never a stack trace (shyden-labs/hands-on#23).
    wizard.say((error as Error).message.trim());
    return false;
  }
}

async function setUpSteps(wizard: Wizard): Promise<boolean> {
  const { run, say, write, zone, signIn = SIGN_IN } = wizard;
  if (isOriginal(run)) {
    say('This is the original, not a copy of it. Run this in your copy.');
    return false;
  }
  const player = savedIn(wizard, 'player.json');
  const chosen = savedIn(wizard, 'choices.json');
  const name = text(player['name']) ?? (await askName(wizard));
  const ai = text(chosen['ai']) ?? (await choose(wizard, 'Which coding AI do you use?', AIS));
  const choices = { ...defaultChoices(name, ai), ...chosen, ai };
  if (text(player['name']) || text(chosen['ai'])) say(KEPT);
  // Before the AI's own files change, a warning, a wait and a yes, and a backup (shyden-labs/hands-on#165). An AI whose
  // instructions already hold Hands-On's line was agreed to before, so it is not asked again (shyden-labs/hands-on#208).
  const files = aiFiles(choices.ai, wizard);
  const told = usesHandsOn(wizard, choices.ai) && !lacksHooks(choices.ai, wizard);
  let agreed = files.length === 0 || told;
  let backups: Backup[] = [];
  const steps: [what: string, step: () => unknown][] = [
    ['Sign in to GitHub first, with: gh auth login. Checking it', () => run('gh', ['auth', 'status'])],
    [
      'Reading the languages in your active GitHub projects',
      () => {
        refreshLanguages(run, wizard.now, (text) => {
          write('languages.json', text);
        });
      },
    ],
    [
      'Saving your name, time zone and choices',
      () => {
        write('player.json', `${JSON.stringify({ ...player, name, zone })}\n`);
        write('choices.json', `${JSON.stringify(choices)}\n`);
      },
    ],
    [
      'Telling your AI to use Hands-On every session',
      async () => {
        // Sound is on in a new setup: the player turns it off later in npm run settings (shyden-labs/hands-on#167).
        if (!agreed) agreed = await agreeToChange({ ...wizard, sound: () => wizard.playSound('warning') }, files);
        if (!agreed) {
          say(LEFT_AS_IT_WAS);
          return SKIPPED;
        }
        if (!told) backups = backUp(wizard, files);
        tellTheAi(wizard, choices.ai);
        return undefined;
      },
    ],
    ...(hasHooks(choices.ai)
      ? [
          [
            'Installing the Hands-On hooks',
            () => {
              if (!agreed) return SKIPPED;
              for (const line of installHooks(choices.ai, wizard)) say(line);
              return undefined;
            },
          ] as [string, () => unknown],
        ]
      : []),
    [
      'Turning on GitHub Pages',
      () => {
        turnOnPages(wizard);
      },
    ],
    ...(signIn.app ? [['Letting your page sign you in', () => letPageSignIn(wizard, signIn)] as [string, () => unknown]] : []),
    [
      "Turning off Dependabot's version updates, which each release brings instead",
      () => {
        turnOffVersionUpdates(wizard);
      },
    ],
    [
      'Making the first release',
      () => {
        makeFirstRelease(wizard);
      },
    ],
    ['Saving the update token', () => saveUpdateToken(wizard)],
    [
      // Dependency review asks GitHub for the dependency diff, which a copy made from the template is refused while
      // its Dependabot alerts are off. Turning them on also turns on the dependency graph (GitHub REST API, "Enable
      // vulnerability alerts"; shyden-labs/hands-on#177). Asking again when they are on changes nothing.
      'Turning on the dependency graph and Dependabot alerts',
      () => run('gh', ['api', '--method', 'PUT', 'repos/{owner}/{repo}/vulnerability-alerts']),
    ],
    [
      'Letting updates merge themselves',
      () => {
        letUpdatesMerge(wizard);
      },
    ],
    ['Turning publishing on', () => run('git', ['config', 'hands-on.publish', 'true'])],
    ['Publishing the page', () => run('node', ['record.mjs', '--publish'])],
  ];
  for (const [what, step] of steps) {
    let result: unknown;
    try {
      result = await Promise.resolve(step());
    } catch (error) {
      // The reason may end a sentence of its own: one full stop, not two.
      say(`${what} did not work: ${because(error).replace(/\.$/, '')}. Put that right, then run this again.`);
      return false;
    }
    say(`${result === SKIPPED ? 'Skipped' : 'Done'}: ${what.replace(/^.*\. /, '')}`);
  }
  say(`Ready, ${name}. Your page is being built: its address is under Settings, Pages, in your repository on GitHub.`);
  say('Change your name, coding AI, hands-on mode, notifications and more at any time: npm run settings');
  // Last, so it is the thing seen at the end: what was backed up, and where (shyden-labs/hands-on#165).
  for (const line of backupReport(backups, wizard.home)) say(line);
  return true;
}
