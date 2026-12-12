import { describe, expect, it } from 'vitest';
import { RESULTS } from '../../../game/publish.ts';
import { setUp } from '../../../game/setup.ts';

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
}
/** A copy of the repository being set up: what was asked, run, written and said. */
function copy({
  answers = ['Ada', ' Learning Rust ', '', '', '2'],
  fails = {},
  origin = 'https://github.com/ada/hands-on',
  outside = {},
  env = {},
  hidden = ['github_pat_secret'],
  prints = {},
}: Setting = {}) {
  const disk = { ...outside };
  const ran: string[] = [];
  const asked: string[] = [];
  const said: string[] = [];
  const files: Record<string, string> = {};
  const replies = [...answers];
  const pastes = [...hidden];
  /** Everything a command was given to read, by the command. */
  const given: Record<string, string> = {};
  const output: Record<string, string> = {
    'git remote get-url origin': `${origin}\n`,
    'gh repo view': 'ada\n',
    'gh api repos/{owner}/{repo}/rulesets': '[]\n',
    ...prints,
  };
  const setting = setUp({
    zone: 'Europe/London',
    now: new Date('2026-12-12T10:00:00Z'),
    root: '/code/hands-on',
    home: '/home/ada',
    env,
    read: (path: string) => disk[path] ?? '',
    save: (path: string, text: string) => void (disk[path] = text),
    ask: (question) => {
      asked.push(question);
      return Promise.resolve(replies.shift() ?? '');
    },
    askHidden: (question) => {
      asked.push(question);
      return Promise.resolve(pastes.shift() ?? '');
    },
    say: (line) => void said.push(line),
    write: (name, text) => void (files[name] = text),
    run: (command, args, input) => {
      const call = [command, ...args].join(' ');
      ran.push(call);
      if (input !== undefined) given[call] = input;
      const why = Object.entries(fails).find(([start]) => call.startsWith(start))?.[1];
      if (why) throw new Error(why);
      return Object.entries(output).find(([start]) => call.startsWith(start))?.[1] ?? '';
    },
  });
  return { asked, ran, said, files, disk, given, done: setting };
}

/** What pressing Enter at every choice saves, for a player who picked OpenAI Codex. */
const DEFAULTS = {
  call: 'Ada',
  ai: 'codex',
  mode: 'ask',
  fullyHandsOn: 'read-and-check',
  notify: 'fully-auto',
  sound: true,
};
/** The player's choices: kept on their own machine for the AI, never published (they may include pronouns). */
const choices = (files: Record<string, string>) => JSON.parse(files['choices.json'] ?? '') as Record<string, unknown>;

