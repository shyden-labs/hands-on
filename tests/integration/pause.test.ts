import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { expect, it } from 'vitest';

// The warning before the AI is changed waits before it takes an answer, and what is typed during the wait is thrown
// away, so a yes typed in a hurry cannot accept it (shyden-labs/hands-on#165). Ctrl-C still stops it. Run in a real
// pseudo-terminal, as a terminal window runs it.
const root = join(import.meta.dirname, '..', '..');
const script = `
  import { terminalAsker } from ${JSON.stringify(join(root, 'game', 'terminal.ts'))};
  const asker = terminalAsker(process.stdin, process.stdout);
  process.stdout.write('waiting\\n');
  await asker.pause(2);
  const answer = await asker.ask('Answer? ');
  asker.close();
  process.stdout.write('ANSWER=' + JSON.stringify(answer) + '\\n');
`;

function typeDuringPause(keys: string) {
  const { stdout, stderr } = spawnSync(
    'python3',
    [join(import.meta.dirname, 'fixtures', 'type-during-pause.py'), keys, process.execPath, '--input-type=module', '-e', script],
    { encoding: 'utf8', timeout: 15000 },
  );
  expect(stderr).toBe('');
  return JSON.parse(stdout) as { stopped: boolean; signalled: boolean; printed: string };
}

it('throws away what is typed while it waits', () => {
  const { stopped, printed } = typeDuringPause('yes\\r');
  expect(stopped).toBe(true);
  expect(printed).toContain('ANSWER="no"');
});

it('stops at Ctrl-C while it waits', () => {
  const { stopped, signalled, printed } = typeDuringPause('\\x03');
  expect(stopped).toBe(true);
  expect(signalled).toBe(true);
  expect(printed).not.toContain('ANSWER=');
});
