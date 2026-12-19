// The Hands-On hooks for Gemini CLI (shyden-labs/hands-on#33), from its own documentation, read 2026-12-20:
// github.com/google-gemini/gemini-cli, docs/hooks/index.md, docs/hooks/reference.md and docs/reference/configuration.md.
import { describe, expect, it } from 'vitest';
import { geminiContext, geminiMessage, geminiResumes, installGemini } from '../../../game/gemini.ts';

const ROOT = '/code/hands-on';
const HOME = '/home/ada';
const SETTINGS = `${HOME}/.gemini/settings.json`;

/** Installs into a machine with this settings file, and gives the file afterwards and what the player is told. */
function install(before = '', times = 1) {
  const disk = new Map([[SETTINGS, before]]);
  const tools = {
    root: ROOT,
    home: HOME,
    read: (path: string) => disk.get(path) ?? '',
    save: (path: string, text: string) => void disk.set(path, text),
  };
  let said: string[] = [];
  for (let i = 0; i < times; i++) said = installGemini(tools);
  return { after: disk.get(SETTINGS) ?? '', said: said.join('\n') };
}
// Gemini CLI counts a hook's timeout in milliseconds.
const ours = (what: string) => ({
  hooks: [{ type: 'command', command: `node "${ROOT}/hooks/gemini.mjs" ${what}`, timeout: 10_000 }],
});

describe('installing the hooks', () => {
  it('runs one when a session starts, and one when Gemini CLI needs permission or ends its turn', () => {
    expect(JSON.parse(install().after)).toEqual({
      general: { enableNotifications: false },
      hooks: { SessionStart: [ours('session-start')], Notification: [ours('notify')], AfterAgent: [ours('notify')] },
    });
  });
  it('keeps the settings and hooks already there, and adds its own once however often it runs', () => {
    const audit = { matcher: '*', hooks: [{ type: 'command', command: './audit.sh' }] };
    const theirs = { general: { vimMode: true, enableNotifications: true }, ui: { theme: 'GitHub' }, hooks: { AfterAgent: [audit] } };
    expect(JSON.parse(install(JSON.stringify(theirs), 2).after)).toEqual({
      general: { vimMode: true, enableNotifications: false },
      ui: { theme: 'GitHub' },
      hooks: { AfterAgent: [audit, ours('notify')], SessionStart: [ours('session-start')], Notification: [ours('notify')] },
    });
  });
  it("says Gemini CLI's own alerts are off", () => {
    expect(install().said).toContain("Gemini CLI's own alerts are off");
  });
  it('leaves a file with comments as it was, as they would be lost, and says the hooks are not installed', () => {
    const commented = '{\n  // My theme\n  "ui": { "theme": "GitHub" }\n}\n';
    const { after, said } = install(commented);
    expect(after).toBe(commented);
    expect(said).toContain(`The Hands-On hooks are not installed: ${SETTINGS} has comments`);
    expect(said).not.toContain('own alerts are off');
  });
});

it('gives the session its instructions as Gemini CLI reads them', () => {
  expect(JSON.parse(geminiContext('Ask first.'))).toEqual({
    hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: 'Ask first.' },
  });
});

describe('a session that goes on from before', () => {
  it.each([
    ['resume', true],
    ['startup', false],
    ['clear', false],
  ])('is one whose source is resume: %s', (source, resumes) => {
    expect(geminiResumes(JSON.stringify({ hook_event_name: 'SessionStart', source }))).toBe(resumes);
  });
  it('is not one that says nothing', () => {
    expect(geminiResumes('')).toBe(false);
  });
});

describe('what the alert says', () => {
  it.each([
    ['{"hook_event_name":"Notification","notification_type":"ToolPermission","message":"rm"}', 'Gemini CLI needs your permission'],
    ['{"hook_event_name":"AfterAgent","prompt_response":"Hi"}', 'Gemini CLI has finished its turn'],
    ['', 'Gemini CLI needs you'],
  ])('for %s', (event, message) => {
    expect(geminiMessage(event)).toBe(message);
  });
});
