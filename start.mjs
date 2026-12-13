// Prints the command that starts the coding AI this copy was set up for, or nothing: the install's last message
// gives it (shyden-labs/hands-on#125).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { startCommand } from './game/setup.ts';

const path = join(import.meta.dirname, 'choices.json');
const command = startCommand(existsSync(path) ? readFileSync(path, 'utf8') : '');
if (command) process.stdout.write(`${command}\n`);
