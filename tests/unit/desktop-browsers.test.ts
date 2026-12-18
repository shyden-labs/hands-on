import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import config from '../e2e/playwright.config.ts';

/**
 * Every browser check runs in every desktop browser playwright-devices offers, each in light and dark: Chromium,
 * Google Chrome, Firefox, WebKit and Edge (its README, "Desktop browsers"; shyden-labs/hands-on#251,
 * shyden-labs/hands-on#262). The one-suite check in CI names the same projects. Importing the config starts no
 * process and opens no connection, so this stays a unit test.
 */
const BROWSERS = ['chromium', 'chrome', 'firefox', 'webkit', 'msedge'];
const EXPECTED = BROWSERS.flatMap((b) => [`${b}-light`, `${b}-dark`]);

describe('the desktop browsers', () => {
  it('are every browser playwright-devices offers, in light and dark', () => {
    expect(config.projects?.map((p) => p.name)).toEqual(EXPECTED);
  });

  it('are the group the one-suite check reads in CI', () => {
    const workflow = readFileSync('.github/workflows/browser.yml', 'utf8');
    expect(workflow).toContain(`--group desktop=${EXPECTED.join(',')}`);
  });
});
