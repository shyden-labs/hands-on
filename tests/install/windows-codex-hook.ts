// On Windows, Codex runs a hook with `cmd /C "<command>"` in the project's folder, where cmd looks for a program first
// (openai/codex, codex-rs/hooks/src/engine/command_runner.rs, read 2026-12-20). So a project holding its own `node`
// must never have it run in place of the player's (shyden-labs/hands-on#31).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { installCodex } from '../../game/codex.ts';

const home = mkdtempSync(join(tmpdir(), 'codex-home-'));
const project = mkdtempSync(join(tmpdir(), 'codex-project-'));
writeFileSync(join(project, 'node.cmd'), '@echo PLANTED\r\n');

let saved = '';
installCodex({
  root: resolve(import.meta.dirname, '../..'),
  home,
  env: { OS: process.env['OS'] },
  read: () => '',
  save: (path, text) => {
    if (path.endsWith('hooks.json')) saved = text;
  },
});
const { hooks } = JSON.parse(saved) as { hooks: { SessionStart: { hooks: { command: string }[] }[] } };
const command = hooks.SessionStart[0]?.hooks[0]?.command ?? '';

const asCodexDoes = (line: string) =>
  spawnSync(process.env['COMSPEC'] ?? 'cmd.exe', ['/C', `"${line}"`], {
    cwd: project,
    env: { ...process.env, USERPROFILE: home },
    encoding: 'utf8',
    windowsVerbatimArguments: true,
  });

// The planted program is one cmd would run: without this, the check below could pass for the wrong reason.
assert.match(asCodexDoes('node').stdout, /PLANTED/);

const { status, stdout, stderr } = asCodexDoes(command);
process.stdout.write(`${command}\n${stdout}${stderr}`);
assert.doesNotMatch(stdout, /PLANTED/, "the project's own node ran");
assert.equal(status, 0);
assert.match(stdout, /Hands-On: follow/);
