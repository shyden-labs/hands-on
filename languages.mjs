// Refreshes the game's languages from your active GitHub projects (shyden-labs/hands-on#40):
//   npm run languages
// Run it in your own terminal, signed in with gh, whenever you start coding in a new language. Recording reads the
// saved list and never scans by itself.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { refreshLanguages } from './game/languages.ts';

const root = import.meta.dirname;
try {
  const found = refreshLanguages(
    (command, args) => execFileSync(command, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
    new Date(),
    (text) => {
      writeFileSync(join(root, 'languages.json'), text);
    },
  );
  process.stdout.write(`Saved ${found.length} languages: ${found.join(', ')}.\n`);
} catch (error) {
  process.stdout.write(`The languages were not refreshed: ${error instanceof Error ? error.message.trim() : String(error)}\n`);
  process.exitCode = 1;
}
