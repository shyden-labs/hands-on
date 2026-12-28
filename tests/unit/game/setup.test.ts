import { describe, expect, it } from 'vitest';
import { RESULTS } from '../../../game/publish.ts';
import { opener, setUp } from '../../../game/setup.ts';

/** The token pages opened (shyden-labs/hands-on#188), and every other page. */
const TOKEN_PAGE = 'https://github.com/settings/personal-access-tokens/new?';
const tokenPages = (opened: string[]) => opened.filter((url) => url.startsWith(TOKEN_PAGE));
const otherPages = (opened: string[]) => opened.filter((url) => !url.startsWith(TOKEN_PAGE));

interface Setting {
  answers?: string[];
  fails?: Record<string, string>;
  origin?: string;
  /** Files outside the copy before it is set up, by absolute path. */
  outside?: Record<string, string>;
  env?: Record<string, string>;
  /** What the player pastes at each hidden question. */
  hidden?: string[];
  /** What a command prints, by how it starts. */
  prints?: Record<string, string>;
  /** The answer to the warning before the AI is changed (shyden-labs/hands-on#165): yes unless a test says. */
  consent?: string;
  /** What follows npm run setup --, such as --new-token. */
  args?: string[];
  /** The shared app the copy's page signs in with (shyden-labs/hands-on#185); none means the app does not exist yet. */
  signIn?: { worker: string; clientId: string; app: string };
  /** The Worker's answers to whether the app is installed on the copy, in turn; the last one stays. */
  installed?: boolean[];
  /** What opening an address in the browser does: nothing, or throws. */
  openFails?: boolean;
}
/** The copy's Dependabot file as it comes from the original, with version updates on (shyden-labs/hands-on#98). */
const DEPENDABOT_AT = '/code/hands-on/.github/dependabot.yml';
const DEPENDABOT_ON = "  - package-ecosystem: 'npm'\n    open-pull-requests-limit: 10\n";
const DEPENDABOT_OFF = "  - package-ecosystem: 'npm'\n    open-pull-requests-limit: 0\n";
const CONTENTS = 'repos/{owner}/{repo}/contents/.github/dependabot.yml';
/**
 * No shared sign-in app, as before it exists: the default here, so no test hangs on what SIGN_IN holds; a test that
 * wants the app passes its own (shyden-labs/hands-on#185).
 */
const NO_SHARED_APP = { worker: 'https://sign-in.test', clientId: '', app: '' };
/** A copy of the repository being set up: what was asked, run, written and said. */
function copy({
  answers = ['Ada', '2'],
  fails = {},
  origin = 'https://github.com/ada/hands-on',
  outside = {},
  env = {},
  hidden = ['github_pat_secret'],
  prints = {},
  consent = 'y',
  args = [],
  signIn = NO_SHARED_APP,
  installed = [true],
  openFails = false,
}: Setting = {}) {
  const opened: string[] = [];
  const got: string[] = [];
  const disk: Record<string, string> = { [DEPENDABOT_AT]: DEPENDABOT_ON, ...outside };
  const ran: string[] = [];
  const asked: string[] = [];
  const said: string[] = [];
  const files: Record<string, string> = {};
  const replies = [...answers, consent];
  const paused: number[] = [];
  const sounded: string[] = [];
  const pastes = [...hidden];
  /** Everything a command was given to read, by the command. */
  const given: Record<string, string> = {};
  const output: Record<string, string> = {
    'git remote get-url origin': `${origin}\n`,
    'gh repo view': 'ada\n',
    'gh api repos/{owner}/{repo}/rulesets': '[]\n',
    [`gh api ${CONTENTS} --jq .sha`]: 'abc123\n',
    ...prints,
  };
  const setting = setUp({
    zone: 'Europe/London',
    now: new Date('2026-12-12T10:00:00Z'),
    root: '/code/hands-on',
    home: '/home/ada',
    env,
    args,
    read: (path: string) => disk[path] ?? '',
    exists: (path: string) => path in disk,
    save: (path: string, text: string) => void (disk[path] = text),
    pause: (seconds: number) => {
      paused.push(seconds);
      return Promise.resolve();
    },
    playSound: (kind: 'warning') => {
      sounded.push(kind);
      return Promise.resolve();
    },
    ask: (question) => {
      asked.push(question);
      // A question the test gives no answer for fails by name, never loops on empty answers.
      const reply = replies.shift();
      return reply === undefined ? Promise.reject(new Error(`no answer left for: ${question}`)) : Promise.resolve(reply);
    },
    askHidden: (question) => {
      asked.push(question);
      return Promise.resolve(pastes.shift() ?? '');
    },
    say: (line) => void said.push(line),
    write: (name, text) => void (files[name] = text),
    open: (url) => {
      opened.push(url);
      if (openFails) throw new Error('no browser');
    },
    get: (url) => {
      got.push(url);
      return Promise.resolve({ installed: (installed.length > 1 ? installed.shift() : installed[0]) ?? false });
    },
    signIn,
    run: (command, args, input) => {
      const call = [command, ...args].join(' ');
      ran.push(call);
      if (input !== undefined) given[call] = input;
      const why = Object.entries(fails).find(([start]) => call.startsWith(start))?.[1];
      if (why) throw new Error(why);
      return Object.entries(output).find(([start]) => call.startsWith(start))?.[1] ?? '';
    },
  });
  return { asked, ran, said, files, disk, given, paused, sounded, opened, got, done: setting };
}

/** What the wizard saves for everything it does not ask, for a player who picked OpenAI Codex (shyden-labs/hands-on#90). */
const DEFAULTS = {
  call: 'Ada',
  ai: 'codex',
  mode: 'ask',
  fullyHandsOn: 'read-and-check',
  notify: 'fully-auto',
  sound: true,
};
/** The player's choices: kept on their own machine for the AI, never published. */
const choices = (files: Record<string, string>) => JSON.parse(files['choices.json'] ?? '') as Record<string, unknown>;

