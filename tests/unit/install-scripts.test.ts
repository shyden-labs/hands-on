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
  expect(line).toMatch(/^out="\$\(limited 'npm ci' \d+ npm ci .*--no-update-notifier.* 2>&1\)" \|\| \{ printf '%s\\n' "\$out"; fail /);
});

test("install.ps1 keeps npm's output, shown only when it fails, and asks npm for no upgrade notice", () => {
  const script = readFileSync('install.ps1', 'utf8');
  expect(script).toMatch(
    /\$out = Invoke-HandsOnLimited 'npm ci' \d+ \{ \$ErrorActionPreference = 'Continue'; & \$npm ci .*--no-update-notifier.* 2>&1 \}\n\s*if \(\$LASTEXITCODE -ne 0\) \{ \$out \| ForEach-Object \{ Write-HandsOnLine "\$_" \}; Exit-HandsOn /,
  );
});

// No tool the install runs can hang it silently (shyden-labs/hands-on#196): a Windows run once sat at its tool check
// until the test's 240 s limit. Each call names itself and its limit in seconds, on its own line or the one before,
// and a line holds one call, so one limit can't pass for several.
const call = /&\s+(?:gh|git|node|\$npm|\$node)\b/g;
const calls = readFileSync('install.ps1', 'utf8')
  .split('\n')
  .map((text, at, lines) => ({ text, before: lines[at - 1] ?? '' }))
  .filter(({ text }) => text.match(call) && !text.trimStart().startsWith('#'));
const limited = /Invoke-HandsOnLimited '[^']+' \d+ \{/;

test('install.ps1 has tool calls to check', () => {
  expect(calls.length).toBeGreaterThan(0);
});

test.each(calls.map(({ text, before }) => [text.trim(), before]))('install.ps1 runs %s within a stated time limit', (text, before) => {
  expect(text.match(call)).toHaveLength(1);
  expect(limited.test(text) || limited.test(before)).toBe(true);
});

// install.sh makes the same kinds of calls, none of which may hang it silently either (shyden-labs/hands-on#198). A
// message line (say, next) holds a call only inside $( ); quoted text and comments are words, not calls.
const shTool = /(?<![\w/.$-])(?:node|npm|gh|git)(?= [-"'$\w{])/g;
const shCalls = readFileSync('install.sh', 'utf8')
  .split('\n')
  .map((text) => {
    const code = text
      .replace(/^\s*#.*$/, '')
      .replace(/'[^']*'/g, "''")
      .replace(/command -v \S+/g, '');
    return { text: text.trim(), code: /^\s*(?:say|next) /.test(code) ? (code.match(/\$\([^)]*\)/g) ?? []).join(' ') : code };
  })
  .filter(({ code }) => code.match(shTool));
// The name is quoted, so it reads '' here, as all quoted text does.
const shLimited = /\blimited '' (\d+) (?:node|npm|gh|git)\b/g;

test('install.sh has tool calls to check', () => {
  expect(shCalls.length).toBeGreaterThan(0);
});

test.each(shCalls.map(({ text, code }) => [text, code]))('install.sh runs %s within a stated time limit', (_text, code) => {
  expect(code.match(shTool)).toHaveLength(1);
  expect(code.match(shLimited)).toHaveLength(1);
});

test("install.sh's limits are install.ps1's for the same calls", () => {
  const windows = new Map(
    [...readFileSync('install.ps1', 'utf8').matchAll(/Invoke-HandsOnLimited '([^']+)' (\d+)/g)].map(([, name, s]) => [name, s]),
  );
  const unix = [...readFileSync('install.sh', 'utf8').matchAll(/\blimited '([^']+)' (\d+)/g)].map(([, name, s]) => [name, s]);
  expect(unix.length).toBeGreaterThan(0);
  for (const [name, seconds] of unix) expect.soft(windows.get(name ?? ''), name).toBe(seconds);
});
