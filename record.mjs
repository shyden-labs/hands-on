// Records one result, rebuilds index.html and prints what to announce.
//   node ~/Developer/hands-on/record.mjs '<json>'   one result: {"kind":"code"|"action","ok":true|false,"project","title",
//       and for code: "language","topics":[...],"lines":n,"blanks":n,"alternative":"mine"|"claude" (only for a different working answer),
//       "mode":"auto"|"partial"|"full" (only when it was not this session's mode, such as for work done on another day),
//       "given":true (only for a retry after Claude showed the answer: a tenth of the XP)}
//   node ~/Developer/hands-on/record.mjs --checked  the suspended days have been checked for work done without the AI
//   node ~/Developer/hands-on/record.mjs --badge <id>  wear a badge that has been won (no id: wear none)
//   node ~/Developer/hands-on/record.mjs --publish  rebuild the page and publish it, such as after changing photo.jpg
//   node ~/Developer/hands-on/record.mjs            only rebuild the page
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { catchUp } from './game/catch-up.ts';

/** @param {string} path */
const search = (path) =>
  execFileSync('/usr/bin/grep', ['-h', '"isApiErrorMessage":true', path], {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'ignore'],
  });

const root = import.meta.dirname;
const args = process.argv.slice(2);
const said = [];
if (args.length) {
  // A result is recorded by the newest code merged on GitHub (shyden-labs/hands-on#77), so the recorder is loaded after.
  catchUp({
    say: (line) => void said.push(line),
    run: (command, rest) =>
      execFileSync(command, rest, {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 20_000,
      }),
  });
}
const { record } = await import('./game/recorder.ts');
const { publish } = await import('./game/publish.ts');
const { modeNow } = await import('./game/hooks.ts');
said.push(
  ...record({
    root,
    args,
    now: new Date(),
    logs: `${homedir()}/.claude/projects`,
    search,
    mode: modeNow({
      home: homedir(),
      session: process.env['CLAUDE_CODE_SESSION_ID'] ?? '',
      read: (path) => (existsSync(path) ? readFileSync(path, 'utf8') : ''),
    }),
    repo: process.env['GITHUB_REPOSITORY'] ?? '',
    // Set by .github/workflows/pages.yml to the release it builds; a page built anywhere else is no release.
    version: process.env['HANDS_ON_VERSION'] ?? '',
  }),
);
if (args.length) {
  said.push(
    ...publish({
      has: (name) => existsSync(join(root, name)),
      run: (command, rest, input) => execFileSync(command, rest, { cwd: root, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }),
    }),
  );
}
process.stdout.write(`${said.join('\n')}\n`);
