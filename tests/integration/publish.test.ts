import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { publish } from '../../game/publish.ts';

const PICTURE = Buffer.from([0xff, 0xd8, 0xff, 0x00, 0x80]);

it('never loses a picture saved from the page, nor one changed on the laptop', () => {
  const origin = mkdtempSync(join(tmpdir(), 'origin-'));
  const root = mkdtempSync(join(tmpdir(), 'laptop-'));
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.com', ...args], { cwd, encoding: 'utf8', stdio: 'pipe' });
  git(origin, 'init', '--quiet', '--bare');
  git(root, 'init', '--quiet');
  for (const [name, value] of Object.entries({ 'user.name': 'T', 'user.email': 't@example.com', 'hands-on.publish': 'true' }))
    git(root, 'config', name, value);
  git(root, 'remote', 'add', 'origin', origin);
  const photo = join(root, 'photo.jpg');
  const send = () => {
    publish({
      has: (name) => existsSync(join(root, name)),
      run: (command, args, input) =>
        command === 'git' ? execFileSync('git', args, { cwd: root, encoding: 'utf8', input, stdio: 'pipe' }) : '',
    });
  };
  const published = () => execFileSync('git', ['show', 'results:photo.jpg'], { cwd: origin });

  writeFileSync(join(root, 'log.json'), '[]');
  writeFileSync(photo, 'first');
  send();
  expect(published().toString()).toBe('first');

  // The page saves a picture on top, as GitHub's API would.
  const page = mkdtempSync(join(tmpdir(), 'page-'));
  git(page, 'clone', '--quiet', '--branch', 'results', origin, '.');
  writeFileSync(join(page, 'photo.jpg'), PICTURE);
  git(page, 'commit', '--quiet', '-am', 'Save photo.jpg from the page');
  git(page, 'push', '--quiet');

  writeFileSync(join(root, 'log.json'), '[1]');
  send();
  expect(readFileSync(photo)).toEqual(PICTURE);
  expect(published()).toEqual(PICTURE);
  expect(execFileSync('git', ['show', 'results:log.json'], { cwd: origin, encoding: 'utf8' })).toBe('[1]');

  writeFileSync(photo, 'changed here');
  send();
  expect(published().toString()).toBe('changed here');
});
