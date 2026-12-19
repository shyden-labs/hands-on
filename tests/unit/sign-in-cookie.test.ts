import { describe, expect, it } from 'vitest';
import { clearCookie, cookieName, open, readCookie, seal, setCookie, type Keys } from '../../workers/sign-in/cookie.ts';

/**
 * The sign-in Worker's cookie (shyden-labs/hands-on#227; plan docs/superpowers/plans/2026-12-14-sign-in-cookie.md, Task 1):
 * the owner's GitHub keys, sealed so only the Worker can read them, and only for the copy they were sealed for.
 */

const SECRET = Buffer.alloc(32, 7).toString('base64');
const OTHER_SECRET = Buffer.alloc(32, 9).toString('base64');
const REPO = 'shyden-labs/hands-on';
const KEYS: Keys = { access: 'ghu_user', accessExpires: 1_000, refresh: 'ghr_user', refreshExpires: 2_000 };

describe('the sealed cookie', () => {
  it('seals and opens the keys for the same copy', async () => {
    expect(await open(await seal(KEYS, REPO, SECRET), REPO, SECRET)).toEqual(KEYS);
  });

  it('never shows the keys in what it seals', async () => {
    const sealed = await seal(KEYS, REPO, SECRET);
    expect(sealed).not.toContain('ghu_');
    expect(sealed).not.toContain('ghr_');
  });

  it('refuses a cookie moved to another copy', async () => {
    expect(await open(await seal(KEYS, REPO, SECRET), 'shyden-labs/other', SECRET)).toBeNull();
  });

  it('refuses a changed cookie', async () => {
    const sealed = await seal(KEYS, REPO, SECRET);
    const at = sealed.length - 2;
    const changed = sealed.slice(0, at) + (sealed[at] === 'A' ? 'B' : 'A') + sealed.slice(at + 1);
    expect(await open(changed, REPO, SECRET)).toBeNull();
  });

  it('refuses a cookie sealed with another secret', async () => {
    expect(await open(await seal(KEYS, REPO, OTHER_SECRET), REPO, SECRET)).toBeNull();
  });

  it('refuses rubbish without throwing', async () => {
    expect(await open('x', REPO, SECRET)).toBeNull();
    expect(await open('', REPO, SECRET)).toBeNull();
    expect(await open(Buffer.from('{"access":"ghu_user"}').toString('base64url'), REPO, SECRET)).toBeNull();
  });

  it('seals differently each time', async () => {
    expect(await seal(KEYS, REPO, SECRET)).not.toBe(await seal(KEYS, REPO, SECRET));
  });
});

describe('the cookie header', () => {
  it('names one cookie per copy', () => {
    expect(cookieName(REPO)).toBe('__Host-hands-on-c2h5ZGVuLWxhYnMvaGFuZHMtb24');
    expect(cookieName('shyden-labs/other')).not.toBe(cookieName(REPO));
  });

  it('sets the locked attributes', () => {
    const header = setCookie(REPO, 'sealed', 15_897_600);
    expect(header.startsWith(`${cookieName(REPO)}=sealed;`)).toBe(true);
    for (const part of ['Secure', 'HttpOnly', 'SameSite=None', 'Partitioned', 'Path=/', 'Max-Age=15897600'])
      expect(header.split('; ')).toContain(part);
  });

  it('clears with Max-Age=0', () => {
    const header = clearCookie(REPO);
    expect(header.startsWith(`${cookieName(REPO)}=;`)).toBe(true);
    expect(header.split('; ')).toContain('Max-Age=0');
    expect(header.split('; ')).toContain('Partitioned');
  });

  it('reads its own cookie among others', () => {
    const request = new Request('https://sign-in.test/me', {
      headers: { cookie: `${cookieName('shyden-labs/other')}=theirs; ${cookieName(REPO)}=mine; plain=1` },
    });
    expect(readCookie(request, REPO)).toBe('mine');
    expect(readCookie(new Request('https://sign-in.test/me'), REPO)).toBeNull();
  });
});
