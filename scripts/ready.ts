/**
 * The one check a copy's main requires (shyden-labs/hands-on#66): it passes only when every other pull-request job
 * passed, so a copy's ruleset never names jobs a later release may rename (the "all green" gate job pattern).
 *
 *   NEEDS='{"checks":{"result":"success"}}' MAY_SKIP='sonarcloud' node scripts/ready.ts
 */
import process from 'node:process';
import { runIfEntry } from './cli.ts';

/** What is wrong with the jobs' results, or null when nothing is. */
export function readyProblem(needs: Record<string, { result: string }>, mayBeSkipped: readonly string[]): string | null {
  const wrong = Object.entries(needs)
    .filter(([name, { result }]) => result !== 'success' && !(result === 'skipped' && mayBeSkipped.includes(name)))
    .map(([name, { result }]) => `${name}: ${result}`);
  return wrong.length === 0 ? null : wrong.join(', ');
}

export function main(
  _args: string[],
  env: Record<string, string | undefined> = process.env,
  error: (line: string) => void = (line) => void process.stderr.write(`${line}\n`),
): number {
  const needs = env['NEEDS'];
  if (!needs) {
    error('::error title=ready::NEEDS is not set; the workflow passes toJSON(needs) in it.');
    return 1;
  }
  const problem = readyProblem(JSON.parse(needs) as Record<string, { result: string }>, (env['MAY_SKIP'] ?? '').split(' '));
  if (problem === null) return 0;
  error(`::error title=ready::Not every check passed: ${problem}`);
  return 1;
}

await runIfEntry(import.meta.url, main);
