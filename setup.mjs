// Makes a fresh copy of this repository yours: npm run setup
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { createInterface } from 'node:readline/promises';
import { quietly, setUp } from './game/setup.ts';

const root = import.meta.dirname;
const terminal = createInterface({ input: process.stdin, output: process.stdout });
const worked = await setUp({
  zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  ask: (question) => terminal.question(question),
  say: (line) => void process.stdout.write(`${line}\n`),
  write: (name, text) => {
    writeFileSync(join(root, name), text);
  },
  run: quietly(root),
});
terminal.close();
process.exitCode = worked ? 0 : 1;
