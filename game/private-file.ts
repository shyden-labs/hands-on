// Saving the player's files outside their copy (shyden-labs/hands-on#31).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Saves a file, making its folders. What it makes is the player's alone to read, as an AI's settings, and so their
 * backups, can hold keys; a file or folder already there keeps the permissions it has.
 */
export function savePrivately(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, text, { mode: 0o600 });
}