describe('setting up a copy', () => {
  it('makes the copy belong to its new owner, and publishes their page', async () => {
    const { done, files, ran, said } = copy();
    expect(await done).toBe(true);
    expect(JSON.parse(files['player.json'] ?? '')).toEqual({ name: 'Ada', zone: 'Europe/London' });
    expect(choices(files)).toEqual(DEFAULTS);
    expect(ran).toEqual([
      'git remote get-url origin',
      'gh auth status',
      'gh api --paginate user/repos?affiliation=owner,organization_member&per_page=100 --jq .[] | {full_name, fork, archived, pushed_at}',
      'gh api --method POST repos/{owner}/{repo}/pages -f build_type=workflow',
      `gh api ${CONTENTS} --jq .sha`,
      `gh api --method PUT ${CONTENTS} --input -`,
      'git pull --ff-only',
      'gh release view --json tagName --jq .tagName',
      'gh secret list --json name --jq .[].name',
      'gh repo view --json owner --jq .owner.login',
      'gh secret set HANDS_ON_UPDATE_TOKEN',
      'gh variable set HANDS_ON_UPDATE_TOKEN_EXPIRES --body 2027-12-13',
      'gh api --method PUT repos/{owner}/{repo}/vulnerability-alerts',
      'gh api --method PATCH repos/{owner}/{repo} -F allow_auto_merge=true',
      'gh api repos/{owner}/{repo}/rulesets',
      'gh api --method POST repos/{owner}/{repo}/rulesets --input -',
      'git config hands-on.publish true',
      'node record.mjs --publish',
    ]);
    // The languages of the player's active GitHub projects, read once here (shyden-labs/hands-on#40); none in this copy.
    expect(files['languages.json']).toBe('[]\n');
    const ready = said.findIndex((line) => line.includes('Ready, Ada'));
    expect(ready, 'it says it is ready').toBeGreaterThan(-1);
    expect(said[ready + 1]).toBe('Change your name, coding AI, hands-on mode, notifications and more at any time: npm run settings');
    // Then, last, what the change to the AI backed up: Codex's files were new here (shyden-labs/hands-on#165).
    expect(said.slice(ready + 2)).toEqual([
      'New, so nothing to back up (to undo, delete it):',
      '  ~/.codex/AGENTS.md',
      '  ~/.codex/hooks.json',
      '  ~/.codex/config.toml',
    ]);
  });
  it.each(['https://github.com/shyden-labs/hands-on.git', 'git@github.com:shyden-labs/hands-on.git'])(
    'changes nothing in the original, %s',
    async (origin) => {
      const { done, files, ran, said } = copy({ origin });
      expect(await done).toBe(false);
      expect(ran).toEqual(['git remote get-url origin']);
      expect(files).toEqual({});
      expect(said).toEqual(['This is the original, not a copy of it. Run this in your copy.']);
    },
  );
  it('names the first release after the release of the original it was made from (shyden-labs/hands-on#81)', async () => {
    const { done, ran } = copy({
      fails: { 'gh release view --json': 'release not found' },
      prints: { 'gh release view --repo': 'v0.2.0\n' },
    });
    expect(await done).toBe(true);
    expect(ran).toContain('gh release view --repo shyden-labs/hands-on --json tagName --jq .tagName');
    expect(ran).toContain('gh release create v0.2.0 --title v0.2.0 --notes The first version of this copy.');
  });
  it('keeps the release a copy already has', async () => {
    const { done, ran } = copy({ prints: { 'gh release view --json': 'v0.2.0\n' } });
    expect(await done).toBe(true);
    expect(ran.filter((call) => call.startsWith('gh release'))).toEqual(['gh release view --json tagName --jq .tagName']);
  });
  it("stops, making no release, when the original's release cannot be read", async () => {
    const { done, ran, said } = copy({ fails: { 'gh release view': 'release not found' } });
    expect(await done).toBe(false);
    expect(ran.filter((call) => call.startsWith('gh release create'))).toEqual([]);
    expect(said.at(-1)).toContain('Making the first release');
    expect(said.at(-1)).toContain('release not found');
  });
  it('asks again until it has a name', async () => {
    const { done, files } = copy({ answers: ['', '   ', ' Grace ', '2'] });
    await done;
    expect(JSON.parse(files['player.json'] ?? '')).toEqual({ name: 'Grace', zone: 'Europe/London' });
    expect(choices(files)['call']).toBe('Grace');
  });
  it('carries on when Pages is already on', async () => {
    const { done } = copy({
      fails: { 'gh api --method POST repos/{owner}/{repo}/pages': 'gh: GitHub Pages is already enabled. (HTTP 409)' },
    });
    expect(await done).toBe(true);
  });
  it.each([
    ['gh auth status', 'not logged in', 'Sign in to GitHub first'],
    ['gh api --method POST repos/{owner}/{repo}/pages', 'HTTP 403', 'Turning on GitHub Pages'],
    ['gh secret set', 'HTTP 403', 'Saving the update token'],
    ['gh api --method PUT repos/{owner}/{repo}/vulnerability-alerts', 'HTTP 403', 'Turning on the dependency graph'],
    ['gh api --method POST repos/{owner}/{repo}/rulesets', 'HTTP 422', 'Letting updates merge themselves'],
    ['node record.mjs', 'no network', 'Publishing the page'],
  ])('stops and says what to do when "%s" fails', async (start, why, says) => {
    const { done, said } = copy({ fails: { [start]: why } });
    expect(await done).toBe(false);
    expect(said.at(-1)).toContain(says);
    expect(said.at(-1)).toContain(why);
  });

  it('asks only the name and the coding AI, then whether to change the AI, then the token (shyden-labs/hands-on#90, shyden-labs/hands-on#165)', async () => {
    const { asked, done } = copy();
    await done;
    expect(asked).toEqual([
      'What name should your page show? ',
      'Which coding AI do you use?\n  1. Claude Code\n  2. OpenAI Codex\n  3. Cursor (now Grok Build)\n  4. Gemini CLI\n  5. Antigravity CLI\n  6. GitHub Copilot\n  7. Another coding AI\n  8. A chat AI that reads no files\nType its number: ',
      'Accept this warning and continue? (y/n) ',
      'Paste the token here (it shows as stars): ',
    ]);
  });
  it('saves the defaults for everything it does not ask', async () => {
    const { done, files } = copy({ answers: ['Ada', '1'] });
    expect(await done).toBe(true);
    expect(choices(files)).toEqual({ ...DEFAULTS, ai: 'claude-code' });
  });
  it.each([
    ['3', 'cursor'],
    ['4', 'gemini-cli'],
    ['5', 'antigravity'],
    ['6', 'copilot'],
    ['7', 'other'],
    ['8', 'chat'],
  ])('knows AI number %s as %s', async (pick, ai) => {
    const { done, files } = copy({ answers: ['Ada', pick] });
    await done;
    expect(choices(files)['ai']).toBe(ai);
  });
  it('asks again until the name and the AI are given, saying an answer is needed, and when a number is not on the list', async () => {
    const { asked, done, files, said } = copy({ answers: ['', 'Ada', '', '9', 'two', ' 2 '] });
    await done;
    expect(asked.filter((q) => q.startsWith('What name should your page show?'))).toHaveLength(2);
    expect(asked.filter((q) => q.startsWith('Which coding AI'))).toHaveLength(4);
    expect(said.filter((line) => line === 'This one needs an answer.')).toHaveLength(2);
    expect(choices(files)).toMatchObject({ ai: 'codex', mode: 'ask' });
  });
  it('never publishes the choices', () => {
    expect(RESULTS).not.toContain('choices.json');
    // The game's languages are no secret, and the page build reads them from the results (shyden-labs/hands-on#40).
    expect(RESULTS).toContain('languages.json');
  });
  const LINE = 'Hands-On: at the start of every session, read /code/hands-on/skills/hands-on/SKILL.md and follow it.';
  it.each([
    ['1', '/home/ada/.claude/CLAUDE.md'],
    ['2', '/home/ada/.codex/AGENTS.md'],
    ['4', '/home/ada/.gemini/GEMINI.md'],
    // Antigravity CLI reads the same always-on file (antigravity.google/docs/rules, shyden-labs/hands-on#129).
    ['5', '/home/ada/.gemini/GEMINI.md'],
  ])('with AI number %s, tells it in %s to use Hands-On every session', async (pick, file) => {
    const { disk, done, said } = copy({ answers: ['Ada', pick] });
    expect(await done).toBe(true);
    expect(disk[file]).toBe(`${LINE}\n`);
    expect(said).toContain('Done: Telling your AI to use Hands-On every session');
  });
  it('keeps what the instructions file already says, and adds the line once however often it runs', async () => {
    const before = '# My rules\nBe brief.';
    const first = copy({ answers: ['Ada', '1'], outside: { '/home/ada/.claude/CLAUDE.md': before } });
    await first.done;
    expect(first.disk['/home/ada/.claude/CLAUDE.md']).toBe(`${before}\n\n${LINE}\n`);
    const again = copy({ answers: ['Ada', '1'], outside: first.disk });
    await again.done;
    expect(again.disk['/home/ada/.claude/CLAUDE.md']).toBe(`${before}\n\n${LINE}\n`);
  });
  it('installs the Hands-On hooks into Claude Code for every project, and says it turned off Claude Code’s own alerts', async () => {
    const { disk, said, done } = copy({ answers: ['Ada', '1'] });
    expect(await done).toBe(true);
    const settings = JSON.parse(disk['/home/ada/.claude/settings.json'] ?? '{}') as { hooks?: Record<string, unknown> };
    expect(Object.keys(settings.hooks ?? {})).toEqual(['SessionStart', 'Notification']);
    expect(said).toContain('Done: Installing the Hands-On hooks');
    expect(said.join('\n')).toContain("Claude Code's own alerts are off: Hands-On alerts you when your choices allow it.");
  });
  it('installs the Hands-On hooks into Codex for every project, and says how to trust them (shyden-labs/hands-on#31)', async () => {
    const { disk, said, done } = copy({ answers: ['Ada', '2'] });
    expect(await done).toBe(true);
    const saved = JSON.parse(disk['/home/ada/.codex/hooks.json'] ?? '{}') as { hooks?: Record<string, unknown> };
    expect(Object.keys(saved.hooks ?? {})).toEqual(['SessionStart', 'PermissionRequest', 'Stop']);
    expect(said).toContain('Done: Installing the Hands-On hooks');
    expect(said.join('\n')).toContain('type /hooks');
  });
  it('installs the Hands-On hooks into GitHub Copilot for every project, and says which alerts to turn off (shyden-labs/hands-on#34)', async () => {
    const { disk, said, done } = copy({ answers: ['Ada', '6'] });
    expect(await done).toBe(true);
    const saved = JSON.parse(disk['/home/ada/.copilot/hooks/hands-on.json'] ?? '{}') as { hooks?: Record<string, unknown> };
    expect(Object.keys(saved.hooks ?? {})).toEqual(['SessionStart', 'notification', 'Stop']);
    expect(said).toContain('Done: Installing the Hands-On hooks');
    expect(said.join('\n')).toContain("Turn off Copilot's own notifications");
  });
  it('installs the Hands-On hooks into Gemini CLI for every project, and says its own alerts are off (shyden-labs/hands-on#33)', async () => {
    const { disk, said, done } = copy({ answers: ['Ada', '4'] });
    expect(await done).toBe(true);
    const saved = JSON.parse(disk['/home/ada/.gemini/settings.json'] ?? '{}') as { hooks?: Record<string, unknown> };
    expect(Object.keys(saved.hooks ?? {})).toEqual(['SessionStart', 'Notification', 'AfterAgent']);
    expect(said).toContain('Done: Installing the Hands-On hooks');
    expect(said.join('\n')).toContain("Gemini CLI's own alerts are off");
  });
  it('installs the Hands-On hooks into Cursor for every project, and says which alerts to turn off (shyden-labs/hands-on#32)', async () => {
    const { disk, said, done } = copy({ answers: ['Ada', '3'] });
    expect(await done).toBe(true);
    const saved = JSON.parse(disk['/home/ada/.cursor/hooks.json'] ?? '{}') as { hooks?: Record<string, unknown> };
    expect(Object.keys(saved.hooks ?? {})).toEqual(['sessionStart', 'stop']);
    expect(said).toContain('Done: Installing the Hands-On hooks');
    expect(said.join('\n')).toContain("Turn off Cursor's own notifications");
  });
  // Shyden, 2026-12-13: warn, wait, get a yes, back up, and say at the end what was backed up (shyden-labs/hands-on#165).
  it('warns and waits before it changes the AI, and changes none of its files on a no', async () => {
    const before = '# My rules\n';
    const { asked, disk, said, paused, done } = copy({
      answers: ['Ada', '1'],
      consent: 'n',
      outside: { '/home/ada/.claude/CLAUDE.md': before },
    });
    expect(await done).toBe(true);
    expect(asked).toContain('Accept this warning and continue? (y/n) ');
    expect(paused).toEqual([5]);
    expect(said.join('\n')).toMatch(/WARNING/);
    expect(disk['/home/ada/.claude/CLAUDE.md']).toBe(before);
    expect(disk['/home/ada/.claude/settings.json']).toBeUndefined();
    expect(Object.keys(disk).filter((path) => path.includes('/.hands-on/backups/'))).toEqual([]);
    expect(said).toContain('Your coding AI was left as it was. To add Hands-On to it later, run npm run settings in your copy.');
  });

  it("backs up the AI's files before changing them, and says at the end what it backed up and where", async () => {
    const before = '# My rules\n';
    const { disk, said, done } = copy({ answers: ['Ada', '1'], outside: { '/home/ada/.claude/CLAUDE.md': before } });
    expect(await done).toBe(true);
    expect(disk['/home/ada/.hands-on/backups/2026-12-12T10-00-00Z/.claude/CLAUDE.md']).toBe(before);
    const report = said.indexOf('Backed up before the change:');
    expect(report, 'the report is said').toBeGreaterThan(-1);
    expect(report, 'after every step').toBeGreaterThan(said.findLastIndex((line) => line.startsWith('Done: ')));
    expect(said.slice(report)).toContain('  ~/.claude/CLAUDE.md');
    expect(said.slice(report)).toContain('  ~/.claude/settings.json');
  });

  // The warning sounds to draw the player to it, as Hands-On's sound is on by default (shyden-labs/hands-on#167).
  it('sounds the warning as it shows', async () => {
    const { sounded, done } = copy({ answers: ['Ada', '1'] });
    expect(await done).toBe(true);
    expect(sounded).toEqual(['warning']);
  });

  it('asks nothing for an AI whose files it does not change', async () => {
    const { asked, paused, done } = copy({ answers: ['Ada', '7'] });
    expect(await done).toBe(true);
    expect(asked).not.toContain('Accept this warning and continue? (y/n) ');
    expect(paused).toEqual([]);
  });

  it('installs no hooks for an AI they are not made for yet', async () => {
    const { disk, said, done } = copy({ answers: ['Ada', '5'] });
    expect(await done).toBe(true);
    expect(disk['/home/ada/.claude/settings.json']).toBeUndefined();
    expect(said).not.toContain('Done: Installing the Hands-On hooks');
  });
  it("uses Codex's own home when CODEX_HOME is set", async () => {
    const { disk, done } = copy({ answers: ['Ada', '2'], env: { CODEX_HOME: '/work/codex' } });
    await done;
    expect(disk['/work/codex/AGENTS.md']).toBe(`${LINE}\n`);
    expect(disk['/home/ada/.codex/AGENTS.md']).toBeUndefined();
  });
  it('gives GitHub Copilot an instructions file that applies everywhere', async () => {
    const { disk, done } = copy({ answers: ['Ada', '6'] });
    await done;
    expect(disk['/home/ada/.copilot/instructions/hands-on.instructions.md']).toBe(`---\napplyTo: '**'\n---\n\n${LINE}\n`);
  });
  it('gives Cursor an always-on rule, and says where to paste the line if Cursor does not load it', async () => {
    const { disk, done, said } = copy({ answers: ['Ada', '3'] });
    await done;
    expect(disk['/home/ada/.cursor/rules/hands-on.mdc']).toBe(`---\nalwaysApply: true\n---\n\n${LINE}\n`);
    expect(said.join('\n')).toContain(`Settings, Rules, User Rules: ${LINE}`);
  });
  it.each([
    ['7', 'your AI'],
    ['8', 'your chat'],
  ])('with AI number %s, writes nothing outside the copy and says what to add', async (pick, where) => {
    const { disk, done, said } = copy({ answers: ['Ada', pick] });
    expect(await done).toBe(true);
    // Only the copy's own Dependabot file, as it was before the wizard ran.
    expect(disk).toEqual({ [DEPENDABOT_AT]: DEPENDABOT_ON });
    expect(said.join('\n')).toContain(where);
    expect(said.join('\n')).toContain(LINE);
  });
});

