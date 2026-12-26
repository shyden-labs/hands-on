// The script Cursor, now Grok Build, runs for the Hands-On hooks, run as it runs it (shyden-labs/hands-on#32).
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
  const root = mkdtempSync(join(tmpdir(), 'cursor-root-'));
  const home = mkdtempSync(join(tmpdir(), 'cursor-home-'));
  const bin = mkdtempSync(join(tmpdir(), 'cursor-bin-'));
  const shown = join(bin, 'shown');
  writeFileSync(join(bin, 'notify-send'), `#!/bin/sh\nprintf '%s\\n' "$@" >> '${shown}'\n`);
  chmodSync(join(bin, 'notify-send'), 0o755);
  cpSync('hooks', join(root, 'hooks'), { recursive: true });
  cpSync('game', join(root, 'game'), { recursive: true });
  copyFileSync('package.json', join(root, 'package.json'));
  writeFileSync(join(root, 'choices.json'), JSON.stringify({ call: 'Ada', ai: 'cursor', notify: 'fully-auto', sound: false, ...choices }));
  const run = (what: string, input: object) =>
    spawnSync(process.execPath, [join(root, 'hooks', 'cursor.mjs'), what], {
      input: JSON.stringify(input),
      encoding: 'utf8',
      env: { ...process.env, HOME: home, PATH: `${bin}${delimiter}${process.env['PATH'] ?? ''}` },
    });
  return { root, home, run, shown: () => (existsSync(shown) ? readFileSync(shown, 'utf8') : '') };
}

it('tells Cursor what to do at the start of a session, and saves a mode the player always wants', () => {
  const { root, home, run } = player({ mode: 'partial' });
  const out = run('session-start', { session_id: 'a', is_background_agent: false, composer_mode: 'agent' });
  expect(out.status, out.stderr).toBe(0);
  const { additional_context: told } = JSON.parse(out.stdout) as { additional_context: string };
  expect(told).toContain(`${root}/skills/hands-on/SKILL.md`);
  expect(told).toContain('This session is partial');
  expect(readFileSync(join(home, '.hands-on', 'mode'), 'utf8')).toBe('partial\n');
});

it('alerts the player in fully auto and sends nothing in a hands-on mode, asking Cursor for nothing either way', () => {
  const { home, run, shown } = player({ mode: 'ask' });
  const away = run('notify', { status: 'completed', loop_count: 0 });
  expect(away.status, away.stderr).toBe(0);
  expect(JSON.parse(away.stdout)).toEqual({});
  const alerted = shown();
  expect(alerted).toContain('Cursor has finished its turn');
  mkdirSync(join(home, '.hands-on'), { recursive: true });
  writeFileSync(join(home, '.hands-on', 'mode'), 'full\n');
  const here = run('notify', { status: 'completed', loop_count: 0 });
  expect(here.status, here.stderr).toBe(0);
  expect(JSON.parse(here.stdout)).toEqual({});
  expect(shown()).toBe(alerted);
});
