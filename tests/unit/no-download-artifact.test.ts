import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';

/**
 * actions/download-artifact@v8.0.2, its newest release, prints Node's DEP0005 Buffer() warning in every job that uses
 * it (measured in run 50139634555's `browser / merge` and `sonarcloud / sonarcloud`; upstream
 * actions/download-artifact#484), and a warning is a build failure (shyden-labs/hands-on#258). The runner's GitHub CLI
 * (`gh run download`) downloads artifacts instead. Reading a file is not a process or a connection, so this stays a
 * unit test.
 */
const WORKFLOWS = '.github/workflows';
const files = readdirSync(WORKFLOWS).filter((f) => /\.ya?ml$/.test(f));

describe('no workflow downloads artifacts with actions/download-artifact', () => {
  it.each(files)('%s does not use it', (file) => {
    expect(readFileSync(`${WORKFLOWS}/${file}`, 'utf8')).not.toMatch(/^\s*-?\s*uses:\s*actions\/download-artifact@/m);
  });
});