/** The ruleset the wizard puts on a copy's main. */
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
      parameters: { strict_required_status_checks_policy: false, required_status_checks: [{ context: 'ready' }] },
    },
  ],
};

/** A copy set up before: its saved answers, as setup and npm run settings write them (shyden-labs/hands-on#208). */
const SAVED_PLAYER = '/code/hands-on/player.json';
const SAVED_CHOICES = '/code/hands-on/choices.json';
const HANDS_ON_LINE = 'Hands-On: at the start of every session, read /code/hands-on/skills/hands-on/SKILL.md and follow it.';
const CODEX_AGENTS = '/home/ada/.codex/AGENTS.md';
const CODEX_HOOKS = '/home/ada/.codex/hooks.json';
/** Codex's hooks file as an earlier setup left it. */
const HOOKED = JSON.stringify({ hooks: { Stop: [{ hooks: [{ command: 'node "/code/hands-on/hooks/codex.mjs" notify' }] }] } });
const savedChoices = { call: 'Ada L', ai: 'codex', mode: 'full', fullyHandsOn: 'read-only', notify: 'never', sound: false };
const NAME_QUESTION = 'What name should your page show? ';
const AI_QUESTION = /Which coding AI/;
const KEPT = 'Your answers were kept: change them with npm run settings';

