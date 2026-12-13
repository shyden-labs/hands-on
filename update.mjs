// Updates a copy of this repository to the newest version, by its own pull request: npm run update
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { updateByHand } from './game/follow.ts';
import { quietly } from './game/setup.ts';

/** Waits without a timer the event loop would need, as every step here is synchronous. @param {number} seconds */
const wait = (seconds) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000);
// Through a pull request, as the install's update: a set-up copy's main refuses a direct push (shyden-labs/hands-on#142).
const worked = updateByHand({
  env: process.env,
  wait,
  say: (line) => void process.stdout.write(`${line}\n`),
  read: (path) => (existsSync(join(import.meta.dirname, path)) ? readFileSync(join(import.meta.dirname, path), 'utf8') : ''),
  save: (path, text) => {
    writeFileSync(join(import.meta.dirname, path), text);
  },
  // What the commands print stays with the update; a failure's reason is in its own message (shyden-labs/hands-on#53).
  run: quietly(import.meta.dirname),
});
process.exitCode = worked ? 0 : 1;
