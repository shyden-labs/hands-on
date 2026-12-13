// The page's bug link fills in what a report needs and the visitor would otherwise look up: the Hands-On version, the
// system and the browser (shyden-labs/hands-on#154; Shyden, 2026-12-13: "display the release version on the web page
// and ask people for that version number"). Only text fields take a value from the link: measured on the live form,
// the computer and AI dropdowns stay at None, so they are not sent.
import { describe, expect, it } from 'vitest';
import { reportLink } from '../../../game/report.ts';

const FORM = 'https://github.com/shyden-labs/hands-on/issues/new?template=bug.yml';
const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const fields = (link: string) => Object.fromEntries(new URL(link).searchParams);

describe("the page's bug link", () => {
  it('fills in the version, the system and the browser', () => {
    const link = reportLink('v0.5.0', { userAgent: MAC_CHROME, brands: [{ brand: 'Google Chrome', version: '131' }] });
    expect(link.startsWith(`${FORM}&`)).toBe(true);
    expect(fields(link)).toEqual({ template: 'bug.yml', version: 'v0.5.0', 'system-version': 'macOS', browser: 'Chrome 131' });
  });

  it('sends no version when the page was not built from a release', () => {
    expect(fields(reportLink('', { userAgent: MAC_CHROME }))).not.toHaveProperty('version');
  });

  it('sends nothing it cannot tell', () => {
    expect(reportLink('', { userAgent: 'Something/1.0' })).toBe(FORM);
  });

  it.each([
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'Windows'],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0', 'Linux'],
    ['Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36', 'Android'],
    [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1',
      'iOS',
    ],
    ['Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'ChromeOS'],
  ])('names the system from %s', (userAgent, system) => {
    expect(fields(reportLink('', { userAgent }))['system-version']).toBe(system);
  });

  it.each([
    ['Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0', undefined, 'Firefox 133'],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
      undefined,
      'Safari 18.2',
    ],
    [MAC_CHROME.replace('Safari/537.36', 'Safari/537.36 Edg/131.0.0.0'), undefined, 'Edge 131'],
    [MAC_CHROME, undefined, 'Chrome 131'],
    [
      MAC_CHROME,
      [
        { brand: 'Not_A Brand', version: '24' },
        { brand: 'Microsoft Edge', version: '131' },
        { brand: 'Chromium', version: '131' },
      ],
      'Edge 131',
    ],
    [
      MAC_CHROME,
      [
        { brand: 'Not_A Brand', version: '24' },
        { brand: 'Chromium', version: '131' },
      ],
      'Chromium 131',
    ],
  ])('names the browser from %s', (userAgent, brands, browser) => {
    expect(fields(reportLink('', { userAgent, brands }))['browser']).toBe(browser);
  });
});
