// Updates a copy of this repository to the newest version: npm run update
import process from 'node:process';
import { quietly } from './game/setup.ts';
import { update } from './game/update.ts';

const worked = update({
  say: (line) => void process.stdout.write(`${line}\n`),
  // What the commands print stays with the update; a failure's reason is in its own message (shyden-labs/hands-on#53).
  run: quietly(import.meta.dirname),
});
process.exitCode = worked ? 0 : 1;
