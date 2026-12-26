// The Hands-On hooks for GitHub Copilot, installed by the setup wizard into ~/.copilot/hooks/hands-on.json (shyden-labs/hands-on#34).
//   node hooks/copilot.mjs session-start   when a session starts: what Copilot must do first, nothing for a resumed one
//   node hooks/copilot.mjs notify          on a permission prompt or a turn's end: alert only if their choices allow
// Copilot sends the event as JSON on stdin and reads only JSON back.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { copilotContext, copilotMessage, copilotResumes } from '../game/copilot.ts';
import { desktopAlert } from '../game/desktop-alert.ts';
import { alertFor, sessionStart } from '../game/hooks.ts';
import { machine } from './machine.mjs';

const what = process.argv[2];
if (what === 'session-start') {
  const resumes = copilotResumes(readFileSync(0, 'utf8'));
  process.stdout.write(`${resumes ? '{}' : copilotContext(sessionStart(machine))}\n`);
} else if (what === 'notify') {
  const alert = desktopAlert(alertFor(machine), copilotMessage(readFileSync(0, 'utf8')), process.platform, process.env);
  if (alert) execFileSync(alert.command, alert.args, { stdio: 'ignore', cwd: machine.root });
  process.stdout.write('{}\n');
} else {
  process.stderr.write(`Unknown hook: ${what ?? '(none)'}. Use session-start or notify.\n`);
  process.exitCode = 1;
}
