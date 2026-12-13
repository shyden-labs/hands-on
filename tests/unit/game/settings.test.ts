// npm run settings: every setting the wizard no longer asks, changed at any time (shyden-labs/hands-on#90).
import { describe, expect, it } from 'vitest';
import { changeSettings } from '../../../game/settings.ts';

const ROOT = '/code/hands-on';
const PLAYER = { name: 'Ada', zone: 'Europe/London' };
const CHOSEN = { call: 'Ada', ai: 'codex', mode: 'ask', fullyHandsOn: 'read-and-check', notify: 'fully-auto', sound: true };

/** A set-up copy whose owner answers with `answers`: what was asked, run, written, saved and said. */
function copy(answers: string[], player: object | null = PLAYER, chosen: object | null = CHOSEN) {
  const disk: Record<string, string> = {
    ...(player && { [`${ROOT}/player.json`]: `${JSON.stringify(player)}\n` }),
    ...(chosen && { [`${ROOT}/choices.json`]: `${JSON.stringify(chosen)}\n` }),
  };
  const asked: string[] = [];
  const said: string[] = [];
  const ran: string[] = [];
  const replies = [...answers];
  const done = changeSettings({
    root: ROOT,
    home: '/home/ada',
    env: {},
    read: (path) => disk[path] ?? '',
    save: (path, text) => void (disk[path] = text),
    write: (name, text) => void (disk[`${ROOT}/${name}`] = text),
    ask: (question) => {
      asked.push(question);
      const reply = replies.shift();
      return reply === undefined ? Promise.reject(new Error(`no answer left for: ${question}`)) : Promise.resolve(reply);
    },
    say: (line) => void said.push(line),
    run: (command, args) => {
      ran.push([command, ...args].join(' '));
      return '';
    },
  });
  const json = (name: string) => JSON.parse(disk[`${ROOT}/${name}`] ?? '') as Record<string, unknown>;
  return { done, asked, said, ran, disk, json };
}

