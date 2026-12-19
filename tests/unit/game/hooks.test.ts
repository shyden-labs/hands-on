// The hooks that make an AI coding tool keep to Hands-On, starting with Claude Code (shyden-labs/hands-on#30).
import { describe, expect, it } from 'vitest';
import { alertFor, alertOutput, installClaudeCode, messageOf, MODE_FILE, modeNow, sessionStart } from '../../../game/hooks.ts';

const ROOT = '/code/hands-on';
const HOME = '/home/ada';

/** A machine with these files on it, recording what the hook writes and removes. */
function machine(files: Record<string, string> = {}) {
  const disk = new Map(Object.entries(files));
  return {
    disk,
    read: (path: string) => disk.get(path) ?? '',
    save: (path: string, text: string) => void disk.set(path, text),
    remove: (path: string) => void disk.delete(path),
  };
}
const choices = (over: Record<string, unknown> = {}) => ({
  [`${ROOT}/choices.json`]: JSON.stringify({ call: 'Ada', ai: 'claude-code', mode: 'ask', notify: 'fully-auto', sound: true, ...over }),
});

describe('the start of a session', () => {
  it('asks how hands-on first, from the skill, and forgets the last session’s mode', () => {
    const m = machine({ ...choices(), [`${HOME}/${MODE_FILE}`]: 'full\n' });
    const said = sessionStart({ root: ROOT, home: HOME, ...m });
    expect(said).toContain(`${ROOT}/skills/hands-on/SKILL.md`);
    expect(said).toContain('Before any other work, ask how hands-on');
    expect(m.disk.get(`${HOME}/${MODE_FILE}`)).toBeUndefined();
  });
  it('asks too when the player has made no choices yet', () => {
    const m = machine();
    expect(sessionStart({ root: ROOT, home: HOME, ...m })).toContain('Before any other work, ask how hands-on');
  });
  for (const mode of ['auto', 'partial', 'full'])
    it(`uses ${mode} without asking when the player always wants it, and saves it for the other hooks`, () => {
      const m = machine(choices({ mode }));
      const said = sessionStart({ root: ROOT, home: HOME, ...m });
      expect(said).toContain(`This session is ${mode}, as the player chose: do not ask.`);
      expect(m.disk.get(`${HOME}/${MODE_FILE}`)).toBe(`${mode}\n`);
    });
});

describe('telling the player the AI needs them', () => {
  const at = (notify: string, mode: string | undefined, sound = true) => {
    const m = machine({ ...choices({ notify, sound }), ...(mode && { [`${HOME}/${MODE_FILE}`]: `${mode}\n` }) });
    return alertFor({ root: ROOT, home: HOME, ...m });
  };
  it('alerts, with the sound, in fully auto when the player may be away', () => {
    expect(at('fully-auto', 'auto')).toEqual({ show: true, sound: true });
  });
  it('treats a session whose mode is not chosen yet as fully auto', () => {
    expect(at('fully-auto', undefined)).toEqual({ show: true, sound: true });
  });
  for (const mode of ['partial', 'full'])
    it(`sends nothing in ${mode} hands-on, where the player is at the keyboard`, () => {
      expect(at('fully-auto', mode)).toEqual({ show: false, sound: false });
    });
  it('alerts in every mode when the player asked for that', () => {
    expect(at('always', 'full')).toEqual({ show: true, sound: true });
  });
  it('never alerts when the player said never', () => {
    expect(at('never', 'auto')).toEqual({ show: false, sound: false });
  });
  it('stays quiet when the player turned the sound off', () => {
    expect(at('always', 'auto', false)).toEqual({ show: true, sound: false });
  });
});

