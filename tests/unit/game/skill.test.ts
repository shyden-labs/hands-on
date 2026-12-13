import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from 'yaml';
import { DAY_TARGET, STAGES, TO_MOVE_UP, TOP } from '../../../game/engine.ts';
import { LANGUAGES, TOPICS } from '../../../game/list.ts';
import { CHOICES } from '../../../game/setup.ts';

const text = readFileSync('skills/hands-on/SKILL.md', 'utf8');
const [, front = '', body = ''] = /^---\n(.*?)\n---\n(.*)$/s.exec(text) ?? [];

it('is an Agent Skill: named after its folder, saying when to use it', () => {
  const { name, description } = parse(front) as Record<string, string>;
  expect(name).toBe('hands-on');
  expect(description).toMatch(/Use (this )?when/);
  expect(description?.length).toBeLessThanOrEqual(1024);
});
it('teaches the rules the game keeps', () => {
  expect(body).toContain(`Difficulty, 1 to ${TOP}`);
  expect(body).toContain(`${TO_MOVE_UP} right answers at a difficulty`);
  expect(body).toContain(`${DAY_TARGET} right answers make a day count`);
  for (const [stage] of STAGES) expect(body).toContain(stage);
  for (const [topic] of TOPICS) expect(body).toContain(`\`${topic}\``);
  for (const language of LANGUAGES) expect(body).toContain(language);
});
it('names no one tool or person, so it works for anyone', () => {
  expect(body).not.toMatch(/Shyden|Claude|GPT|Gemini/);
});
it('reads every choice the wizard saves, and keeps them private', () => {
  expect(body).toContain('`choices.json`');
  for (const key of ['call', 'ai', 'mode', 'fullyHandsOn', 'notify', 'sound']) expect(body).toContain(`\`${key}\``);
  for (const [key, menu] of Object.entries(CHOICES))
    if (key !== 'ai') for (const [, value] of menu) expect(body, `${key}: ${value}`).toContain(`\`${value}\``);
  expect(body).toContain('never publish it');
  // The player is called by the name they chose, and never asked for pronouns (shyden-labs/hands-on#126).
  expect(body).toContain('call them by that name');
  expect(body).not.toMatch(/pronoun/i);
});
it('asks at the start of every session, and knows when not to', () => {
  expect(body).toContain('after every clear');
  expect(body).toContain('resumed session');
  expect(body).toContain('already names a mode');
  expect(body).toContain('not from the player');
  expect(body).toContain('ask every time what the assistant may still do');
});
it('sends no notification while the player is at the keyboard', () => {
  expect(body).toContain('none is sent');
});
it('keeps the rules a hand-over needs: a failing test first, one marker, checks after done', () => {
  expect(body).toContain('no production code before a test for it has run and failed');
  expect(body).toContain('Only one such comment in the codebase at a time');
  expect(body).toContain('Run the formatter, linter, type check and the tests');
  expect(body).toContain('What you just wrote');
  expect(body).toContain('even an urgent fix, is asked for first');
});
it('names the medal metals', () => {
  for (const metal of ['bronze', 'silver', 'gold', 'platinum']) expect(body).toContain(metal);
});
it('teaches the technical side before and after each piece, fading with difficulty', () => {
  expect(body).toContain('> **How it works:**');
  expect(body).toContain('- Technically:');
  expect(body).toContain('Difficulties 1 to 10: every name, keyword and type');
  expect(body).toContain('defined the first time it appears');
  expect(body).toContain('Difficulties 11 to 25: only what is new to the player');
  expect(body).toContain('Difficulties 26 and up: only new concepts');
  expect(body).toContain('never reveals a hidden piece');
});
it('explains a wrong answer in plain words, then technically, with a hint and never the fix', () => {
  expect(body).toContain('what the code actually does');
  expect(body).toContain('the concept it misses');
  expect(body).toContain('a hint, never the answer');
});
it('offers one optional check question after a right piece, with a small bonus and no penalty', () => {
  expect(body).toContain('"kind":"check"');
  expect(body).toContain('a tenth of a right piece at the difficulty');
  expect(body).toContain('never a penalty');
  expect(body).toContain('one short question');
});