describe('npm run settings', () => {
  it('lists every setting with its value, and finishes at Enter changing nothing', async () => {
    const { done, said, asked, ran, json } = copy(['']);
    expect(await done).toBe(true);
    expect(said.slice(0, 9)).toEqual([
      'Your settings:',
      '  1. Name: Ada',
      '  2. A line about you: none',
      '  3. What the AI calls you: Ada',
      '  4. Coding AI: OpenAI Codex',
      '  5. Hands-on mode: Ask me at the start of every session',
      '  6. In fully hands-on, the AI may: Read and run checks',
      '  7. Notifications: Only in fully auto, when you may be away',
      '  8. Sound: on',
    ]);
    expect(said.join('\n')).not.toMatch(/pronoun/i);
    expect(asked).toEqual(['Type a number to change it, or press Enter to finish: ']);
    expect(said.at(-1)).toBe('Nothing changed.');
    expect(ran).toEqual([]);
    expect(json('player.json')).toEqual(PLAYER);
    expect(json('choices.json')).toEqual(CHOSEN);
  });

  it('changes the name and the line about you, keeping the rest, and publishes the page again', async () => {
    const { done, ran, said, json } = copy(['1', ' Grace ', '2', ' Learning Rust ', '']);
    expect(await done).toBe(true);
    expect(json('player.json')).toEqual({ name: 'Grace', zone: 'Europe/London', about: 'Learning Rust' });
    expect(json('choices.json')).toEqual(CHOSEN);
    expect(ran).toEqual(['node record.mjs --publish']);
    expect(said.at(-1)).toBe('Saved. Your page is being built again with the change.');
  });

  it('keeps the name when nothing is typed, and takes the line away when a space is', async () => {
    const { done, ran, json } = copy(['1', '  ', '2', ' ', ''], { ...PLAYER, about: 'Old line' });
    expect(await done).toBe(true);
    expect(json('player.json')).toEqual(PLAYER);
    expect(ran).toEqual(['node record.mjs --publish']);
  });

  it('changes what the AI calls the player, and goes back to the name when nothing is typed', async () => {
    const first = copy(['3', ' Addy ', '']);
    expect(await first.done).toBe(true);
    expect(first.json('choices.json')).toEqual({ ...CHOSEN, call: 'Addy' });
    expect(first.ran).toEqual([]);
    expect(first.said.at(-1)).toBe('Saved.');
    const again = copy(['3', '', ''], PLAYER, { ...CHOSEN, call: 'Addy' });
    expect(await again.done).toBe(true);
    expect(again.json('choices.json')).toEqual(CHOSEN);
  });

  it('never asks for pronouns, and drops pronouns an older copy saved (shyden-labs/hands-on#126)', async () => {
    const { done, asked, json } = copy(['', ''], PLAYER, { ...CHOSEN, pronouns: 'she/her' });
    expect(await done).toBe(true);
    expect(asked.join('\n')).not.toMatch(/pronoun/i);
    expect(json('choices.json')).toEqual(CHOSEN);
  });

  it.each([
    ['5', '2', { mode: 'auto' }],
    ['5', '4', { mode: 'full' }],
    ['5', '3', { mode: 'partial' }],
    ['6', '2', { fullyHandsOn: 'read' }],
    ['6', '3', { fullyHandsOn: 'checks-and-paperwork' }],
    ['7', '2', { notify: 'always' }],
    ['7', '3', { notify: 'never' }],
    ['8', 'n', { sound: false }],
    ['8', ' NO ', { sound: false }],
  ])('setting %s, answer %j, saves %o', async (pick, answer, saved) => {
    const { done, json } = copy([pick, answer, '']);
    expect(await done).toBe(true);
    expect(json('choices.json')).toEqual({ ...CHOSEN, ...saved });
  });

  it('takes Enter as the first choice of a menu, and yes for the sound', async () => {
    const { done, json } = copy(['5', '', '8', 'yes', ''], PLAYER, { ...CHOSEN, mode: 'full', sound: false });
    expect(await done).toBe(true);
    expect(json('choices.json')).toEqual(CHOSEN);
  });

  it('asks again when an answer is not on the list', async () => {
    const { done, asked, json } = copy(['12', '9', 'x', '5', '9', ' 2 ', '8', 'maybe', 'n', '']);
    expect(await done).toBe(true);
    expect(asked.filter((q) => q.startsWith('Type a number to change it'))).toHaveLength(6);
    expect(asked.filter((q) => q.startsWith('How hands-on by default?'))).toHaveLength(2);
    expect(asked.filter((q) => q.startsWith('Play a sound'))).toHaveLength(2);
    expect(json('choices.json')).toMatchObject({ mode: 'auto', sound: false });
  });

  it('changing the coding AI tells the new one to use Hands-On and installs its hooks', async () => {
    const { done, disk, said, json } = copy(['4', '1', '']);
    expect(await done).toBe(true);
    expect(json('choices.json')).toEqual({ ...CHOSEN, ai: 'claude-code' });
    expect(disk['/home/ada/.claude/CLAUDE.md']).toContain(`read ${ROOT}/skills/hands-on/SKILL.md`);
    expect(disk['/home/ada/.claude/settings.json']).toContain('hands-on');
    expect(said).toContain("Claude Code's own alerts are off: Hands-On alerts you when your choices allow it.");
  });

  it.each([
    ['empty', {}, {}],
    ['missing', null, null],
  ])('says how to set the copy up first when its files are %s', async (_how, player, chosen) => {
    const { done, said } = copy([''], player, chosen);
    expect(await done).toBe(false);
    expect(said).toEqual(['This copy is not set up yet. Run npm run setup first.']);
  });

  it('shows the name for what the AI calls the player when none is saved, and a value it does not know as not set', async () => {
    const { call: _call, ...noCall } = CHOSEN;
    const { done, said } = copy([''], PLAYER, { ...noCall, mode: 'sometimes' });
    expect(await done).toBe(true);
    expect(said).toContain('  3. What the AI calls you: Ada');
    expect(said).toContain('  5. Hands-on mode: not set');
  });

  it('changing to an AI other than Claude Code tells it, and installs no hooks', async () => {
    const { done, disk, said, json } = copy(['4', '4', ''], PLAYER, { ...CHOSEN, ai: 'claude-code' });
    expect(await done).toBe(true);
    expect(json('choices.json')['ai']).toBe('gemini-cli');
    expect(disk['/home/ada/.gemini/GEMINI.md']).toContain(`read ${ROOT}/skills/hands-on/SKILL.md`);
    expect(disk['/home/ada/.claude/settings.json']).toBeUndefined();
    expect(said.join('\n')).not.toContain("Claude Code's own alerts");
  });
});
