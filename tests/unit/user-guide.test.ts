// The user guide: how a copy gets updates, how to turn them off and on, and how to change its settings
// (shyden-labs/hands-on#178; Shyden 2026-12-13: "give them a link to documentation, where they can find information like
// this and how to change settings"). Docs as code: Markdown in the repository, linked from the README.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const GUIDE = 'docs/using.md';
/** In full: the success screen and the README point here. */
const GUIDE_LINK = 'https://github.com/shyden-labs/hands-on/blob/main/docs/using.md';

const guide = () => (existsSync(GUIDE) ? readFileSync(GUIDE, 'utf8') : '');
const headings = () => [...guide().matchAll(/^## (.+)$/gm)].map((m) => m[1]);

describe('the user guide', () => {
  it('has a part on updates, settings, the picture and badge, and languages', () => {
    expect(headings()).toEqual(['Updates', 'Settings', 'Your picture and badge', 'Languages']);
  });

  it('says how to update now and how to turn automatic updates off and on again', () => {
    for (const command of [
      'gh workflow run follow-releases',
      'gh workflow disable follow-releases',
      'gh workflow enable follow-releases',
      'npm run update',
    ])
      expect(guide(), command).toContain(`\`${command}\``);
    expect(guide()).toContain('on by default');
  });

  it('says how to change the settings and where they are kept', () => {
    expect(guide()).toContain('`npm run settings`');
    expect(guide()).toContain('`choices.json`');
  });

  it('is linked from the README', () => {
    expect(readFileSync('README.md', 'utf8')).toContain('(docs/using.md)');
  });

  it('is linked from both installs at its full address', () => {
    for (const install of ['install.sh', 'install.ps1']) expect(readFileSync(install, 'utf8'), install).toContain(GUIDE_LINK);
  });
});
