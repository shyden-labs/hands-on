// Makes a fresh copy of this repository yours: npm run setup
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { quietly, setUp } from './game/setup.ts';

const root = import.meta.dirname;
// What is typed is echoed through this, so a hidden question can stop the echo while a secret is pasted.
let hiding = false;
const echo = new Writable({
  /** @param {Buffer} chunk @param {BufferEncoding} _encoding @param {() => void} done */
  write(chunk, _encoding, done) {
    if (!hiding) process.stdout.write(chunk);
    done();
  },
});
const terminal = createInterface({ input: process.stdin, output: echo, terminal: process.stdin.isTTY });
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
  ask: (question) => terminal.question(question),
  askHidden: async (question) => {
    process.stdout.write(question);
    hiding = true;
    try {
      return await terminal.question('');
    } finally {
      hiding = false;
      process.stdout.write('\n');
    }
  },
  now: new Date(),
  say: (line) => void process.stdout.write(`${line}\n`),
  write: (name, text) => {
    writeFileSync(join(root, name), text);
  },
  run: quietly(root),
});
terminal.close();
process.exitCode = worked ? 0 : 1;
