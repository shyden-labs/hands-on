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
