// Before Hands-On changes how the player's AI behaves, the player sees a warning that stands out, waits, says yes, and
// gets a backup of everything changed (shyden-labs/hands-on#165; Shyden, 2026-12-13: "display a warning and get the
// user to confirm it ... wait several seconds ... automatically make a backup ... tell them what we backed up and where").
import { describe, expect, it } from 'vitest';
import { agreeToChange, aiFiles, backUp, backupReport } from '../../../game/consent.ts';

const HOME = '/home/ada';
const NOW = new Date('2026-12-13T08:40:00Z');
const ESC = String.fromCharCode(27);

/** A player at the warning: their answers in turn, and what was said, asked and waited for, in order. */
function warned(answers: string[], env: Record<string, string | undefined> = {}) {
  const events: string[] = [];
  const said: string[] = [];
  const tools = {
    env,
    home: HOME,
    sound: () => {
      events.push('sound');
      return Promise.resolve();
    },
    say: (line: string) => {
      said.push(line);
      events.push('say');
    },
    ask: (question: string) => {
      events.push(`ask ${question}`);
      return Promise.resolve(answers.shift() ?? '');
    },
    pause: (seconds: number) => {
      events.push(`pause ${seconds}`);
      return Promise.resolve();
    },
  };
  return { tools, events, said };
}

const FILES = [`${HOME}/.claude/CLAUDE.md`, `${HOME}/.claude/settings.json`];

describe('the files a change to the AI writes', () => {
  it.each([
    ['claude-code', [`${HOME}/.claude/CLAUDE.md`, `${HOME}/.claude/settings.json`]],
    ['codex', [`${HOME}/.codex/AGENTS.md`, `${HOME}/.codex/hooks.json`, `${HOME}/.codex/config.toml`]],
    ['gemini-cli', [`${HOME}/.gemini/GEMINI.md`, `${HOME}/.gemini/settings.json`]],
    ['antigravity', [`${HOME}/.gemini/GEMINI.md`]],
    ['copilot', [`${HOME}/.copilot/instructions/hands-on.instructions.md`, `${HOME}/.copilot/hooks/hands-on.json`]],
    ['cursor', [`${HOME}/.cursor/rules/hands-on.mdc`, `${HOME}/.cursor/hooks.json`]],
    ['other', []],
  ])('lists what %s changes', (ai, files) => {
    expect(aiFiles(ai, { home: HOME, env: {} })).toEqual(files);
  });

  it("follows Codex's own home", () => {
    expect(aiFiles('codex', { home: HOME, env: { CODEX_HOME: '/opt/codex' } })).toEqual([
      '/opt/codex/AGENTS.md',
      '/opt/codex/hooks.json',
      '/opt/codex/config.toml',
    ]);
  });
});

