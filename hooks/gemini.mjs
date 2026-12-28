// The Hands-On hooks for Gemini CLI, installed by the setup wizard into ~/.gemini/settings.json (shyden-labs/hands-on#33).
//   node hooks/gemini.mjs session-start   when a session starts or is cleared: what Gemini CLI must do first
//   node hooks/gemini.mjs notify          on a permission prompt or a turn's end: alert only if their choices allow
// Gemini CLI sends the event as JSON on stdin and reads only JSON back.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { desktopAlert } from '../game/desktop-alert.ts';
import { geminiContext, geminiMessage, geminiResumes } from '../game/gemini.ts';
import { alertFor, sessionStart } from '../game/hooks.ts';
import { machine } from './machine.mjs';

const what = process.argv[2];
if (what === 'session-start') {
  const resumes = geminiResumes(readFileSync(0, 'utf8'));
  process.stdout.write(`${resumes ? '{}' : geminiContext(sessionStart(machine))}\n`);
} else if (what === 'notify') {
  const alert = desktopAlert(alertFor(machine), geminiMessage(readFileSync(0, 'utf8')), process.platform, process.env);
  if (alert) execFileSync(alert.command, alert.args, { stdio: 'ignore', cwd: machine.root });
  process.stdout.write('{}\n');
} else {
  process.stderr.write(`Unknown hook: ${what ?? '(none)'}. Use session-start or notify.\n`);
  process.exitCode = 1;
}
