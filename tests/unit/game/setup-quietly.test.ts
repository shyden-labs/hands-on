import { execFileSync } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { quietly } from '../../../game/setup.ts';

vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }));
const ran = vi.mocked(execFileSync);

describe('running a command for the wizard', () => {
  it('runs it in the copy, keeping what it prints, and gives back what it said', () => {
    ran.mockReturnValueOnce('v0.1.0\n');
    expect(quietly('/copy')('gh', ['release', 'view'])).toBe('v0.1.0\n');
    expect(ran).toHaveBeenLastCalledWith('gh', ['release', 'view'], {
      cwd: '/copy',
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 600_000,
    });
  });
  it('gives a secret to the command on its input, never on its command line', () => {
    ran.mockReturnValueOnce('');
    quietly('/copy')('gh', ['secret', 'set', 'TOKEN'], 'github_pat_secret');
    expect(ran).toHaveBeenLastCalledWith('gh', ['secret', 'set', 'TOKEN'], {
      cwd: '/copy',
      encoding: 'utf8',
      input: 'github_pat_secret',
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: 600_000,
    });
  });
  it("gives the command's complaint as the reason it failed", () => {
    ran.mockImplementationOnce(() => {
      throw Object.assign(new Error('Command failed: gh release view'), { stderr: 'release not found\n' });
    });
    expect(() => quietly('/copy')('gh', ['release', 'view'])).toThrow(/^release not found$/);
  });
  it('gives the failure itself when the command said nothing', () => {
    ran.mockImplementationOnce(() => {
      throw Object.assign(new Error('spawn gh ENOENT'), { stderr: '' });
    });
    expect(() => quietly('/copy')('gh', [])).toThrow('spawn gh ENOENT');
  });
  // A call that never answers would hold the install for ever (shyden-labs/hands-on#175).
  it('stops a command that has not finished in 10 minutes, naming it and the limit', () => {
    ran.mockImplementationOnce(() => {
      throw Object.assign(new Error('spawnSync gh ETIMEDOUT'), { code: 'ETIMEDOUT', stderr: '' });
    });
    expect(() => quietly('/copy')('gh', ['pr', 'view', '7'])).toThrow(
      /^`gh pr view 7` did not finish within 10 minutes, so it was stopped\.$/,
    );
  });
  it('takes a shorter limit, named in seconds when it is under a minute', () => {
    ran.mockImplementationOnce(() => {
      throw Object.assign(new Error('spawnSync gh ETIMEDOUT'), { code: 'ETIMEDOUT', stderr: '' });
    });
    expect(() => quietly('/copy', 2000)('gh', ['pr', 'view', '7'])).toThrow(
      /^`gh pr view 7` did not finish within 2 seconds, so it was stopped\.$/,
    );
    expect(ran).toHaveBeenLastCalledWith('gh', ['pr', 'view', '7'], expect.objectContaining({ timeout: 2000 }));
  });
});

// A test can shorten the 10-minute limit, to watch a real install stop on a hung call (shyden-labs/hands-on#175, AC 3).
describe('the limit a test can set', () => {
  afterEach(() => vi.unstubAllEnvs());
  const timesOut = () =>
    ran.mockImplementationOnce(() => {
      throw Object.assign(new Error('spawnSync gh ETIMEDOUT'), { code: 'ETIMEDOUT', stderr: '' });
    });
  it('takes HANDS_ON_CALL_LIMIT_SECONDS as the limit, named in its message', () => {
    vi.stubEnv('HANDS_ON_CALL_LIMIT_SECONDS', '5');
    timesOut();
    expect(() => quietly('/copy')('gh', ['pr', 'view', '7'])).toThrow(
      /^`gh pr view 7` did not finish within 5 seconds, so it was stopped\.$/,
    );
    expect(ran).toHaveBeenLastCalledWith('gh', ['pr', 'view', '7'], expect.objectContaining({ timeout: 5000 }));
  });
  it('keeps 10 minutes when it is empty', () => {
    vi.stubEnv('HANDS_ON_CALL_LIMIT_SECONDS', '');
    ran.mockReturnValueOnce('');
    quietly('/copy')('gh', []);
    expect(ran).toHaveBeenLastCalledWith('gh', [], expect.objectContaining({ timeout: 600_000 }));
  });
  it('lets a limit given in the code win over it', () => {
    vi.stubEnv('HANDS_ON_CALL_LIMIT_SECONDS', '5');
    ran.mockReturnValueOnce('');
    quietly('/copy', 2000)('gh', []);
    expect(ran).toHaveBeenLastCalledWith('gh', [], expect.objectContaining({ timeout: 2000 }));
  });
  it.each(['0', '-3', '1.5', 'ten', '5s'])('refuses %j, naming the setting, before running anything', (value) => {
    vi.stubEnv('HANDS_ON_CALL_LIMIT_SECONDS', value);
    ran.mockClear();
    expect(() => quietly('/copy')).toThrow(
      `HANDS_ON_CALL_LIMIT_SECONDS must be a whole number of seconds above 0, not ${JSON.stringify(value)}.`,
    );
    expect(ran).not.toHaveBeenCalled();
  });
});
