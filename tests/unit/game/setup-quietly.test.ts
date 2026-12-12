import { execFileSync } from 'node:child_process';
import { describe, expect, it, vi } from 'vitest';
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
});
