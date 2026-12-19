// Everyone sees that Hands-On is a pre-release, and how to report a bug with screenshots and videos
// (shyden-labs/hands-on#132; Shyden 2026-12-13: "a valid and easy way, that's not email").
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withoutYamlComments } from './source-text.ts';

/** In full: copies are made from this template, and their own issues must not get the reports. */
const BUG_FORM = 'https://github.com/shyden-labs/hands-on/issues/new?template=bug.yml';

const form = () => withoutYamlComments(readFileSync('.github/ISSUE_TEMPLATE/bug.yml', 'utf8'));
const count = (text: string, needle: string) => text.split(needle).length - 1;

describe('the bug report form', () => {
  // Set questions, not one free-text box, so a report holds what debugging needs (Shyden, 2026-12-13).
  it('asks where, what happened, what was expected, the steps, the output, how often, the system, the browser, the AI and the version', () => {
    expect([...form().matchAll(/^\s+id: (\S+)$/gm)].map((m) => m[1])).toEqual([
      'where',
      'what-happened',
      'expected',
      'steps',
      'output',
      'how-often',
      'computer',
      'system-version',
      'browser',
      'ai',
      'version',
      'pictures',
    ]);
  });

  const part = (id: string) =>
    form()
      .split(/\n\s*- type: /)
      .find((p) => new RegExp(`\\n\\s*id: ${id}\\n`).test(p)) ?? '';

  it('asks where it went wrong from a list of the parts of Hands-On', () => {
    expect(part('where')).toMatch(/^dropdown/);
    for (const where of ['Installing', 'Setting up', 'The progress page', 'The coding AI', 'Updating', 'Something else'])
      expect(part('where'), where).toContain(`- ${where}`);
  });

  // GitHub selects a list's first option by itself, so a skipped list answers with it (shyden-labs/hands-on#306).
  it('starts every list with "Not sure", so a skipped one never gives an answer nobody gave', () => {
    const lists = form()
      .split(/\n\s*- type: /)
      .filter((p) => p.startsWith('dropdown'));
    const firsts = lists.map((p) => [/\n\s*id: (\S+)/.exec(p)?.[1], /\n\s*options:\n\s*- (.+)/.exec(p)?.[1]]);
    expect(firsts).toEqual(['where', 'how-often', 'computer', 'ai'].map((id) => [id, 'Not sure']));
  });

  it('keeps the output as it was printed, and asks how often it happens', () => {
    expect(part('output')).toMatch(/render: shell/);
    expect(part('how-often')).toMatch(/^dropdown/);
    for (const often of ['Every time', 'Sometimes', 'Once']) expect(part('how-often'), often).toContain(`- ${often}`);
  });

  it('says where the version really is: the copy has none in package.json, its release shows under Releases', () => {
    expect(part('version')).toContain('Releases');
    expect(part('version')).not.toContain('package.json');
  });

  // Shyden, 2026-12-13: "We should also ask things like, operating system and browser" (shyden-labs/hands-on#155).
  it('asks which browser and its version, for a problem on the page', () => {
    expect(part('browser')).toMatch(/^input/);
    expect(part('browser')).toMatch(/label: Your browser and its version/);
    expect(part('browser')).toMatch(/on the page/);
    for (const browser of ['Chrome', 'Safari', 'Firefox']) expect(part('browser'), browser).toContain(browser);
  });

  it('lets a version that cannot be found be answered Not sure', () => {
    expect(part('version')).toContain('Not sure');
  });

  // The page shows it beside its bug link (shyden-labs/hands-on#154), and the install in its first lines (shyden-labs/hands-on#156).
  it('says the page and the install show the version', () => {
    expect(part('version')).toMatch(/the page shows it/i);
    expect(part('version')).toMatch(/the install shows it/i);
  });

  it('offers each coding AI the setup offers, and another', () => {
    expect(part('ai')).toMatch(/^dropdown/);
    for (const ai of ['Claude Code', 'OpenAI Codex', 'Cursor', 'Gemini CLI', 'Antigravity CLI', 'GitHub Copilot', 'Another'])
      expect(part('ai'), ai).toContain(`- ${ai}`);
  });

  it('offers Windows, Mac and Linux to pick from', () => {
    const computer =
      form()
        .split(/\n\s*- type: /)
        .find((part) => /\n\s*id: computer\n/.test(part)) ?? '';
    expect(computer).toMatch(/^dropdown/);
    for (const system of ['Windows', 'Mac', 'Linux']) expect(computer).toContain(`- ${system}`);
  });

  it('has a box to drop screenshots and videos into', () => {
    const pictures =
      form()
        .split(/\n\s*- type: /)
        .find((part) => /\n\s*id: pictures\n/.test(part)) ?? '';
    expect(pictures).toMatch(/^textarea/);
    expect(pictures).toMatch(/screenshots/i);
    expect(pictures).toMatch(/videos/i);
  });

  it('needs where, what happened, what was expected, the steps, how often, the computer, the AI and the version, so every report can be followed up', () => {
    for (const id of ['where', 'what-happened', 'expected', 'steps', 'how-often', 'computer', 'ai', 'version']) {
      const part =
        form()
          .split(/\n\s*- type: /)
          .find((p) => new RegExp(`\\n\\s*id: ${id}\\n`).test(p)) ?? '';
      expect(part, id).toMatch(/required: true/);
    }
  });
});

describe('the pre-release notice', () => {
  it.each(['README.md', 'docs/install.md', 'page.html'])('%s says it is a pre-release with bugs, and links the form', (file) => {
    const text = readFileSync(file, 'utf8');
    expect(text).toMatch(/pre-release/i);
    expect(text).toMatch(/bugs/i);
    expect(text).toContain(BUG_FORM);
  });

  it.each(['install.sh', 'install.ps1'])('%s says so at its first step and its last', (file) => {
    const text = readFileSync(file, 'utf8');
    expect(text).toMatch(/pre-release/i);
    expect(count(text, BUG_FORM)).toBeGreaterThanOrEqual(2);
  });
});
