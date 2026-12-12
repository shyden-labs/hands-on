// How the setup wizard asks its questions (shyden-labs/hands-on#87), with streams standing in for the terminal.
import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { terminalAsker } from '../../../game/terminal.ts';

/** Streams that act as a terminal does: what is typed is echoed back, unless the asker hides it. */
function terminal() {
  const input = Object.assign(new PassThrough(), { isTTY: true });
  const output = new PassThrough();
  let shown = '';
  output.on('data', (chunk: Buffer) => (shown += chunk.toString()));
  return { input, output, shown: () => shown };
}

describe('asking in a terminal', () => {
  it('gives back the line typed, and shows the question', async () => {
    const t = terminal();
    const { ask, close } = terminalAsker(t.input, t.output);
    const answer = ask('Your name? ');
    t.input.write('Ada\n');
    expect(await answer).toBe('Ada');
    close();
    // A terminal moves its cursor between the two, so each is looked for on its own.
    expect(t.shown()).toContain('Your name? ');
    expect(t.shown()).toContain('Ada');
  });
  it('asks again after an answer', async () => {
    const t = terminal();
    const { ask, close } = terminalAsker(t.input, t.output);
    const first = ask('One? ');
    t.input.write('1\n');
    expect(await first).toBe('1');
    const second = ask('Two? ');
    t.input.write('2\n');
    expect(await second).toBe('2');
    close();
  });
  it('never shows a secret as it is pasted, and ends its line', async () => {
    const t = terminal();
    const { askHidden, close } = terminalAsker(t.input, t.output);
    const secret = askHidden('Paste the token: ');
    t.input.write('github_pat_secret\n');
    expect(await secret).toBe('github_pat_secret');
    close();
    expect(t.shown()).toBe('Paste the token: \n');
  });
});
