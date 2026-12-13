// How the setup wizard asks its questions in a terminal (shyden-labs/hands-on#87).
import type { Readable } from 'node:stream';
import { Writable } from 'node:stream';
import { createInterface } from 'node:readline/promises';

export interface Asker {
  ask: (question: string) => Promise<string>;
  /** Asks for a secret: each character typed or pasted shows as a star, never as itself. */
  askHidden: (question: string) => Promise<string>;
  /**
   * Waits, counting the seconds down on one line, and throws away whatever is typed meanwhile, so an answer typed in a
   * hurry is not taken (shyden-labs/hands-on#165). Ctrl-C still stops it.
   */
  pause: (seconds: number) => Promise<void>;
  /** Lets the terminal go once every question is asked. */
  close: () => void;
}

const ESC = String.fromCharCode(27);
/** A terminal's control sequence (ECMA-48 CSI), such as a cursor move: kept as it is, as it shows nothing. */
const CONTROL = new RegExp(`${ESC}\\[[0-9;?]*[A-Za-z]`, 'y');

/**
 * What readline writes for a secret, with each character it would show turned into a star: the cursor moves, line ends
 * and backspaces it uses to redraw the line pass through, so a paste is seen to arrive and Backspace takes a star away
 * (shyden-labs/hands-on#141).
 */
export function starred(text: string): string {
  let shown = '';
  for (let i = 0; i < text.length; i++) {
    CONTROL.lastIndex = i;
    const control = CONTROL.exec(text);
    if (control) {
      shown += control[0];
      i += control[0].length - 1;
    } else {
      const c = text.charAt(i);
      shown += ['\r', '\n', '\b'].includes(c) ? c : '*';
    }
  }
  return shown;
}

/**
 * Asks questions on a terminal, echoing what is typed, as stars while a secret is pasted. The terminal is taken for one
 * question at a time: a readline left open keeps it in raw mode, where Ctrl-C is only a key, and nothing reads keys
 * while the wizard's commands run, so Ctrl-C could not stop them (shyden-labs/hands-on#87).
 */
export function terminalAsker(input: Readable & { isTTY?: boolean }, output: NodeJS.WritableStream): Asker {
  // The question a secret is asked with: readline redraws it with the line, so it is kept as it is, and the rest starred.
  let hiding: string | undefined;
  const echo = new Writable({
    write(chunk: Buffer, _encoding, done) {
      output.write(hiding === undefined ? chunk : chunk.toString().split(hiding).map(starred).join(hiding));
      done();
    },
  });
  const once = async (question: string): Promise<string> => {
    const terminal = createInterface({ input, output: echo, terminal: input.isTTY === true });
    try {
      return await terminal.question(question);
    } finally {
      terminal.close();
    }
  };
  return {
    ask: once,
    askHidden: async (question) => {
      hiding = question;
      try {
        return await once(question);
      } finally {
        hiding = undefined;
      }
    },
    pause: async (seconds) => {
      const keys = input as Readable & { isTTY?: boolean; setRawMode?: (raw: boolean) => void };
      // Every key, as it is pressed: in raw mode Ctrl-C is a key, so it is passed on as the stop it is.
      const drop = (chunk: Buffer | string) => {
        if (chunk.toString().includes(String.fromCharCode(3))) process.kill(process.pid, 'SIGINT');
      };
      if (keys.isTTY) keys.setRawMode?.(true);
      input.on('data', drop);
      input.resume();
      try {
        for (let left = seconds; left > 0; left -= 1) {
          output.write(`\r  ${left}... `);
          await new Promise((done) => setTimeout(done, 1000));
        }
        output.write('\r        \r');
      } finally {
        input.off('data', drop);
        input.pause();
        if (keys.isTTY) keys.setRawMode?.(false);
      }
    },
    close: () => {
      input.pause();
    },
  };
}
