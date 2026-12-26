// The script Gemini CLI runs for the Hands-On hooks, run as it runs it (shyden-labs/hands-on#33).
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { expect, it } from 'vitest';

/**
 * A copy holding the hook script and the player's choices, a home for the mode, and Linux's notifier replaced by one
 * that writes down what it was asked to show, as CI has no desktop.
 */
function player(choices: Record<string, unknown>) {
  const root = mkdtempSync(join(tmpdir(), 'gemini-root-'));
  const home = mkdtempSync(join(tmpdir(), 'gemini-home-'));
  const bin = mkdtempSync(join(tmpdir(), 'gemini-bin-'));
  const shown = join(bin, 'shown');
  writeFileSync(join(bin, 'notify-send'), `#!/bin/sh\nprintf '%s\\n' "$@" >> '${shown}'\n`);
  chmodSync(join(bin, 'notify-send'), 0o755);
  cpSync('hooks', join(root, 'hooks'), { recursive: true });
  cpSync('game', join(root, 'game'), { recursive: true });
  copyFileSync('package.json', join(root, 'package.json'));
  writeFileSync(
    join(root, 'choices.json'),
    JSON.stringify({ call: 'Ada', ai: 'gemini-cli', notify: 'fully-auto', sound: false, ...choices }),
  );
  const run = (what: string, input: object) =>
    spawnSync(process.execPath, [join(root, 'hooks', 'gemini.mjs'), what], {
      input: JSON.stringify(input),
      encoding: 'utf8',
      env: { ...process.env, HOME: home, PATH: `${bin}${delimiter}${process.env['PATH'] ?? ''}` },
    });
  return { root, home, run, shown: () => (existsSync(shown) ? readFileSync(shown, 'utf8') : '') };
}

it('tells Gemini CLI what to do at the start of a session, and saves a mode the player always wants', () => {
  const { root, home, run } = player({ mode: 'partial' });
  const out = run('session-start', { hook_event_name: 'SessionStart', source: 'startup' });
  expect(out.status, out.stderr).toBe(0);
  const { hookSpecificOutput } = JSON.parse(out.stdout) as { hookSpecificOutput: { additionalContext: string } };
  const told = hookSpecificOutput.additionalContext;
  expect(told).toContain(`${root}/skills/hands-on/SKILL.md`);
  expect(told).toContain('This session is partial');
  expect(readFileSync(join(home, '.hands-on', 'mode'), 'utf8')).toBe('partial\n');
});

it('asks nothing again when a session goes on from before, and keeps its mode', () => {
  const { home, run } = player({ mode: 'ask' });
  mkdirSync(join(home, '.hands-on'), { recursive: true });
  writeFileSync(join(home, '.hands-on', 'mode'), 'full\n');
  const out = run('session-start', { hook_event_name: 'SessionStart', source: 'resume' });
  expect(out.status, out.stderr).toBe(0);
  expect(JSON.parse(out.stdout)).toEqual({});
  expect(readFileSync(join(home, '.hands-on', 'mode'), 'utf8')).toBe('full\n');
});

it('alerts the player in fully auto and sends nothing in a hands-on mode, asking Gemini CLI for nothing either way', () => {
  const { home, run, shown } = player({ mode: 'ask' });
  const away = run('notify', { hook_event_name: 'AfterAgent', stop_hook_active: false });
  expect(away.status, away.stderr).toBe(0);
  expect(JSON.parse(away.stdout)).toEqual({});
  const alerted = shown();
  expect(alerted).toContain('Gemini CLI has finished its turn');
  mkdirSync(join(home, '.hands-on'), { recursive: true });
  writeFileSync(join(home, '.hands-on', 'mode'), 'full\n');
  const here = run('notify', { hook_event_name: 'AfterAgent', stop_hook_active: false });
  expect(here.status, here.stderr).toBe(0);
  expect(JSON.parse(here.stdout)).toEqual({});
  expect(shown()).toBe(alerted);
});
