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
  it('asks what happened, what was expected, the steps, the computer, the coding AI and the version, in that order', () => {
    expect([...form().matchAll(/^\s+id: (\S+)$/gm)].map((m) => m[1])).toEqual([
      'what-happened',
      'expected',
      'steps',
      'computer',
      'ai',
      'version',
      'pictures',
    ]);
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

  it('needs what happened and the computer, so every report can be followed up', () => {
    for (const id of ['what-happened', 'computer']) {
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
