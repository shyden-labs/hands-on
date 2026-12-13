// How the setup wizard asks its questions (shyden-labs/hands-on#87), with streams standing in for the terminal.
import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { terminalAsker } from '../../../game/terminal.ts';

/** Streams that act as a terminal does: what is typed is echoed back, unless the asker hides it. */
function terminal() {
  const input = Object.assign(new PassThrough(), { isTTY: true });
  const output = new PassThrough();
  let shown = '';
  output.on('data', (chunk: Buffer) => (shown += chunk.toString()));
  return { input, output, shown: () => shown };
}

/**
 * What a terminal shows once the bytes written to it are applied: characters at the cursor, carriage return, newline,
 * backspace, and the cursor and clearing sequences readline uses (ECMA-48: CHA G, CUB D, CUF C, EL K, ED J).
 */
const ESC = String.fromCharCode(27);

function screen(bytes: string): string {
  const lines: (string | undefined)[][] = [[]];
  let col = 0;
  const line = () => lines[lines.length - 1] ?? [];
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i] ?? '';
    const sequence = c === ESC ? /^\[(\d*)([A-Za-z])/.exec(bytes.slice(i + 1)) : null;
    if (sequence) {
      const n = Number(sequence[1] || '1');
      const kind = sequence[2];
      if (kind === 'G') col = n - 1;
      else if (kind === 'D') col = Math.max(0, col - n);
      else if (kind === 'C') col += n;
      else if (kind === 'K' || kind === 'J') line().length = Math.min(line().length, col);
      i += sequence[0].length;
    } else if (c === '\r') col = 0;
    else if (c === '\n') {
      lines.push([]);
      col = 0;
    } else if (c === '\b') col = Math.max(0, col - 1);
    else {
      line()[col] = c;
      col += 1;
    }
  }
  return lines.map((l) => Array.from(l, (ch) => ch ?? ' ').join('')).join('\n');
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
  // A star for each character, so a paste is seen to arrive, and Backspace corrects it (shyden-labs/hands-on#141;
  // Shyden, 2026-12-13: "can we add *** to it instead and allow deletions?").
  it('shows a star for each character of a secret, takes one away at Backspace, never shows the secret, and ends its line', async () => {
    const t = terminal();
    const { askHidden, close } = terminalAsker(t.input, t.output);
    const secret = askHidden('Paste the token: ');
    t.input.write('github_pat_secrex');
    t.input.write('\x7f');
    t.input.write('t\r');
    expect(await secret).toBe('github_pat_secret');
    close();
    expect(t.shown()).not.toMatch(/github|pat|secre|x/);
    expect(screen(t.shown())).toBe(`Paste the token: ${'*'.repeat(17)}\n`);
  });
});

// The wait before the warning takes an answer (shyden-labs/hands-on#165); proven in a real pseudo-terminal by
// tests/integration/pause.test.ts, and here with stand-in streams and the clock.
describe('the wait before an answer', () => {
  function keys(isTTY: boolean) {
    const raw: boolean[] = [];
    const input = Object.assign(new PassThrough(), { isTTY, setRawMode: (on: boolean) => void raw.push(on) });
    const output = new PassThrough();
    let shown = '';
    output.on('data', (chunk: Buffer) => (shown += chunk.toString()));
    return { input, output, raw, shown: () => shown };
  }

  it('counts the seconds down, and throws away what is typed meanwhile', async () => {
    vi.useFakeTimers();
    try {
      const t = keys(true);
      const { pause, ask, close } = terminalAsker(t.input, t.output);
      const waiting = pause(2);
      t.input.write('yes\r');
      await vi.advanceTimersByTimeAsync(2000);
      await waiting;
      expect(t.shown()).toContain('2... ');
      expect(t.shown()).toContain('1... ');
      expect(t.raw).toEqual([true, false]);
      const answer = ask('Answer? ');
      t.input.write('no\r');
      expect(await answer).toBe('no');
      close();
    } finally {
      vi.useRealTimers();
    }
  });

  it('passes Ctrl-C on as a stop while it waits', async () => {
    vi.useFakeTimers();
    const kill = vi.spyOn(process, 'kill').mockImplementation(() => true);
    try {
      const t = keys(true);
      const waiting = terminalAsker(t.input, t.output).pause(1);
      t.input.write(String.fromCharCode(3));
      await vi.advanceTimersByTimeAsync(1000);
      await waiting;
      expect(kill).toHaveBeenCalledWith(process.pid, 'SIGINT');
    } finally {
      kill.mockRestore();
      vi.useRealTimers();
    }
  });

  it('leaves a stream that is not a terminal as it is', async () => {
    vi.useFakeTimers();
    try {
      const t = keys(false);
      const waiting = terminalAsker(t.input, t.output).pause(1);
      await vi.advanceTimersByTimeAsync(1000);
      await waiting;
      expect(t.raw).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});