describe('running setup again on a copy set up before (shyden-labs/hands-on#208)', () => {
  it('keeps every saved answer, asking none of them again, and says so once', async () => {
    const run = copy({
      answers: [],
      outside: {
        [SAVED_PLAYER]: JSON.stringify({ name: 'Ada', zone: 'Asia/Jakarta', about: 'Learning Rust' }),
        [SAVED_CHOICES]: JSON.stringify(savedChoices),
        [CODEX_AGENTS]: `${HANDS_ON_LINE}\n`,
      },
    });
    expect(await run.done).toBe(true);
    expect(run.asked).not.toContain(NAME_QUESTION);
    expect(run.asked.filter((q) => AI_QUESTION.test(q))).toEqual([]);
    expect(JSON.parse(run.files['player.json'] ?? '{}')).toEqual({ name: 'Ada', zone: 'Europe/London', about: 'Learning Rust' });
    expect(JSON.parse(run.files['choices.json'] ?? '{}')).toEqual(savedChoices);
    expect(run.said.filter((line) => line === KEPT)).toHaveLength(1);
  });

  it('asks nothing before changing an AI whose files already use Hands-On', async () => {
    const run = copy({
      answers: [],
      consent: 'n',
      outside: {
        [SAVED_PLAYER]: JSON.stringify({ name: 'Ada', zone: 'Asia/Jakarta' }),
        [SAVED_CHOICES]: JSON.stringify(savedChoices),
        [CODEX_AGENTS]: `My own rules\n${HANDS_ON_LINE}\n`,
        [CODEX_HOOKS]: HOOKED,
      },
    });
    expect(await run.done).toBe(true);
    expect(run.asked.filter((q) => /\(y\/n\)/.test(q))).toEqual([]);
    expect(run.sounded).toEqual([]);
    expect(run.disk[CODEX_AGENTS]).toBe(`My own rules\n${HANDS_ON_LINE}\n`);
  });

  it('warns and backs up before adding the hooks to a Codex set up before it had them (shyden-labs/hands-on#31)', async () => {
    const run = copy({
      answers: [],
      outside: {
        [SAVED_PLAYER]: JSON.stringify({ name: 'Ada', zone: 'Asia/Jakarta' }),
        [SAVED_CHOICES]: JSON.stringify(savedChoices),
        [CODEX_AGENTS]: `${HANDS_ON_LINE}\n`,
        '/home/ada/.codex/config.toml': 'model = "x"\n',
      },
    });
    expect(await run.done).toBe(true);
    expect(run.asked.filter((q) => /\(y\/n\)/.test(q))).toHaveLength(1);
    expect(run.said).toContain('Backed up before the change:');
    expect(run.disk[CODEX_HOOKS]).toContain('hooks/codex.mjs');
    expect(run.disk['/home/ada/.codex/config.toml']).toContain('notifications = false');
  });

  describe('a Cursor set up before (shyden-labs/hands-on#32)', () => {
    const CURSOR_RULES = '/home/ada/.cursor/rules/hands-on.mdc';
    const CURSOR_HOOKS = '/home/ada/.cursor/hooks.json';
    const setUp = (more: Record<string, string> = {}) =>
      copy({
        answers: [],
        outside: {
          [SAVED_PLAYER]: JSON.stringify({ name: 'Ada', zone: 'Asia/Jakarta' }),
          [SAVED_CHOICES]: JSON.stringify({ ...savedChoices, ai: 'cursor' }),
          [CURSOR_RULES]: `---\nalwaysApply: true\n---\n\n${HANDS_ON_LINE}\n`,
          ...more,
        },
      });
    it('warns and backs up before adding the hooks it did not have', async () => {
      const run = setUp();
      expect(await run.done).toBe(true);
      expect(run.asked.filter((q) => /\(y\/n\)/.test(q))).toHaveLength(1);
      expect(run.said).toContain('Backed up before the change:');
      expect(run.disk[CURSOR_HOOKS]).toContain('hooks/cursor.mjs');
    });
    it('asks nothing once it has them', async () => {
      const hooked = JSON.stringify({ version: 1, hooks: { stop: [{ command: 'node "/code/hands-on/hooks/cursor.mjs" notify' }] } });
      const run = setUp({ [CURSOR_HOOKS]: hooked });
      expect(await run.done).toBe(true);
      expect(run.asked.filter((q) => /\(y\/n\)/.test(q))).toEqual([]);
    });
  });

  describe('a Gemini CLI set up before (shyden-labs/hands-on#33)', () => {
    const GEMINI_SETTINGS = '/home/ada/.gemini/settings.json';
    const setUp = (more: Record<string, string> = {}) =>
      copy({
        answers: [],
        outside: {
          [SAVED_PLAYER]: JSON.stringify({ name: 'Ada', zone: 'Asia/Jakarta' }),
          [SAVED_CHOICES]: JSON.stringify({ ...savedChoices, ai: 'gemini-cli' }),
          '/home/ada/.gemini/GEMINI.md': `${HANDS_ON_LINE}\n`,
          ...more,
        },
      });
    it('warns and backs up before adding the hooks it did not have', async () => {
      const run = setUp({ [GEMINI_SETTINGS]: '{"ui":{"theme":"GitHub"}}' });
      expect(await run.done).toBe(true);
      expect(run.asked.filter((q) => /\(y\/n\)/.test(q))).toHaveLength(1);
      expect(run.said).toContain('Backed up before the change:');
      expect(run.disk[GEMINI_SETTINGS]).toContain('hooks/gemini.mjs');
    });
    it('asks nothing once it has them', async () => {
      const hooked = JSON.stringify({ hooks: { AfterAgent: [{ hooks: [{ command: 'node "/code/hands-on/hooks/gemini.mjs" notify' }] }] } });
      const run = setUp({ [GEMINI_SETTINGS]: hooked });
      expect(await run.done).toBe(true);
      expect(run.asked.filter((q) => /\(y\/n\)/.test(q))).toEqual([]);
    });
  });

  describe('a GitHub Copilot set up before (shyden-labs/hands-on#34)', () => {
    const COPILOT_HOOKS = '/home/ada/.copilot/hooks/hands-on.json';
    const setUp = (more: Record<string, string> = {}) =>
      copy({
        answers: [],
        outside: {
          [SAVED_PLAYER]: JSON.stringify({ name: 'Ada', zone: 'Asia/Jakarta' }),
          [SAVED_CHOICES]: JSON.stringify({ ...savedChoices, ai: 'copilot' }),
          '/home/ada/.copilot/instructions/hands-on.instructions.md': `---\napplyTo: '**'\n---\n\n${HANDS_ON_LINE}\n`,
          ...more,
        },
      });
    it('warns before adding the hooks it did not have', async () => {
      const run = setUp();
      expect(await run.done).toBe(true);
      expect(run.asked.filter((q) => /\(y\/n\)/.test(q))).toHaveLength(1);
      expect(run.disk[COPILOT_HOOKS]).toContain('hooks/copilot.mjs');
    });
    it('asks nothing once it has them', async () => {
      const hooked = JSON.stringify({ version: 1, hooks: { Stop: [{ command: 'node "/code/hands-on/hooks/copilot.mjs" notify' }] } });
      const run = setUp({ [COPILOT_HOOKS]: hooked });
      expect(await run.done).toBe(true);
      expect(run.asked.filter((q) => /\(y\/n\)/.test(q))).toEqual([]);
    });
  });

  it('still warns before changing an AI whose files do not use Hands-On yet', async () => {
    const run = copy({
      answers: [],
      outside: { [SAVED_PLAYER]: JSON.stringify({ name: 'Ada', zone: 'Asia/Jakarta' }), [SAVED_CHOICES]: JSON.stringify(savedChoices) },
    });
    expect(await run.done).toBe(true);
    expect(run.asked.filter((q) => /\(y\/n\)/.test(q))).toHaveLength(1);
    expect(run.sounded).toEqual(['warning']);
  });

  it('asks only a question with no saved answer, keeping the rest', async () => {
    const run = copy({
      answers: ['2'],
      outside: { [SAVED_PLAYER]: JSON.stringify({ name: 'Ada', zone: 'Asia/Jakarta' }) },
    });
    expect(await run.done).toBe(true);
    expect(run.asked).not.toContain(NAME_QUESTION);
    expect(run.asked.filter((q) => AI_QUESTION.test(q))).toHaveLength(1);
    expect(JSON.parse(run.files['player.json'] ?? '{}')).toMatchObject({ name: 'Ada' });
    expect(JSON.parse(run.files['choices.json'] ?? '{}')).toMatchObject({ ai: 'codex', call: 'Ada' });
  });

  it('gives an answer a newer release added its default, keeping the saved ones', async () => {
    const { sound: _added, ...older } = savedChoices;
    const run = copy({
      answers: [],
      outside: {
        [SAVED_PLAYER]: JSON.stringify({ name: 'Ada', zone: 'Asia/Jakarta' }),
        [SAVED_CHOICES]: JSON.stringify(older),
        [CODEX_AGENTS]: `${HANDS_ON_LINE}\n`,
      },
    });
    expect(await run.done).toBe(true);
    expect(JSON.parse(run.files['choices.json'] ?? '{}')).toEqual({ ...older, sound: true });
  });

  it('asks again when a saved file cannot be read as answers, rather than stopping', async () => {
    const run = copy({ outside: { [SAVED_PLAYER]: '{ not json', [SAVED_CHOICES]: '["codex"]' } });
    expect(await run.done).toBe(true);
    expect(run.asked).toContain(NAME_QUESTION);
    expect(run.asked.filter((q) => AI_QUESTION.test(q))).toHaveLength(1);
    expect(run.said).not.toContain(KEPT);
  });

  it('asks again for a saved answer that is empty', async () => {
    const run = copy({ outside: { [SAVED_PLAYER]: JSON.stringify({ name: '  ' }), [SAVED_CHOICES]: 'null' } });
    expect(await run.done).toBe(true);
    expect(run.asked).toContain(NAME_QUESTION);
    expect(JSON.parse(run.files['player.json'] ?? '{}')).toMatchObject({ name: 'Ada' });
  });

  it('asks everything on a copy never set up, and says nothing was kept', async () => {
    const run = copy();
    expect(await run.done).toBe(true);
    expect(run.asked).toContain(NAME_QUESTION);
    expect(run.said).not.toContain(KEPT);
  });
});

