import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

/** The wizard's own way of running a command, in a process of its own, with what it prints captured. */
function wizardRuns(command: string): { stdout: string; stderr: string } {
  const script = `
    import { quietly } from './game/setup.ts';
    try { quietly(process.cwd())('node', ['-e', ${JSON.stringify(command)}]); console.log('worked'); }
    catch (error) { console.log('failed: ' + error.message); }`;
  const { stdout, stderr } = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
  return { stdout, stderr };
}

it("keeps a command's own complaint to itself, and gives it as the reason when it fails", () => {
  const { stdout, stderr } = wizardRuns("console.error('release not found'); process.exit(1)");
  expect(stderr).toBe('');
  expect(stdout).toContain('failed: ');
  expect(stdout).toContain('release not found');
});

it('prints nothing of a command that works', () => {
  expect(wizardRuns("console.error('noise')")).toEqual({ stdout: 'worked\n', stderr: '' });
});
