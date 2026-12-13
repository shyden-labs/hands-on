// Brings each new Hands-On release to a copy, run by .github/workflows/follow-releases.yml (shyden-labs/hands-on#66):
// npm run follow looks for a newer release; npm run follow -- --merged "<message>" releases a merged update.
// The install runs the newest release's copy of this file with --install, and HANDS_ON_DIR naming the player's copy, so
// a copy made earlier is brought up to date by the newest code, not its own (shyden-labs/hands-on#138).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { afterMerge, bringUp, follow } from './game/follow.ts';
import { quietly } from './game/setup.ts';

const root = process.env.HANDS_ON_DIR || import.meta.dirname;

/** @type {import('./game/update.ts').Tools} */
const tools = {
  say: (line) => void process.stdout.write(`${line}\n`),
  read: (path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : ''),
  save: (path, text) => {
    writeFileSync(join(root, path), text);
  },
  // What git and gh print is kept, so only Hands-On's own lines show; a failure's reason is what the command said
  // (shyden-labs/hands-on#209).
  run: quietly(root),
};
const [flag, message] = process.argv.slice(2);
/** Waits without a timer the event loop would need, as every step here is synchronous. @param {number} seconds */
const wait = (seconds) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000);
const env = process.env;
const worked =
  flag === '--merged'
    ? afterMerge(tools, message ?? '')
    : flag === '--install'
      ? bringUp({ ...tools, env, wait })
      : follow({ ...tools, env });
process.exitCode = worked ? 0 : 1;