describe("installing the hooks into Claude Code's settings", () => {
  const SETTINGS = `${HOME}/.claude/settings.json`;
  const hooksOf = (m: ReturnType<typeof machine>) =>
    (JSON.parse(m.disk.get(SETTINGS) ?? '{}') as { hooks: Record<string, { matcher?: string; hooks: { command: string }[] }[]> }).hooks;
  it('adds a session start hook and a notification hook that run the Hands-On script', () => {
    const m = machine();
    installClaudeCode({ root: ROOT, home: HOME, ...m });
    const hooks = hooksOf(m);
    expect(hooks['SessionStart']?.[0]).toEqual({
      matcher: 'startup|clear',
      hooks: [{ type: 'command', command: `node "${ROOT}/hooks/claude-code.mjs" session-start` }],
    });
    expect(hooks['Notification']?.[0]).toEqual({ hooks: [{ type: 'command', command: `node "${ROOT}/hooks/claude-code.mjs" notify` }] });
  });
  it('keeps every hook and setting already there, and adds its own only once however often it runs', () => {
    const theirs = { model: 'opus', hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'echo hi' }] }] } };
    const m = machine({ [SETTINGS]: JSON.stringify(theirs) });
    installClaudeCode({ root: ROOT, home: HOME, ...m });
    installClaudeCode({ root: ROOT, home: HOME, ...m });
    const saved = JSON.parse(m.disk.get(SETTINGS) ?? '') as { model: string };
    expect(saved.model).toBe('opus');
    expect(hooksOf(m)['SessionStart']).toHaveLength(2);
    expect(hooksOf(m)['SessionStart']?.[0]?.hooks[0]?.command).toBe('echo hi');
    expect(hooksOf(m)['Notification']).toHaveLength(1);
  });
  it("turns off Claude Code's own alerts, which a hook cannot stop, so only the Hands-On hook decides", () => {
    const m = machine({ [SETTINGS]: JSON.stringify({ preferredNotifChannel: 'iterm2' }) });
    installClaudeCode({ root: ROOT, home: HOME, ...m });
    expect(JSON.parse(m.disk.get(SETTINGS) ?? '')).toMatchObject({ preferredNotifChannel: 'notifications_disabled' });
  });
});

describe('what the notification hook does', () => {
  const ESC = String.fromCodePoint(27);
  const BEL = String.fromCodePoint(7);
  it('shows a desktop alert through the terminal and plays the macOS sound', () => {
    expect(alertOutput({ show: true, sound: true }, 'Claude needs your permission', 'darwin')).toEqual({
      print: JSON.stringify({ terminalSequence: `${ESC}]777;notify;Hands-On;Claude needs your permission${BEL}` }),
      play: ['afplay', ['/System/Library/Sounds/Glass.aiff']],
    });
  });
  it('rings the terminal bell for the sound where there is no macOS sound player', () => {
    expect(alertOutput({ show: false, sound: true }, 'x', 'linux')).toEqual({ print: JSON.stringify({ terminalSequence: BEL }) });
  });
  it('keeps the alert to one line, with nothing that could end it early', () => {
    const out = alertOutput({ show: true, sound: false }, `a;b${BEL}\nc`, 'linux');
    expect(out.print).toBe(JSON.stringify({ terminalSequence: `${ESC}]777;notify;Hands-On;a b  c${BEL}` }));
  });
  it('does nothing at all when nothing is allowed', () => {
    expect(alertOutput({ show: false, sound: false }, 'x', 'darwin')).toEqual({ print: '' });
  });
});

describe("the event's message", () => {
  it('is what Claude Code says it needs', () => {
    expect(messageOf('{"message":"Claude needs your permission","notification_type":"permission_prompt"}')).toBe(
      'Claude needs your permission',
    );
  });
  it('falls back to a plain line when Claude Code sends none', () => {
    expect(messageOf('')).toBe('Claude needs you');
    expect(messageOf('{"message":7}')).toBe('Claude needs you');
  });
});

describe("the session's mode, for the recorder (shyden-labs/hands-on#41)", () => {
  const files = (kept: Record<string, string>) => (path: string) => kept[path] ?? '';
  const SESSION = '/home/ada/.claude/run/hands-on/abc-123';
  const SHARED = '/home/ada/.hands-on/mode';
  it("is the session's own, when several run at once, each with its mode", () => {
    expect(modeNow({ home: '/home/ada', session: 'abc-123', read: files({ [SESSION]: 'full\n', [SHARED]: 'partial\n' }) })).toBe('full');
  });
  it('is the saved one when the session has none of its own, or is not named', () => {
    expect(modeNow({ home: '/home/ada', session: 'abc-123', read: files({ [SHARED]: 'partial\n' }) })).toBe('partial');
    expect(modeNow({ home: '/home/ada', session: '', read: files({ [SHARED]: 'partial\n' }) })).toBe('partial');
  });
  it('is fully auto when none is saved, as the skill says, or the saved word is no mode', () => {
    expect(modeNow({ home: '/home/ada', session: 'abc-123', read: files({}) })).toBe('auto');
    expect(modeNow({ home: '/home/ada', session: 'abc-123', read: files({ [SESSION]: 'half', [SHARED]: '' }) })).toBe('auto');
  });
  it('never follows a session name that is a path', () => {
    const asked: string[] = [];
    modeNow({ home: '/home/ada', session: '../../secret', read: (path) => (asked.push(path), '') });
    expect(asked).toEqual([SHARED]);
  });
});
