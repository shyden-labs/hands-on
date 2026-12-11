// Records one result, rebuilds index.html and prints what to announce.
//   node ~/Developer/hands-on/record.mjs '<json>'   one result: {"kind":"code"|"action","ok":true|false,"project","title",
//       and for code: "language","topics":[...],"lines":n,"blanks":n,"alternative":"mine"|"claude" (only for a different working answer),
//       "given":true (only for a retry after Claude showed the answer: a tenth of the XP)}
//   node ~/Developer/hands-on/record.mjs --checked  the suspended days have been checked for work done without the AI
//   node ~/Developer/hands-on/record.mjs            only rebuild the page
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import process from 'node:process';
import { record } from './game/recorder.ts';

/** @param {string} path */
const search = (path) =>
  execFileSync('/usr/bin/grep', ['-h', '"isApiErrorMessage":true', path], {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'ignore'],
  });

const logs = `${homedir()}/.claude/projects`;
const said = record({ root: import.meta.dirname, args: process.argv.slice(2), now: new Date(), logs, search });
process.stdout.write(`${said.join('\n')}\n`);
