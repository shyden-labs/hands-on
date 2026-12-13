// Makes a fresh copy of this repository yours: npm run setup
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { setTimeout } from 'node:timers';
import { opener, quietly, setUp } from './game/setup.ts';
import { warningSound } from './game/sounds.ts';
import { terminalAsker } from './game/terminal.ts';

const root = import.meta.dirname;
const terminal = terminalAsker(process.stdin, process.stdout);
const worked = await setUp({
  zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  root,
  home: homedir(),
  env: process.env,
  args: process.argv.slice(2),
  read: (path) => (existsSync(path) ? readFileSync(path, 'utf8') : ''),
  save: (path, text) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  },
  ask: terminal.ask,
  exists: existsSync,
  pause: terminal.pause,
  // The warning's and the finish's sounds, on this system (shyden-labs/hands-on#167).
  playSound: () => {
    /** @type {import('./game/sounds.ts').SoundTools} */
    const tools = {
      platform: process.platform,
      root,
      run: (command, args) => execFileSync(command, args, { stdio: 'ignore', encoding: 'utf8' }),
      bell: () => void process.stdout.write('\u0007'),
      wait: (ms) => new Promise((done) => setTimeout(done, ms)),
    };
    return warningSound(tools);
  },
  askHidden: terminal.askHidden,
  now: new Date(),
  say: (line) => void process.stdout.write(`${line}\n`),
  write: (name, text) => {
    writeFileSync(join(root, name), text);
  },
  run: quietly(root),
  // Opens the app's install page in the browser (shyden-labs/hands-on#185).
  open: (url) => {
    const [command, args] = opener(process.platform, url);
    execFileSync(command, args, { stdio: 'ignore', timeout: 30_000 });
  },
  get: async (url) => {
    const reply = await globalThis.fetch(url, { signal: globalThis.AbortSignal.timeout(30_000) });
    /** @type {unknown} */
    const answer = await reply.json();
    return answer;
  },
});
terminal.close();
process.exitCode = worked ? 0 : 1;
