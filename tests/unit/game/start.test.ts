// The command the install's last message gives, to start the coding AI chosen (shyden-labs/hands-on#125).
import { describe, expect, it } from 'vitest';
import { CHOICES, startCommand } from '../../../game/setup.ts';

const saved = (ai: string) => `${JSON.stringify({ call: 'Ada', ai, mode: 'ask' })}\n`;

describe('the command that starts the coding AI', () => {
  // Each from the tool's own documentation, read 2026-12-13.
  it.each([
    ['claude-code', 'claude'], // https://code.claude.com/docs/en/quickstart
    ['codex', 'codex'], // https://github.com/openai/codex
    ['cursor', 'agent'], // https://cursor.com/cli
    ['gemini-cli', 'gemini'], // https://github.com/google-gemini/gemini-cli
    ['antigravity', 'agy'], // https://antigravity.google/docs/cli/getting-started
    ['copilot', 'copilot'], // https://github.com/github/copilot-cli
  ])('for %s is %s', (ai, command) => {
    expect(startCommand(saved(ai))).toBe(command);
  });

  it.each(['other', 'chat'])('is none for %s, which has no one command', (ai) => {
    expect(startCommand(saved(ai))).toBe('');
  });

  it.each([
    ['no saved choices', ''],
    ['choices that are not JSON', 'not json'],
    ['an AI it does not know', saved('someone-new')],
    ['an AI saved as something other than text', `${JSON.stringify({ ai: 5 })}\n`],
    ['a name every object has', saved('constructor')],
    ['no AI saved', `${JSON.stringify({ call: 'Ada' })}\n`],
  ])('is none for %s', (_what, text) => {
    expect(startCommand(text)).toBe('');
  });

  it('is known for every coding AI the setup offers that has a command of its own', () => {
    for (const [, ai] of CHOICES.ai) if (!['other', 'chat'].includes(ai)) expect(startCommand(saved(ai)), ai).not.toBe('');
  });

  it('names Cursor by its new name too, as its site does', () => {
    expect(CHOICES.ai).toContainEqual(['Cursor (now Grok Build)', 'cursor']);
  });
});
