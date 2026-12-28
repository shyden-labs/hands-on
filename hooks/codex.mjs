// The Hands-On hooks for OpenAI Codex, installed by the setup wizard into ~/.codex/hooks.json (shyden-labs/hands-on#31).
//   node hooks/codex.mjs session-start   at the start of a session and after a clear: what Codex must do first
//   node hooks/codex.mjs notify          when Codex asks for approval or ends its turn: alert only if their choices allow
// Codex sends the event as JSON on stdin; what session-start prints goes back to it.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { codexMessage } from '../game/codex.ts';
import { desktopAlert } from '../game/desktop-alert.ts';
import { alertFor, sessionStart } from '../game/hooks.ts';
import { machine } from './machine.mjs';

if (process.argv[2] === 'session-start') process.stdout.write(`${sessionStart(machine)}\n`);
else if (process.argv[2] === 'notify') {
  const alert = desktopAlert(alertFor(machine), codexMessage(readFileSync(0, 'utf8')), process.platform, process.env);
  if (alert) execFileSync(alert.command, alert.args, { stdio: 'ignore', cwd: machine.root });
} else {
  process.stderr.write(`Unknown hook: ${process.argv[2] ?? '(none)'}. Use session-start or notify.\n`);
  process.exitCode = 1;
}
