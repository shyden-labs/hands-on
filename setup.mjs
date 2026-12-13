// Makes a fresh copy of this repository yours: npm run setup
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { quietly, setUp } from './game/setup.ts';
import { terminalAsker } from './game/terminal.ts';

const root = import.meta.dirname;
const terminal = terminalAsker(process.stdin, process.stdout);
const worked = await setUp({
  zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  root,
  home: homedir(),
  env: process.env,
  read: (path) => (existsSync(path) ? readFileSync(path, 'utf8') : ''),
  save: (path, text) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  },
  ask: terminal.ask,
  exists: existsSync,
  pause: terminal.pause,
  askHidden: terminal.askHidden,
  now: new Date(),
  say: (line) => void process.stdout.write(`${line}\n`),
  write: (name, text) => {
    writeFileSync(join(root, name), text);
  },
  run: quietly(root),
});
terminal.close();
process.exitCode = worked ? 0 : 1;