describe('the warning before the AI is changed', () => {
  it('names every file, says what it does, that Hands-On cannot undo it, and that a backup is made', async () => {
    const { tools, said } = warned(['yes']);
    await agreeToChange(tools, FILES);
    const text = said.join('\n');
    for (const file of ['~/.claude/CLAUDE.md', '~/.claude/settings.json']) expect(text).toContain(file);
    expect(text).toMatch(/WARNING/);
    // Shyden, 2026-12-13: pre-release, likely bugs that could be fatal, never on production (shyden-labs/hands-on#167).
    expect(text).toContain('PRE-RELEASE SOFTWARE');
    expect(text).toMatch(/likely to contain bugs/);
    expect(text).toMatch(/could be fatal/);
    expect(text).toMatch(/Do not run it on production systems/);
    expect(text).toMatch(/changes how your coding AI behaves in every project/);
    expect(text).toMatch(/Hands-On cannot undo this/);
    expect(text).toMatch(/backup of these files is made first/);
    expect(text).toMatch(/make a copy of your own too/);
  });

  it('stands out in bold white on red, with the chosen art: caution tape, a triangle and WARNING in block letters', async () => {
    const { tools, said } = warned(['yes']);
    await agreeToChange(tools, FILES);
    const text = said.join('\n');
    expect(text).toContain(`${ESC}[1;97;41m`);
    expect(said.filter((line) => line.includes(' CAUTION '))).toHaveLength(2);
    expect(text).toContain('/  !!  \\');
    expect(text).toContain('█ █ █  █████  ████   █ █ █   █   █ █ █  █  ██');
  });

  it('makes the tape as wide as the box, so the warning is one clean block', async () => {
    const { tools, said } = warned(['yes']);
    await agreeToChange(tools, FILES);
    const shown = said.map((line) => line.replace(new RegExp(`${ESC}\\[[0-9;]*m`, 'g'), ''));
    const tape = shown.filter((line) => line.includes(' CAUTION '));
    const box = shown.filter((line) => line.includes('PRE-RELEASE SOFTWARE'));
    expect(tape).toHaveLength(2);
    expect(tape.map((line) => line.length)).toEqual([box[0]?.length, box[0]?.length]);
  });

  it('sounds once as it shows, before the wait', async () => {
    const { tools, events } = warned(['yes']);
    await agreeToChange(tools, FILES);
    expect(events.filter((event) => event === 'sound')).toHaveLength(1);
    expect(events.indexOf('sound')).toBeLessThan(events.indexOf('pause 5'));
  });

  it('makes no sound when there is none to make', async () => {
    const { tools, events } = warned(['yes']);
    await agreeToChange({ ...tools, sound: undefined }, FILES);
    expect(events).not.toContain('sound');
  });

  it.each([{ NO_COLOR: '1' }, { TERM: 'dumb' }])('has no colour with %o', async (env) => {
    const { tools, said } = warned(['yes'], env);
    await agreeToChange(tools, FILES);
    expect(said.join('\n')).not.toContain(ESC);
  });

  it('waits 5 seconds, saying so, before it takes an answer', async () => {
    const { tools, events, said } = warned(['yes']);
    await agreeToChange(tools, FILES);
    const firstAsk = events.findIndex((event) => event.startsWith('ask'));
    expect(events.indexOf('pause 5')).toBeGreaterThan(-1);
    expect(events.indexOf('pause 5')).toBeLessThan(firstAsk);
    expect(said.join('\n')).toContain('Read it first: you can answer in 5 seconds.');
  });

  it.each(['yes', 'y', 'YES', ' Yes '])('goes ahead on %j', async (answer) => {
    expect(await agreeToChange(warned([answer]).tools, FILES)).toBe(true);
  });

  it.each(['no', 'n', 'NO'])('changes nothing on %j', async (answer) => {
    expect(await agreeToChange(warned([answer]).tools, FILES)).toBe(false);
  });

  it('asks again until it gets a yes or a no', async () => {
    const { tools, events, said } = warned(['', 'maybe', 'yes']);
    expect(await agreeToChange(tools, FILES)).toBe(true);
    expect(events.filter((event) => event.startsWith('ask'))).toHaveLength(3);
    expect(events.find((event) => event.startsWith('ask'))).toBe('ask Accept this warning and continue? (y/n) ');
    expect(said.filter((line) => line === 'This one needs an answer: type y or n.')).toHaveLength(2);
  });
});

describe('the backup made before the change', () => {
  function disk(files: Record<string, string>) {
    const saved: Record<string, string> = {};
    return {
      saved,
      tools: {
        home: HOME,
        now: NOW,
        read: (path: string) => files[path] ?? '',
        exists: (path: string) => path in files,
        save: (path: string, text: string) => void (saved[path] = text),
      },
    };
  }

  it('copies each file that exists, keeping its path under the home folder, and notes the new ones', () => {
    const { tools, saved } = disk({ [`${HOME}/.claude/CLAUDE.md`]: 'my rules\n' });
    const backups = backUp(tools, FILES);
    const copy = `${HOME}/.hands-on/backups/2026-12-13T08-40-00Z/.claude/CLAUDE.md`;
    expect(saved).toEqual({ [copy]: 'my rules\n' });
    expect(backups).toEqual([
      { path: `${HOME}/.claude/CLAUDE.md`, copy },
      { path: `${HOME}/.claude/settings.json`, copy: undefined },
    ]);
  });

  it('keeps an empty file too', () => {
    const { tools, saved } = disk({ [`${HOME}/.claude/CLAUDE.md`]: '' });
    backUp(tools, [`${HOME}/.claude/CLAUDE.md`]);
    expect(Object.values(saved)).toEqual(['']);
  });

  it('keeps a file outside the home folder under its full path', () => {
    const { tools, saved } = disk({ '/opt/codex/AGENTS.md': 'codex rules\n' });
    backUp(tools, ['/opt/codex/AGENTS.md']);
    expect(Object.keys(saved)).toEqual([`${HOME}/.hands-on/backups/2026-12-13T08-40-00Z/opt/codex/AGENTS.md`]);
  });

  it('tells the player what was backed up, where, and how to put it back, and which files are new', () => {
    const copy = `${HOME}/.hands-on/backups/2026-12-13T08-40-00Z/.claude/CLAUDE.md`;
    const lines = backupReport(
      [
        { path: `${HOME}/.claude/CLAUDE.md`, copy },
        { path: `${HOME}/.claude/settings.json`, copy: undefined },
      ],
      HOME,
    );
    expect(lines).toEqual([
      'Backed up before the change:',
      '  ~/.claude/CLAUDE.md',
      '    copy: ~/.hands-on/backups/2026-12-13T08-40-00Z/.claude/CLAUDE.md',
      `    to put it back: cp "${copy}" "${HOME}/.claude/CLAUDE.md"`,
      'New, so nothing to back up (to undo, delete it):',
      '  ~/.claude/settings.json',
    ]);
  });
});
