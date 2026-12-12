// The script Claude Code runs for the Hands-On hooks, run as Claude Code runs it (shyden-labs/hands-on#30).
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/** A copy holding the hook script and the player's choices, and a home for it to save the mode in. */
function player(choices: Record<string, unknown>) {
  const root = mkdtempSync(join(tmpdir(), 'hook-root-'));
  const home = mkdtempSync(join(tmpdir(), 'hook-home-'));
  cpSync('hooks', join(root, 'hooks'), { recursive: true });
  cpSync('game', join(root, 'game'), { recursive: true });
  copyFileSync('package.json', join(root, 'package.json'));
  writeFileSync(
    join(root, 'choices.json'),
    JSON.stringify({ call: 'Ada', ai: 'claude-code', notify: 'fully-auto', sound: false, ...choices }),
  );
  const run = (what: string, input: object) =>
    spawnSync(process.execPath, [join(root, 'hooks', 'claude-code.mjs'), what], {
      input: JSON.stringify(input),
      encoding: 'utf8',
      env: { ...process.env, HOME: home },
    });
  return { root, home, run };
}

it('tells Claude what to do at the start of a session, and saves a mode the player always wants', () => {
  const { root, home, run } = player({ mode: 'partial' });
  const out = run('session-start', { hook_event_name: 'SessionStart', source: 'startup' });
  expect(out.status).toBe(0);
  expect(out.stdout).toContain(`${root}/skills/hands-on/SKILL.md`);
  expect(out.stdout).toContain('This session is partial');
  expect(readFileSync(join(home, '.hands-on', 'mode'), 'utf8')).toBe('partial\n');
});

it('alerts the player in fully auto, and sends nothing in a hands-on mode', () => {
  const { home, run } = player({ mode: 'ask' });
  const ask = { hook_event_name: 'Notification', message: 'Claude needs your permission', notification_type: 'permission_prompt' };
  const away = run('notify', ask);
  expect(away.status).toBe(0);
  expect(JSON.parse(away.stdout)).toEqual({ terminalSequence: '\u001b]777;notify;Hands-On;Claude needs your permission\u0007' });
  mkdirSync(join(home, '.hands-on'), { recursive: true });
  writeFileSync(join(home, '.hands-on', 'mode'), 'full\n');
  const here = run('notify', ask);
  expect(here.status).toBe(0);
  expect(here.stdout).toBe('');
});