describe('letting new releases reach the copy by themselves', () => {
  it("opens GitHub's token page filled in, and says which repository to pick", async () => {
    const { done, said } = copy();
    await done;
    expect(said).toContain(
      'Open https://github.com/settings/personal-access-tokens/new?name=Hands-On+updates&target_name=ada&expires_in=366&contents=write&pull_requests=write&workflows=write',
    );
    expect(said).toContain(
      'Under "Repository access", pick "Only select repositories" and choose hands-on, then press "Generate token" and copy it.',
    );
  });

  it('saves the token as a secret, never on a command line', async () => {
    const { done, ran, given } = copy({ hidden: [' github_pat_secret \n'] });
    expect(await done).toBe(true);
    expect(given['gh secret set HANDS_ON_UPDATE_TOKEN']).toBe('github_pat_secret');
    expect(ran.join('\n')).not.toContain('github_pat_secret');
  });

  it('keeps a saved token that has more than 30 days left, asking nothing (shyden-labs/hands-on#96)', async () => {
    const { done, ran, asked, said } = copy({
      prints: { 'gh secret list': 'HANDS_ON_UPDATE_TOKEN\n', 'gh variable get': '2027-12-13\n' },
    });
    expect(await done).toBe(true);
    expect(asked.filter((q) => q.startsWith('Paste the token'))).toEqual([]);
    expect(ran.filter((call) => call.startsWith('gh secret set') || call.startsWith('gh variable set'))).toEqual([]);
    expect(said).toContain('The update token is already saved, and lasts until 2027-12-13.');
  });
  // A token deleted or revoked on GitHub still has a far expiry saved, so the owner can ask for a new one
  // (shyden-labs/hands-on#183), as the update check's message tells them to.
  it('asks for a new token when told to with --new-token, even one with more than 30 days left', async () => {
    const { done, ran, asked, said } = copy({
      prints: { 'gh secret list': 'HANDS_ON_UPDATE_TOKEN\n', 'gh variable get': '2027-12-13\n' },
      args: ['--new-token'],
    });
    expect(await done).toBe(true);
    expect(asked.filter((q) => q.startsWith('Paste the token'))).toHaveLength(1);
    expect(ran).toContain('gh secret set HANDS_ON_UPDATE_TOKEN');
    expect(said).not.toContain('The update token is already saved, and lasts until 2027-12-13.');
  });
  it.each([
    ['it expires within 30 days', { 'gh secret list': 'HANDS_ON_UPDATE_TOKEN\n', 'gh variable get': '2027-01-10\n' }, {}],
    ['there is none', { 'gh secret list': 'SONAR_TOKEN\n', 'gh variable get': '2027-12-13\n' }, {}],
    ['its expiry cannot be read', { 'gh secret list': 'HANDS_ON_UPDATE_TOKEN\n' }, { 'gh variable get': 'variable not found' }],
    ['its expiry is not a date', { 'gh secret list': 'HANDS_ON_UPDATE_TOKEN\n', 'gh variable get': 'soon\n' }, {}],
  ])('asks for a new token when %s', async (_why, prints, fails) => {
    const { done, ran, asked } = copy({ prints, fails });
    expect(await done).toBe(true);
    expect(asked.filter((q) => q.startsWith('Paste the token'))).toHaveLength(1);
    expect(ran).toContain('gh secret set HANDS_ON_UPDATE_TOKEN');
  });

  // The token page opens by itself, prefilled, as the app's install page does (shyden-labs/hands-on#188); its address is
  // still printed, for when no browser opens.
  it('opens the prefilled new-token page in the browser, and still prints its address', async () => {
    const { done, opened, said } = copy({});
    expect(await done).toBe(true);
    const [page] = tokenPages(opened);
    expect(tokenPages(opened)).toHaveLength(1);
    expect(new URL(page ?? 'https://x').searchParams.get('name')).toBe('Hands-On updates');
    expect(said.some((line) => line.includes(page ?? 'none'))).toBe(true);
  });
  it('carries on with the printed address when no browser opens', async () => {
    const { done, opened, ran } = copy({ openFails: true });
    expect(await done).toBe(true);
    expect(tokenPages(opened)).toHaveLength(1);
    expect(ran).toContain('gh secret set HANDS_ON_UPDATE_TOKEN');
  });
  it('opens the new-token page with --new-token too', async () => {
    const { done, opened } = copy({
      prints: { 'gh secret list': 'HANDS_ON_UPDATE_TOKEN\n', 'gh variable get': '2027-12-13\n' },
      args: ['--new-token'],
    });
    expect(await done).toBe(true);
    expect(tokenPages(opened)).toHaveLength(1);
  });
  it('opens no token page when the saved token is kept', async () => {
    const { done, opened } = copy({ prints: { 'gh secret list': 'HANDS_ON_UPDATE_TOKEN\n', 'gh variable get': '2027-12-13\n' } });
    expect(await done).toBe(true);
    expect(tokenPages(opened)).toEqual([]);
  });

  it('stops and says what to do when no token is pasted', async () => {
    const { done, ran, said } = copy({ hidden: ['  '] });
    expect(await done).toBe(false);
    expect(ran.join('\n')).not.toContain('gh secret set');
    expect(said.at(-1)).toBe('Saving the update token did not work: no token was pasted. Put that right, then run this again.');
  });

  // GitHub documents open-pull-requests-limit: 0 as turning an updater's version updates off; security updates keep
  // their own limit. The change goes through GitHub, so it needs no git name on the player's machine, and comes before
  // main is protected.
  it("turns off Dependabot's version updates in the copy, through GitHub", async () => {
    const { done, given } = copy();
    expect(await done).toBe(true);
    expect(JSON.parse(given[`gh api --method PUT ${CONTENTS} --input -`] ?? '')).toEqual({
      message: 'chore: no Dependabot version updates in a copy (Refs shyden-labs/hands-on#98)',
      content: Buffer.from(DEPENDABOT_OFF).toString('base64'),
      sha: 'abc123',
    });
  });

  it("changes nothing when the copy's version updates are already off", async () => {
    const { done, ran } = copy({ outside: { [DEPENDABOT_AT]: DEPENDABOT_OFF } });
    expect(await done).toBe(true);
    expect(ran.join('\n')).not.toContain(CONTENTS);
  });

  it('turns on auto-merge and protects main with one required check', async () => {
    const { done, given } = copy();
    await done;
    expect(JSON.parse(given['gh api --method POST repos/{owner}/{repo}/rulesets --input -'] ?? '')).toEqual(RULESET);
  });

  it('leaves the ruleset alone when the copy already has it', async () => {
    const { done, ran } = copy({ prints: { 'gh api repos/{owner}/{repo}/rulesets': '[{"id":7,"name":"main"}]\n' } });
    expect(await done).toBe(true);
    expect(ran.join('\n')).not.toContain('--method POST repos/{owner}/{repo}/rulesets');
  });
});

