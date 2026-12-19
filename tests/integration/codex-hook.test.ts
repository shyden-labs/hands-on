// The script OpenAI Codex runs for the Hands-On hooks, run as Codex runs it (shyden-labs/hands-on#31).
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { expect, it } from 'vitest';

/**
 * A copy holding the hook script and the player's choices, a home for the mode, and the system's two notifiers replaced
 * by one that writes down what it was asked to show: a test must not raise real alerts, and CI has no desktop.
 */
function player(choices: Record<string, unknown>) {
  const root = mkdtempSync(join(tmpdir(), 'codex-root-'));
  const home = mkdtempSync(join(tmpdir(), 'codex-home-'));
  const bin = mkdtempSync(join(tmpdir(), 'codex-bin-'));
  const shown = join(bin, 'shown');
  for (const name of ['osascript', 'notify-send']) {
    writeFileSync(join(bin, name), `#!/bin/sh\nprintf '%s\\n' "$@" >> '${shown}'\n`);
    chmodSync(join(bin, name), 0o755);
  }
  cpSync('hooks', join(root, 'hooks'), { recursive: true });
  cpSync('game', join(root, 'game'), { recursive: true });
  copyFileSync('package.json', join(root, 'package.json'));
  writeFileSync(join(root, 'choices.json'), JSON.stringify({ call: 'Ada', ai: 'codex', notify: 'fully-auto', sound: false, ...choices }));
  const run = (what: string, input: object) =>
    spawnSync(process.execPath, [join(root, 'hooks', 'codex.mjs'), what], {
      input: JSON.stringify(input),
      encoding: 'utf8',
      env: { ...process.env, HOME: home, PATH: `${bin}${delimiter}${process.env['PATH'] ?? ''}` },
    });
  return { root, home, run, shown: () => (existsSync(shown) ? readFileSync(shown, 'utf8') : '') };
}

it('tells Codex what to do at the start of a session, and saves a mode the player always wants', () => {
  const { root, home, run } = player({ mode: 'partial' });
  const out = run('session-start', { hook_event_name: 'SessionStart', source: 'startup' });
  expect(out.status, out.stderr).toBe(0);
  expect(out.stdout).toContain(`${root}/skills/hands-on/SKILL.md`);
  expect(out.stdout).toContain('This session is partial');
  expect(readFileSync(join(home, '.hands-on', 'mode'), 'utf8')).toBe('partial\n');
});

it('alerts the player in fully auto and sends nothing in a hands-on mode, printing nothing to Codex either way', () => {
  const { home, run, shown } = player({ mode: 'ask' });
  const away = run('notify', { hook_event_name: 'Stop', last_assistant_message: 'Done' });
  expect(away.status, away.stderr).toBe(0);
  expect(away.stdout).toBe('');
  const alerted = shown();
  expect(alerted).toContain('Codex has finished its turn');
  mkdirSync(join(home, '.hands-on'), { recursive: true });
  writeFileSync(join(home, '.hands-on', 'mode'), 'full\n');
  const here = run('notify', { hook_event_name: 'PermissionRequest', tool_name: 'Bash' });
  expect(here.status, here.stderr).toBe(0);
  expect(here.stdout).toBe('');
  expect(shown()).toBe(alerted);
});
