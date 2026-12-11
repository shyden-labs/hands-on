// Makes a fresh copy of this repository yours: npm run setup
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { createInterface } from 'node:readline/promises';
import { setUp } from './game/setup.ts';

const root = import.meta.dirname;
const terminal = createInterface({ input: process.stdin, output: process.stdout });
const worked = await setUp({
  zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  ask: (question) => terminal.question(question),
  say: (line) => void process.stdout.write(`${line}\n`),
  write: (name, text) => {
    writeFileSync(join(root, name), text);
  },
  run: (command, args) => execFileSync(command, args, { cwd: root, encoding: 'utf8' }),
});
terminal.close();
process.exitCode = worked ? 0 : 1;
