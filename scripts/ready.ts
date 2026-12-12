/**
 * The one check a copy's main requires (shyden-labs/hands-on#66): it passes only when every other pull-request job
 * passed, so a copy's ruleset never names jobs a later release may rename. Not written yet: the tests come first.
 */
import process from 'node:process';
import { runIfEntry } from './cli.ts';

/** What is wrong with the jobs' results, or null when nothing is. */
export function readyProblem(needs: Record<string, { result: string }>, mayBeSkipped: readonly string[]): string | null {
  return `not written yet: ${Object.keys(needs).length} ${mayBeSkipped.length}`;
}

export function main(
  _args: string[],
  env: Record<string, string | undefined> = process.env,
  error: (line: string) => void = (line) => void process.stderr.write(`${line}\n`),
): number {
  error(`not written yet: ${env['NEEDS'] ?? ''}`);
  return 1;
}

await runIfEntry(import.meta.url, main);