describe('setting up a copy', () => {
  it('makes the copy belong to its new owner, and publishes their page', async () => {
    const { done, files, ran, said } = copy();
    expect(await done).toBe(true);
    expect(JSON.parse(files['player.json'] ?? '')).toEqual({ name: 'Ada', zone: 'Europe/London', about: 'Learning Rust' });
    expect(choices(files)).toEqual(DEFAULTS);
    expect(ran).toEqual([
      'git remote get-url origin',
      'gh auth status',
      'gh api --method POST repos/{owner}/{repo}/pages -f build_type=workflow',
      'gh release view --json tagName --jq .tagName',
      'gh repo view --json owner --jq .owner.login',
      'gh secret set HANDS_ON_UPDATE_TOKEN',
      'gh variable set HANDS_ON_UPDATE_TOKEN_EXPIRES --body 2027-12-13',
      'gh api --method PATCH repos/{owner}/{repo} -F allow_auto_merge=true',
      'gh api repos/{owner}/{repo}/rulesets',
      'gh api --method POST repos/{owner}/{repo}/rulesets --input -',
      'git config hands-on.publish true',
      'node record.mjs --publish',
    ]);
    expect(said.at(-1)).toContain('Ready, Ada');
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
  it('needs no line about the player', async () => {
    const { done, files } = copy({ answers: ['Ada', ' ', '', '', '2'] });
    await done;
    expect(JSON.parse(files['player.json'] ?? '')).toEqual({ name: 'Ada', zone: 'Europe/London' });
  });
  it('asks again until it has a name', async () => {
    const { done, files } = copy({ answers: ['', '   ', ' Grace ', '', '', '', '2'] });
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
    ['gh api --method POST repos/{owner}/{repo}/rulesets', 'HTTP 422', 'Letting updates merge themselves'],
    ['node record.mjs', 'no network', 'Publishing the page'],
  ])('stops and says what to do when "%s" fails', async (start, why, says) => {
    const { done, said } = copy({ fails: { [start]: why } });
    expect(await done).toBe(false);
    expect(said.at(-1)).toContain(says);
    expect(said.at(-1)).toContain(why);
  });

  it('asks every personal choice, in order, saying what Enter does', async () => {
    const { asked, done } = copy();
    await done;
    expect(asked).toEqual([
      'What name should your page show? ',
      'A line about you, shown under your name (press Enter for none): ',
      'What should the AI call you? (press Enter for Ada) ',
      'Your pronouns, such as she/her, he/him or they/them (press Enter to skip; the AI then uses they/them): ',
      'Which coding AI do you use?\n  1. Claude Code\n  2. OpenAI Codex\n  3. Cursor\n  4. Gemini CLI\n  5. GitHub Copilot\n  6. Another coding AI\n  7. A chat AI that reads no files\nType its number: ',
      'How hands-on by default?\n  1. Ask me at the start of every session (press Enter)\n  2. Always fully auto: the AI does the work\n  3. Always partially hands-on: I type the code that makes each test pass\n  4. Always fully hands-on: the AI only teaches and checks\nType its number: ',
      'In fully hands-on, what may the AI still do itself?\n  1. Read and run checks (press Enter)\n  2. Only read\n  3. Run checks, and handle tickets, commits and pull requests\nType its number: ',
      'When should the AI notify you that it needs you?\n  1. Only in fully auto, when you may be away (press Enter)\n  2. In every mode\n  3. Never\nType its number: ',
      'Play a sound when the AI needs you? (Y/n) ',
      'Paste the token here (it stays hidden as you paste): ',
    ]);
  });
  it('saves every choice the player makes', async () => {
    const { done, files } = copy({ answers: ['Ada', '', ' Addy ', ' she/her ', '1', '3', '3', '2', 'n'] });
    expect(await done).toBe(true);
    expect(choices(files)).toEqual({
      call: 'Addy',
      pronouns: 'she/her',
      ai: 'claude-code',
      mode: 'partial',
      fullyHandsOn: 'checks-and-paperwork',
      notify: 'always',
      sound: false,
    });
  });
  it.each([
    ['3', 'cursor'],
    ['4', 'gemini-cli'],
    ['5', 'copilot'],
    ['6', 'other'],
    ['7', 'chat'],
  ])('knows AI number %s as %s', async (pick, ai) => {
    const { done, files } = copy({ answers: ['Ada', '', '', '', pick] });
    await done;
    expect(choices(files)['ai']).toBe(ai);
  });
  it.each([
    ['2', 'auto'],
    ['4', 'full'],
  ])('knows mode number %s as %s', async (pick, mode) => {
    const { done, files } = copy({ answers: ['Ada', '', '', '', '2', pick] });
    await done;
    expect(choices(files)['mode']).toBe(mode);
  });
  it('knows the read-only limit and never notifying', async () => {
    const { done, files } = copy({ answers: ['Ada', '', '', '', '2', '', '2', '3', 'yes'] });
    await done;
    expect(choices(files)).toMatchObject({ fullyHandsOn: 'read', notify: 'never', sound: true });
  });
  it('asks again until the AI is chosen, and when a number is not on the list', async () => {
    const { asked, done, files } = copy({ answers: ['Ada', '', '', '', '', '9', 'two', ' 2 ', '0', ''] });
    await done;
    expect(asked.filter((q) => q.startsWith('Which coding AI'))).toHaveLength(4);
    expect(asked.filter((q) => q.startsWith('How hands-on'))).toHaveLength(2);
    expect(choices(files)).toMatchObject({ ai: 'codex', mode: 'ask' });
  });
  it.each(['no', ' NO ', 'n'])('takes %j as no sound', async (answer) => {
    const { done, files } = copy({ answers: ['Ada', '', '', '', '2', '', '', '', answer] });
    await done;
    expect(choices(files)['sound']).toBe(false);
  });
  it('asks again when the sound answer is neither yes nor no', async () => {
    const { asked, done, files } = copy({ answers: ['Ada', '', '', '', '2', '', '', '', 'maybe', 'N'] });
    await done;
    expect(asked.filter((q) => q.startsWith('Play a sound'))).toHaveLength(2);
    expect(choices(files)['sound']).toBe(false);
  });
  it('never publishes the choices', () => {
    expect(RESULTS).not.toContain('choices.json');
  });
  const LINE = 'Hands-On: at the start of every session, read /code/hands-on/skills/hands-on/SKILL.md and follow it.';
  it.each([
    ['1', '/home/ada/.claude/CLAUDE.md'],
    ['2', '/home/ada/.codex/AGENTS.md'],
    ['4', '/home/ada/.gemini/GEMINI.md'],
  ])('with AI number %s, tells it in %s to use Hands-On every session', async (pick, file) => {
    const { disk, done, said } = copy({ answers: ['Ada', '', '', '', pick] });
    expect(await done).toBe(true);
    expect(disk[file]).toBe(`${LINE}\n`);
    expect(said).toContain('Done: Telling your AI to use Hands-On every session');
  });
  it('keeps what the instructions file already says, and adds the line once however often it runs', async () => {
    const before = '# My rules\nBe brief.';
    const first = copy({ answers: ['Ada', '', '', '', '1'], outside: { '/home/ada/.claude/CLAUDE.md': before } });
    await first.done;
    expect(first.disk['/home/ada/.claude/CLAUDE.md']).toBe(`${before}\n\n${LINE}\n`);
    const again = copy({ answers: ['Ada', '', '', '', '1'], outside: first.disk });
    await again.done;
    expect(again.disk['/home/ada/.claude/CLAUDE.md']).toBe(`${before}\n\n${LINE}\n`);
  });
  it('installs the Hands-On hooks into Claude Code for every project, and says it turned off Claude Code’s own alerts', async () => {
    const { disk, said, done } = copy({ answers: ['Ada', '', '', '', '1'] });
    expect(await done).toBe(true);
    const settings = JSON.parse(disk['/home/ada/.claude/settings.json'] ?? '{}') as { hooks?: Record<string, unknown> };
    expect(Object.keys(settings.hooks ?? {})).toEqual(['SessionStart', 'Notification']);
    expect(said).toContain('Done: Installing the Hands-On hooks');
    expect(said.join('\n')).toContain("Claude Code's own alerts are off: Hands-On alerts you when your choices allow it.");
  });
  it('installs no hooks for an AI they are not made for yet', async () => {
    const { disk, said, done } = copy();
    expect(await done).toBe(true);
    expect(disk['/home/ada/.claude/settings.json']).toBeUndefined();
    expect(said).not.toContain('Done: Installing the Hands-On hooks');
  });
  it("uses Codex's own home when CODEX_HOME is set", async () => {
    const { disk, done } = copy({ answers: ['Ada', '', '', '', '2'], env: { CODEX_HOME: '/work/codex' } });
    await done;
    expect(disk['/work/codex/AGENTS.md']).toBe(`${LINE}\n`);
    expect(disk['/home/ada/.codex/AGENTS.md']).toBeUndefined();
  });
  it('gives GitHub Copilot an instructions file that applies everywhere', async () => {
    const { disk, done } = copy({ answers: ['Ada', '', '', '', '5'] });
    await done;
    expect(disk['/home/ada/.copilot/instructions/hands-on.instructions.md']).toBe(`---\napplyTo: '**'\n---\n\n${LINE}\n`);
  });
  it('gives Cursor an always-on rule, and says where to paste the line if Cursor does not load it', async () => {
    const { disk, done, said } = copy({ answers: ['Ada', '', '', '', '3'] });
    await done;
    expect(disk['/home/ada/.cursor/rules/hands-on.mdc']).toBe(`---\nalwaysApply: true\n---\n\n${LINE}\n`);
    expect(said.join('\n')).toContain(`Settings, Rules, User Rules: ${LINE}`);
  });
  it.each([
    ['6', 'your AI'],
    ['7', 'your chat'],
  ])('with AI number %s, writes nothing outside the copy and says what to add', async (pick, where) => {
    const { disk, done, said } = copy({ answers: ['Ada', '', '', '', pick] });
    expect(await done).toBe(true);
    expect(disk).toEqual({});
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

  it('stops and says what to do when no token is pasted', async () => {
    const { done, ran, said } = copy({ hidden: ['  '] });
    expect(await done).toBe(false);
    expect(ran.join('\n')).not.toContain('gh secret set');
    expect(said.at(-1)).toBe('Saving the update token did not work: no token was pasted. Put that right, then run this again.');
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
