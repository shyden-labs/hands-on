// Records one result, rebuilds index.html and prints what to announce.
//   node ~/Developer/hands-on/record.mjs '<json>'   one result: {"kind":"code"|"action","ok":true|false,"project","title",
//       and for code: "language","topics":[...],"lines":n,"blanks":n,"alternative":"mine"|"claude" (only for a different working answer),
//       "given":true (only for a retry after Claude showed the answer: a tenth of the XP)}
//   node ~/Developer/hands-on/record.mjs --checked  the suspended days have been checked for work done without the AI
//   node ~/Developer/hands-on/record.mjs --badge <id>  wear a badge that has been won (no id: wear none)
//   node ~/Developer/hands-on/record.mjs --publish  rebuild the page and publish it, such as after changing photo.jpg
//   node ~/Developer/hands-on/record.mjs            only rebuild the page
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { publish } from './game/publish.ts';
import { record } from './game/recorder.ts';

/** @param {string} path */
const search = (path) =>
  execFileSync('/usr/bin/grep', ['-h', '"isApiErrorMessage":true', path], {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'ignore'],
  });

const root = import.meta.dirname;
/** The release this checkout is, if it is exactly one: the page shows it (shyden-labs/hands-on#154). */
function release() {
  try {
    return execFileSync('git', ['describe', '--tags', '--exact-match', '--match', 'v*'], {
      cwd: root,
      encoding: 'utf8',
      stdio: 'pipe',
    }).trim();
  } catch {
    return '';
  }
}
const args = process.argv.slice(2);
const said = record({
  root,
  args,
  now: new Date(),
  logs: `${homedir()}/.claude/projects`,
  search,
  repo: process.env['GITHUB_REPOSITORY'] ?? '',
  version: process.env['HANDS_ON_VERSION'] || release(),
});
if (args.length) {
  said.push(
    ...publish({
      has: (name) => existsSync(join(root, name)),
      run: (command, rest, input) => execFileSync(command, rest, { cwd: root, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }),
    }),
  );
}
process.stdout.write(`${said.join('\n')}\n`);
