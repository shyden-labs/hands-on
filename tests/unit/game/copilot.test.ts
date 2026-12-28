// The Hands-On hooks for GitHub Copilot in VS Code (shyden-labs/hands-on#34), from its own documentation, read 2026-12-20:
// code.visualstudio.com/docs/agent-customization/hooks and docs.github.com/en/copilot/reference/hooks-reference.
import { describe, expect, it } from 'vitest';
import { copilotContext, copilotHooks, copilotMessage, copilotResumes, installCopilot } from '../../../game/copilot.ts';

const ROOT = '/code/hands-on';
const HOME = '/home/ada';
const HOOKS = `${HOME}/.copilot/hooks/hands-on.json`;

/** Installs, and gives every file written and what the player is told. */
function install(env: Record<string, string> = {}) {
  const disk: Record<string, string> = {};
  const said = installCopilot({ root: ROOT, home: HOME, env, save: (path, text) => void (disk[path] = text) });
  return { disk, said: said.join('\n') };
}
// Run from Hands-On's own folder, as a project's folder may hold a program of the same name.
const ours = (what: string) => ({ type: 'command', command: `node "${ROOT}/hooks/copilot.mjs" ${what}`, cwd: ROOT, timeout: 10 });

describe('the hooks file', () => {
  it("is Hands-On's own, in ~/.copilot/hooks, so the player's other hook files are never touched", () => {
    expect(copilotHooks({ home: HOME, env: {} })).toBe(HOOKS);
  });
  it('is in COPILOT_HOME when it is set', () => {
    expect(copilotHooks({ home: HOME, env: { COPILOT_HOME: '/opt/copilot' } })).toBe('/opt/copilot/hooks/hands-on.json');
  });
});

describe('installing the hooks', () => {
  it('runs one when a session starts, and one when Copilot needs permission or ends its turn, and writes nothing else', () => {
    const { disk } = install();
    expect(Object.keys(disk)).toEqual([HOOKS]);
    expect(JSON.parse(disk[HOOKS] ?? '{}')).toEqual({
      version: 1,
      hooks: {
        SessionStart: [ours('session-start')],
        notification: [{ matcher: 'permission_prompt', ...ours('notify') }],
        Stop: [ours('notify')],
      },
    });
  });
  it("says to turn off Copilot's own notifications, as no hook can", () => {
    expect(install().said).toContain("Turn off Copilot's own notifications in its settings");
  });
});

it('gives the session its instructions as both the Copilot and the Local sessions of VS Code read them', () => {
  expect(JSON.parse(copilotContext('Ask first.'))).toEqual({
    additionalContext: 'Ask first.',
    hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: 'Ask first.' },
  });
});

describe('a session that goes on from before', () => {
  it.each([
    ['resume', true],
    ['startup', false],
    ['new', false],
  ])('is one whose source is resume: %s', (source, resumes) => {
    expect(copilotResumes(JSON.stringify({ hook_event_name: 'SessionStart', source }))).toBe(resumes);
  });
  it('is not one that says nothing', () => {
    expect(copilotResumes('')).toBe(false);
  });
});

describe('what the alert says', () => {
  it.each([
    ['{"notification_type":"permission_prompt","message":"rm"}', 'Copilot needs your permission'],
    ['{"hook_event_name":"Stop","stop_reason":"end_turn"}', 'Copilot has finished its turn'],
    ['', 'Copilot needs you'],
  ])('for %s', (event, message) => {
    expect(copilotMessage(event)).toBe(message);
  });
});
