// The player's machine, as the Hands-On hook scripts give it to game/hooks.ts.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const machine = {
  root: dirname(dirname(fileURLToPath(import.meta.url))),
  home: homedir(),
  /** @param {string} path */
  read: (path) => {
    try {
      return readFileSync(path, 'utf8');
    } catch {
      return '';
    }
  },
  /** @param {string} path @param {string} text */
  save: (path, text) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  },
  /** @param {string} path */
  remove: (path) => {
    rmSync(path, { force: true });
  },
};
