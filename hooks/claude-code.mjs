// The Hands-On hooks for Claude Code, installed by the setup wizard into ~/.claude/settings.json (shyden-labs/hands-on#30).
//   node hooks/claude-code.mjs session-start   at the start of a session and after a clear: what Claude must do first
//   node hooks/claude-code.mjs notify          when Claude Code would alert the player: alert only if their choices allow
// Claude Code sends the event as JSON on stdin; what this prints goes back to it.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { alertFor, alertOutput, messageOf, sessionStart } from '../game/hooks.ts';

const machine = {
  root: dirname(dirname(fileURLToPath(import.meta.url))),
  home: homedir(),
  /** @param {string} path */
  read: (path) => {
    try {
      return readFileSync(path, 'utf8');
    } catch {
      return '';
    }
  },
  /** @param {string} path @param {string} text */
  save: (path, text) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  },
  /** @param {string} path */
  remove: (path) => {
    rmSync(path, { force: true });
  },
};

if (process.argv[2] === 'session-start') process.stdout.write(`${sessionStart(machine)}\n`);
else if (process.argv[2] === 'notify') {
  const { print, play } = alertOutput(alertFor(machine), messageOf(readFileSync(0, 'utf8')), process.platform);
  process.stdout.write(print);
  if (play) execFileSync(play[0], play[1], { stdio: 'ignore' });
} else {
  process.stderr.write(`Unknown hook: ${process.argv[2] ?? '(none)'}. Use session-start or notify.\n`);
  process.exitCode = 1;
}