// Sign in with GitHub (shyden-labs/hands-on#185): the setup has the shared Hands-On app installed on the copy.
describe('letting the page sign its owner in', () => {
  const signIn = { worker: 'https://sign-in.test', clientId: 'Iv1.test', app: 'hands-on' };
  const INSTALL = 'https://github.com/apps/hands-on/installations/new';
  /** The pauses the setup makes without this step, such as the warning's wait. */
  const pausesWithout = async () => {
    const { done, paused } = copy();
    await done;
    return paused.length;
  };

  it("opens the app's install page, waits until it is installed, and goes on", async () => {
    const { done, said, opened, got, paused } = copy({ signIn, installed: [false, false, true] });
    expect(await done).toBe(true);
    expect(said).toContain(`Opening ${INSTALL} so your page can sign you in. If it does not open, go there yourself.`);
    expect(otherPages(opened)).toEqual([INSTALL]);
    expect(got).toEqual(Array(3).fill('https://sign-in.test/installed?repo=ada/hands-on'));
    expect(paused.length - (await pausesWithout()), 'one 5 s wait between each ask').toBe(2);
    expect(paused.at(-1)).toBe(5);
    expect(said).toContain('Done: Letting your page sign you in');
    expect(said.indexOf('Done: Letting your page sign you in')).toBeGreaterThan(said.indexOf('Done: Turning on GitHub Pages'));
  });

  it('opens nothing when the app is already installed, as on a second run', async () => {
    const { done, said, opened } = copy({ signIn, installed: [true] });
    expect(await done).toBe(true);
    expect(otherPages(opened)).toEqual([]);
    expect(said).toContain('Done: Letting your page sign you in');
  });

  it('still prints the address and waits when no browser opens', async () => {
    const { done, said } = copy({ signIn, installed: [false, true], openFails: true });
    expect(await done).toBe(true);
    expect(said).toContain(`Opening ${INSTALL} so your page can sign you in. If it does not open, go there yourself.`);
  });

  it('stops after 10 minutes, naming what it waited for', async () => {
    const { done, said, paused } = copy({ signIn, installed: [false] });
    expect(await done).toBe(false);
    expect(paused.length - (await pausesWithout())).toBe(120);
    expect(paused.at(-1)).toBe(5);
    expect(said).toContain(
      'Letting your page sign you in did not work: the Hands-On app was not installed on ada/hands-on within 10 minutes. Put that right, then run this again.',
    );
  });

  it("stops, naming why, when the copy's GitHub address cannot be read", async () => {
    const { done, said, got } = copy({ signIn, origin: '/somewhere/on/disk' });
    expect(await done).toBe(false);
    expect(got).toEqual([]);
    expect(said).toContain(
      "Letting your page sign you in did not work: git's origin, /somewhere/on/disk, is not a GitHub repository. Put that right, then run this again.",
    );
  });

  it('is left out while the shared app does not exist yet', async () => {
    const { done, said, opened, got } = copy();
    expect(await done).toBe(true);
    expect(said.join('\n')).not.toContain('sign you in');
    expect([otherPages(opened), got]).toEqual([[], []]);
  });
});

