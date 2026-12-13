import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';

// The update command run for real in a copy of its own (shyden-labs/hands-on#53): what the commands it runs print
// stays with the update, and a failure's reason is in the update's own message.
const root = join(import.meta.dirname, '..', '..');
let copy = '';

afterEach(() => {
  if (copy) rmSync(copy, { recursive: true, force: true });
  copy = '';
});

/** A clean copy with the update command, and a `gh` that complains on its error output and fails. */
function copyWhoseGhSays(complaint: string): { dir: string; path: string } {
  copy = mkdtempSync(join(tmpdir(), 'hands-on-update-'));
  cpSync(join(root, 'update.mjs'), join(copy, 'update.mjs'));
  cpSync(join(root, 'game'), join(copy, 'game'), { recursive: true });
  writeFileSync(join(copy, '.gitignore'), 'bin/\n');
  const git = (...args: string[]) => spawnSync('git', args, { cwd: copy, encoding: 'utf8' });
  // A copy's branch is main, as the template's is, whatever git's own default.
  git('init', '--quiet', '--initial-branch', 'main');
  git('remote', 'add', 'origin', 'https://github.com/someone/hands-on.git');
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '--quiet', '--message', 'copy');
  const bin = join(copy, 'bin');
  mkdirSync(bin);
  const gh = join(bin, 'gh');
  writeFileSync(gh, `#!/usr/bin/env node\nprocess.stderr.write(${JSON.stringify(`${complaint}\n`)});\nprocess.exit(1);\n`);
  chmodSync(gh, 0o755);
  return { dir: copy, path: `${bin}${delimiter}${process.env.PATH ?? ''}` };
}

it("keeps a command's own complaint to itself, and gives it as the reason the update failed", () => {
  const { dir, path } = copyWhoseGhSays('release not found');
  const { stdout, stderr, status } = spawnSync(process.execPath, ['update.mjs'], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, PATH: path },
  });
  expect(stderr).toBe('');
  expect(stdout).toBe('release not found\n');
  expect(status).toBe(1);
});
