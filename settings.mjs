// Changes any setting of this copy at any time: npm run settings (shyden-labs/hands-on#90)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { changeSettings } from './game/settings.ts';
import { quietly } from './game/setup.ts';
import { terminalAsker } from './game/terminal.ts';

const root = import.meta.dirname;
const terminal = terminalAsker(process.stdin, process.stdout);
const worked = await changeSettings({
  root,
  home: homedir(),
  env: process.env,
  read: (path) => (existsSync(path) ? readFileSync(path, 'utf8') : ''),
  save: (path, text) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  },
  write: (name, text) => {
    writeFileSync(join(root, name), text);
  },
  ask: terminal.ask,
  exists: existsSync,
  pause: terminal.pause,
  now: new Date(),
  say: (line) => void process.stdout.write(`${line}\n`),
  run: quietly(root),
});
terminal.close();
process.exitCode = worked ? 0 : 1;
