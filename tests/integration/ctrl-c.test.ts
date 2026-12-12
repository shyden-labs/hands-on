import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// Ctrl-C stops the setup wizard even while one of its commands runs (shyden-labs/hands-on#87). On Shyden's Mac run the
// wizard read its answers with one readline kept open on the terminal, which keeps the terminal in raw mode, so Ctrl-C
// arrived as a key that nothing read while a command ran, and the window had to be closed. The wizard's asker opens
// the terminal for each question only. This runs it in a real pseudo-terminal, as a terminal window does.
const root = join(import.meta.dirname, '..', '..');
const script = `
  import { execFileSync } from 'node:child_process';
  import { terminalAsker } from ${JSON.stringify(join(root, 'game', 'terminal.ts'))};
  const { ask } = terminalAsker(process.stdin, process.stdout);
  await ask('Your name? ');
  process.stdout.write('running\\n');
  execFileSync('sleep', ['30'], { stdio: ['ignore', 'pipe', 'pipe'] });
  process.stdout.write('finished\\n');
`;

it('stops at Ctrl-C while a command runs after a question', () => {
  const { stdout, stderr } = spawnSync(
    'python3',
    [join(import.meta.dirname, 'fixtures', 'press-ctrl-c.py'), process.execPath, '--input-type=module', '-e', script],
    { encoding: 'utf8', timeout: 9000 },
  );
  expect(stderr).toBe('');
  const result = JSON.parse(stdout) as { asked: boolean; running: boolean; stopped: boolean; printed: string };
  expect(result).toMatchObject({ asked: true, running: true, stopped: true });
  expect(result.printed).not.toContain('finished');
});
