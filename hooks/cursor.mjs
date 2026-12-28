// The Hands-On hooks for Cursor, now Grok Build, installed by the setup wizard into ~/.cursor/hooks.json
// (shyden-labs/hands-on#32).
//   node hooks/cursor.mjs session-start   at the start of a session: what Cursor must do first
//   node hooks/cursor.mjs notify          when a turn ends: alert only if their choices allow, asking Cursor for nothing
// Cursor sends the event as JSON on stdin and reads JSON back.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { cursorContext, cursorMessage } from '../game/cursor.ts';
import { desktopAlert } from '../game/desktop-alert.ts';
import { alertFor, sessionStart } from '../game/hooks.ts';
import { machine } from './machine.mjs';

if (process.argv[2] === 'session-start') process.stdout.write(`${cursorContext(sessionStart(machine))}\n`);
else if (process.argv[2] === 'notify') {
  const message = cursorMessage(readFileSync(0, 'utf8'));
  const alert = message === undefined ? undefined : desktopAlert(alertFor(machine), message, process.platform, process.env);
  if (alert) execFileSync(alert.command, alert.args, { stdio: 'ignore', cwd: machine.root });
  process.stdout.write('{}\n');
} else {
  process.stderr.write(`Unknown hook: ${process.argv[2] ?? '(none)'}. Use session-start or notify.\n`);
  process.exitCode = 1;
}
