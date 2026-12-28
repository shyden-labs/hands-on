// The player's files outside their copy, which can hold keys, are theirs alone to read (shyden-labs/hands-on#31).
import { beforeEach, expect, it, vi } from 'vitest';
import { savePrivately } from '../../../game/private-file.ts';

const fs = vi.hoisted(() => ({ mkdirSync: vi.fn(), writeFileSync: vi.fn() }));
vi.mock('node:fs', () => fs);
beforeEach(() => {
  vi.clearAllMocks();
});

it('makes the folders and the file readable by the player alone', () => {
  savePrivately('/home/ada/.hands-on/backups/a/config.toml', 'key = "x"\n');
  expect(fs.mkdirSync).toHaveBeenCalledWith('/home/ada/.hands-on/backups/a', { recursive: true, mode: 0o700 });
  expect(fs.writeFileSync).toHaveBeenCalledWith('/home/ada/.hands-on/backups/a/config.toml', 'key = "x"\n', { mode: 0o600 });
});
