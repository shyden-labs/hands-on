// The install commands put the same Node on a friend's machine as the project runs (shyden-labs/hands-on#67).
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const pinned = /^FROM node:(\d+\.\d+\.\d+)$/m.exec(readFileSync('docker/node/Dockerfile', 'utf8'))?.[1];

test('install.sh pins the Dockerfile Node', () => {
  const script = readFileSync('install.sh', 'utf8');
  expect(/^NODE_VERSION=(\d+\.\d+\.\d+)$/m.exec(script)?.[1]).toBe(pinned);
});

test('install.ps1 pins the Dockerfile Node', () => {
  const script = readFileSync('install.ps1', 'utf8');
  expect(/^\$NodeVersion = '(\d+\.\d+\.\d+)'$/m.exec(script)?.[1]).toBe(pinned);
});

// npm prints nothing of its own while the install works, and its reason when it fails (shyden-labs/hands-on#88): on
// Shyden's Mac run it printed "added 161 packages" and a notice to upgrade npm between the install's own steps.
test("install.sh keeps npm's output, shown only when it fails, and asks npm for no upgrade notice", () => {
  const line = readFileSync('install.sh', 'utf8')
    .split('\n')
    .find((text) => text.includes('npm ci'));
  expect(line).toMatch(/^out="\$\(npm ci .*--no-update-notifier.* 2>&1\)" \|\| \{ printf '%s\\n' "\$out"; fail /);
});

test("install.ps1 keeps npm's output, shown only when it fails, and asks npm for no upgrade notice", () => {
  const script = readFileSync('install.ps1', 'utf8');
  expect(script).toMatch(
    /\$out = & \{ \$ErrorActionPreference = 'Continue'; & \$npm ci .*--no-update-notifier.* 2>&1 \}\n\s*if \(\$LASTEXITCODE -ne 0\) \{ \$out \| ForEach-Object \{ Write-HandsOnLine "\$_" \}; Exit-HandsOn /,
  );
});
