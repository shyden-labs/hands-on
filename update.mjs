// Updates a copy of this repository to the newest version: npm run update
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { update } from './game/update.ts';

const worked = update({
  say: (line) => void process.stdout.write(`${line}\n`),
  run: (command, args) => execFileSync(command, args, { cwd: import.meta.dirname, encoding: 'utf8' }),
});
process.exitCode = worked ? 0 : 1;
