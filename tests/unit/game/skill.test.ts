import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from 'yaml';
import { DAY_TARGET, STAGES, TO_MOVE_UP, TOP } from '../../../game/engine.ts';
import { LANGUAGES, TOPICS } from '../../../game/list.ts';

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
