import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

/** The wizard's own way of running a command, in a process of its own, with what it prints captured. */
function wizardRuns(command: string, limitMs?: number): { stdout: string; stderr: string } {
  const script = `
    import { quietly } from './game/setup.ts';
    try { quietly(process.cwd(), ${JSON.stringify(limitMs)})('node', ['-e', ${JSON.stringify(command)}]); console.log('worked'); }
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

// A real command that never answers is stopped at its limit, naming itself (shyden-labs/hands-on#175, AC 3). The limit
// is 10 minutes in the install; here 2 s, through the same option, so the real stop is measured in a real process.
it('stops a command that never finishes, at its limit, naming it', () => {
  const started = Date.now();
  const { stdout } = wizardRuns('setInterval(() => {}, 1000)', 2000);
  expect(stdout).toBe('failed: `node -e setInterval(() => {}, 1000)` did not finish within 2 seconds, so it was stopped.\n');
  expect(Date.now() - started).toBeLessThan(10_000);
});