describe('opening an address in the browser', () => {
  it.each([
    ['darwin', ['open', ['https://x.test']]],
    ['linux', ['xdg-open', ['https://x.test']]],
    ['win32', ['cmd', ['/c', 'start', '""', 'https://x.test']]],
  ] as const)('on %s', (platform, command) => {
    expect(opener(platform, 'https://x.test')).toEqual(command);
  });
});

// A step that fails stops the wizard with its own message, never a stack trace (shyden-labs/hands-on#23).
describe('a step of the setup that fails', () => {
  it('at its first call: says why and stops, instead of throwing', async () => {
    const why = '`git remote get-url origin` did not finish within 3 seconds, so it was stopped.';
    const { done, said } = copy({ fails: { 'git remote get-url origin': why } });
    await expect(done).resolves.toBe(false);
    expect(said.at(-1)).toBe(why);
  });
  it('at a step of its own: names the step and the reason, with one full stop between them', async () => {
    const { done, said } = copy({ fails: { 'gh repo view': '`gh repo view` did not finish within 3 seconds, so it was stopped.' } });
    await expect(done).resolves.toBe(false);
    expect(said.at(-1)).toBe(
      'Saving the update token did not work: `gh repo view` did not finish within 3 seconds, so it was stopped. Put that right, then run this again.',
    );
  });
});
