// Brings each new Hands-On release to a copy, run by .github/workflows/follow-releases.yml (shyden-labs/hands-on#66):
// npm run follow looks for a newer release; npm run follow -- --merged "<message>" releases a merged update.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { afterMerge, follow } from './game/follow.ts';

/** @type {import('./game/update.ts').Tools} */
const tools = {
  say: (line) => void process.stdout.write(`${line}\n`),
  read: (path) => (existsSync(join(import.meta.dirname, path)) ? readFileSync(join(import.meta.dirname, path), 'utf8') : ''),
  save: (path, text) => {
    writeFileSync(join(import.meta.dirname, path), text);
  },
  run: (command, args) => execFileSync(command, args, { cwd: import.meta.dirname, encoding: 'utf8' }),
};
const [flag, message] = process.argv.slice(2);
const worked = flag === '--merged' ? afterMerge(tools, message ?? '') : follow({ ...tools, env: process.env });
process.exitCode = worked ? 0 : 1;
