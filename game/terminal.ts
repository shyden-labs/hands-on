// How the setup wizard asks its questions in a terminal (shyden-labs/hands-on#87).
import type { Readable } from 'node:stream';
import { Writable } from 'node:stream';
import { createInterface } from 'node:readline/promises';

export interface Asker {
  ask: (question: string) => Promise<string>;
  /** Asks for a secret: what is typed or pasted is not shown. */
  askHidden: (question: string) => Promise<string>;
  /** Lets the terminal go once every question is asked. */
  close: () => void;
}

/**
 * Asks questions on a terminal, echoing what is typed except while a secret is pasted. The terminal is taken for one
 * question at a time: a readline left open keeps it in raw mode, where Ctrl-C is only a key, and nothing reads keys
 * while the wizard's commands run, so Ctrl-C could not stop them (shyden-labs/hands-on#87).
 */
export function terminalAsker(input: Readable & { isTTY?: boolean }, output: NodeJS.WritableStream): Asker {
  let hiding = false;
  const echo = new Writable({
    write(chunk: Buffer, _encoding, done) {
      if (!hiding) output.write(chunk);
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
      output.write(question);
      hiding = true;
      try {
        return await once('');
      } finally {
        hiding = false;
        output.write('\n');
      }
    },
    close: () => {
      input.pause();
    },
  };
}
