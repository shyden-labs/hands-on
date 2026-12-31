import { afterEach, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { cookieName, open, seal, type Keys } from '../../workers/sign-in/cookie.ts';
import worker, { forgetPages, handle, type Env } from '../../workers/sign-in/sign-in.ts';
import { withRenewals } from '../durable-objects.ts';

/**
 * The sign-in Worker (shyden-labs/hands-on#185; plan docs/superpowers/plans/2026-12-13-sign-in-with-github.md,
 * Task 1): it swaps a GitHub code for a token for a copy's own page, and sends a browser back only to that page.
 */

// Made once for the whole run (tests/setup/test-keys.ts, shyden-labs/hands-on#331).
const [KEY] = inject('testKeys');
const COOKIE_KEY = Buffer.alloc(32, 5).toString('base64');
/** Workers KV, stood in: what it holds, each entry gone once its expirationTtl has passed, and every write with its options. */
const stored = new Map<string, string>();
const expires = new Map<string, number>();
const puts: { key: string; value: string; options: unknown }[] = [];
const deletes: string[] = [];
const PAGES = {
  get: (key: string) => Promise.resolve((expires.get(key) ?? Infinity) > Date.now() ? (stored.get(key) ?? null) : null),
  put: (key: string, value: string, options: { expirationTtl: number }) => {
    puts.push({ key, value, options });
    stored.set(key, value);
    expires.set(key, Date.now() + options.expirationTtl * 1000);
    return Promise.resolve();
  },
  delete: (key: string) => {
    deletes.push(key);
    stored.delete(key);
    return Promise.resolve();
  },
};
const SETTINGS = { CLIENT_ID: 'Iv1.app', CLIENT_SECRET: 'the-secret', APP_ID: '42', APP_KEY: KEY, COOKIE_KEY, PAGES };
/** Only the calls that renew a key reach the Durable Objects, and they are given their own. */
const ENV: Env = withRenewals(SETTINGS, () => Promise.reject(new Error('no key is renewed here')));
const PAGE = 'https://progress.shyden.co.uk';
const REPO = 'shyden-labs/hands-on';

interface Seen {
  url: string;
  method: string;
  headers: Headers;
  body: string;
}

/** GitHub, stood in: answers by address, and keeps every request it was sent. */
function gitHub(over: Record<string, () => Response> = {}) {
  const seen: Seen[] = [];
  const answers: Record<string, () => Response> = {
    [`GET https://api.github.com/repos/${REPO}/installation`]: () => Response.json({ id: 7 }),
    'POST https://api.github.com/app/installations/7/access_tokens': () => Response.json({ token: 'ghs_app' }, { status: 201 }),
    [`GET https://api.github.com/repos/${REPO}/pages`]: () => Response.json({ html_url: `${PAGE}/` }),
    'POST https://github.com/login/oauth/access_token': () =>
      Response.json({ access_token: 'ghu_user', expires_in: 28_800, refresh_token: 'ghr_user', refresh_token_expires_in: 15_897_600 }),
    'DELETE https://api.github.com/applications/Iv1.app/token': () => new Response(null, { status: 204 }),
    [`GET https://api.github.com/repos/${REPO}`]: () => Response.json({ permissions: { admin: true, push: true } }),
    'GET https://api.github.com/user': () => Response.json({ login: 'ShydenMcM' }),
    [`PUT https://api.github.com/repos/${REPO}/contents/photo.jpg`]: () => Response.json({}, { status: 201 }),
    ...over,
  };
  const ask = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    seen.push({ url: request.url, method: request.method, headers: request.headers, body: await request.text() });
    const answer = answers[`${request.method} ${request.url}`];
    return answer ? answer() : Response.json({ message: 'Not Found' }, { status: 404 });
  };
  return { ask, seen };
}

const at = (path: string, init?: RequestInit) => new Request(`https://sign-in.hands-on.shyden.co.uk${path}`, init);
/** The page's own call: its origin, and the header no form or image can send (RFC 10017 6.1.3.3.2). */
const post = (path: string, body: unknown, origin = PAGE, more: Record<string, string> = {}) =>
  at(path, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json', 'x-hands-on': '1', ...more },
    body: JSON.stringify(body),
  });
const KEYS: Keys = {
  access: 'ghu_user',
  accessExpires: Date.now() + 3_600_000,
  refresh: 'ghr_user',
  refreshExpires: Date.now() + 86_400_000,
};
/** The cookie header a signed-in owner's browser sends. */
const signedIn = async (keys: Keys = KEYS, repo = REPO) => ({ cookie: `${cookieName(repo)}=${await seal(keys, repo, COOKIE_KEY)}` });
/** The sealed keys in a Set-Cookie answer, or null when it sets none. */
async function cookieIn(answer: Response): Promise<Keys | null> {
  const set = answer.headers.get('set-cookie');
  if (!set) return null;
  return open(set.slice(`${cookieName(REPO)}=`.length).split(';')[0] ?? '', REPO, COOKIE_KEY);
}
const callback = (state: string) => at(`/callback?code=c1&state=${encodeURIComponent(state)}`);

// Each test starts with no page address kept, in memory or in KV (shyden-labs/hands-on#230).
beforeEach(() => {
  forgetPages();
  stored.clear();
  expires.clear();
  puts.length = 0;
  deletes.length = 0;
});

describe('/callback', () => {
  it("sends the browser back to the copy's own page, with the code and state", async () => {
    const { ask, seen } = gitHub();
    const answer = await handle(callback(`s1.${REPO}`), ENV, ask);
    expect(answer.status).toBe(302);
    expect(answer.headers.get('location')).toBe(`${PAGE}/?code=c1&state=s1.${encodeURIComponent(REPO)}`);
    const pages = seen.find((s) => s.url.endsWith('/pages'));
    expect(pages?.headers.get('authorization'), 'the Pages address is asked as the app').toBe('Bearer ghs_app');
  });

  it("asks for the app's installation token with a JWT the app signed", async () => {
    const { ask, seen } = gitHub();
    await handle(callback(`s1.${REPO}`), ENV, ask);
    const install = seen.find((s) => s.url.endsWith('/installation'));
    const jwt = install?.headers.get('authorization')?.replace('Bearer ', '') ?? '';
    const claims = JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString()) as { iss: string; iat: number; exp: number };
    expect(claims.iss).toBe('42');
    expect(claims.exp - claims.iat).toBeLessThanOrEqual(600);
  });

  it.each([
    ['no repository', 's1'],
    ['a repository with no owner', 's1.hands-on'],
    ['a path that climbs', 's1.a/b/../c'],
    ['a name of dots alone', 's1.a/..'],
    ['an address', 's1.https://evil.test/x'],
  ])('refuses %s, and redirects nowhere', async (_case, state) => {
    const { ask, seen } = gitHub();
    const answer = await handle(callback(state), ENV, ask);
    expect(answer.status).toBe(400);
    expect(answer.headers.get('location')).toBeNull();
    expect(await answer.text()).toBe('This page cannot sign you in yet.');
    expect(seen).toEqual([]);
  });

  it('refuses a repository the app is not installed on', async () => {
    const { ask } = gitHub({ [`GET https://api.github.com/repos/${REPO}/installation`]: () => new Response(null, { status: 404 }) });
    const answer = await handle(callback(`s1.${REPO}`), ENV, ask);
    expect(answer.status).toBe(400);
    expect(answer.headers.get('location')).toBeNull();
  });

  it('refuses a callback with no code', async () => {
    const { ask } = gitHub();
    const answer = await handle(at(`/callback?state=${encodeURIComponent(`s1.${REPO}`)}`), ENV, ask);
    expect(answer.status).toBe(400);
    expect(answer.headers.get('location')).toBeNull();
  });

  it('refuses a repository with no Pages site', async () => {
    const { ask } = gitHub({ [`GET https://api.github.com/repos/${REPO}/pages`]: () => new Response(null, { status: 404 }) });
    expect((await handle(callback(`s1.${REPO}`), ENV, ask)).status).toBe(400);
  });
});

describe('/token', () => {
  it('swaps the code and verifier, adding the secret, and seals the keys in a cookie the page never reads', async () => {
    const { ask, seen } = gitHub();
    const answer = await handle(post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }), ENV, ask);
    expect(answer.status).toBe(200);
    const said = await answer.text();
    expect(JSON.parse(said)).toEqual({ signedIn: true });
    expect(said).not.toContain('ghu_');
    expect(answer.headers.get('access-control-allow-origin')).toBe(PAGE);
    expect(answer.headers.get('access-control-allow-credentials')).toBe('true');
    const set = answer.headers.get('set-cookie') ?? '';
    expect(set.split('; ')).toEqual(
      expect.arrayContaining(['HttpOnly', 'Secure', 'SameSite=None', 'Partitioned', 'Path=/', 'Max-Age=15897600']),
    );
    const kept = await cookieIn(answer);
    expect(kept).toMatchObject({ access: 'ghu_user', refresh: 'ghr_user' });
    expect(Math.abs((kept?.accessExpires ?? 0) - (Date.now() + 28_800_000))).toBeLessThan(5_000);
    expect(Math.abs((kept?.refreshExpires ?? 0) - (Date.now() + 15_897_600_000))).toBeLessThan(5_000);
    const swap = seen.find((s) => s.url === 'https://github.com/login/oauth/access_token');
    expect(swap?.headers.get('accept')).toBe('application/json');
    expect(Object.fromEntries(new URLSearchParams(swap?.body))).toEqual({
      client_id: 'Iv1.app',
      client_secret: 'the-secret',
      code: 'c1',
      code_verifier: 'v1',
    });
  });

  it('checks, with the new token, that its user can write to the copy', async () => {
    const { ask, seen } = gitHub();
    await handle(post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }), ENV, ask);
    const checked = seen.find((s) => s.url === `https://api.github.com/repos/${REPO}`);
    expect(checked?.headers.get('authorization')).toBe('Bearer ghu_user');
  });

  it('keeps the token from anyone who cannot write to the copy, revoking it, and does not name them', async () => {
    const { ask, seen } = gitHub({
      [`GET https://api.github.com/repos/${REPO}`]: () => Response.json({ permissions: { push: false } }),
      'GET https://api.github.com/user': () => Response.json({ login: 'someone-else' }),
    });
    const answer = await handle(post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }), ENV, ask);
    expect(answer.status).toBe(403);
    const said = await answer.text();
    expect(JSON.parse(said)).toEqual({ error: 'not_owner' });
    expect(said).not.toContain('ghu_user');
    expect(answer.headers.get('set-cookie'), 'no cookie for someone else').toBeNull();
    expect(
      seen.some((s) => s.url.endsWith('/user')),
      'whoever began the sign-in learns no name',
    ).toBe(false);
    const revoked = seen.find((s) => s.method === 'DELETE');
    expect(JSON.parse(revoked?.body ?? '')).toEqual({ access_token: 'ghu_user' });
  });

  // Only the page's owner may edit, never a collaborator who can merely push (Shyden, 2026-12-14). GitHub's owner of a
  // repository is its admin: the account itself for a personal copy, the organisation's owners for one like this.
  it('keeps the token from a collaborator who can push but does not own the copy, revoking it', async () => {
    const { ask, seen } = gitHub({
      [`GET https://api.github.com/repos/${REPO}`]: () => Response.json({ permissions: { admin: false, push: true } }),
    });
    const answer = await handle(post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }), ENV, ask);
    expect(answer.status).toBe(403);
    expect(await answer.json()).toEqual({ error: 'not_owner' });
    const revoked = seen.find((s) => s.method === 'DELETE');
    expect(JSON.parse(revoked?.body ?? '')).toEqual({ access_token: 'ghu_user' });
  });

  it('keeps the token when the copy cannot be read with it', async () => {
    const { ask } = gitHub({
      [`GET https://api.github.com/repos/${REPO}`]: () => new Response(null, { status: 404 }),
    });
    const answer = await handle(post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }), ENV, ask);
    expect(answer.status).toBe(403);
    expect(await answer.json()).toEqual({ error: 'not_owner' });
  });

  it("refuses a page that is not the copy's own, asking GitHub for no token", async () => {
    const { ask, seen } = gitHub();
    const answer = await handle(post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }, 'https://evil.test'), ENV, ask);
    expect(answer.status).toBe(403);
    expect(seen.some((s) => s.url.includes('oauth/access_token'))).toBe(false);
  });

  it("refuses the copy's own origin without the page's header, asking GitHub for no token", async () => {
    const { ask, seen } = gitHub();
    const bare = at(`/token?repo=${REPO}`, {
      method: 'POST',
      headers: { origin: PAGE, 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'c1', verifier: 'v1' }),
    });
    expect((await handle(bare, ENV, ask)).status).toBe(403);
    expect(seen.some((s) => s.url.includes('oauth/access_token'))).toBe(false);
  });

  it("passes on GitHub's refusal", async () => {
    const { ask } = gitHub({ 'POST https://github.com/login/oauth/access_token': () => Response.json({ error: 'bad_verification_code' }) });
    const answer = await handle(post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }), ENV, ask);
    expect(answer.status).toBe(401);
    expect(await answer.json()).toEqual({ error: 'bad_verification_code' });
  });

  it('refuses keys that would never expire, as an app with expiry turned off gives', async () => {
    const { ask } = gitHub({ 'POST https://github.com/login/oauth/access_token': () => Response.json({ access_token: 'ghu_user' }) });
    const answer = await handle(post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }), ENV, ask);
    expect(answer.status).toBe(401);
    expect(await answer.json()).toEqual({ error: 'refused' });
    expect(answer.headers.get('set-cookie')).toBeNull();
  });

  it('refuses a body that is not the code and verifier', async () => {
    const { ask } = gitHub();
    expect((await handle(post(`/token?repo=${REPO}`, { code: 'c1' }), ENV, ask)).status).toBe(400);
  });

  it('refuses a body that is not JSON', async () => {
    const { ask } = gitHub();
    const request = at(`/token?repo=${REPO}`, { method: 'POST', headers: { origin: PAGE, 'x-hands-on': '1' }, body: 'not json' });
    expect((await handle(request, ENV, ask)).status).toBe(400);
  });

  it('says refused when GitHub answers with no JSON', async () => {
    const { ask } = gitHub({ 'POST https://github.com/login/oauth/access_token': () => new Response('down', { status: 502 }) });
    const answer = await handle(post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }), ENV, ask);
    expect(answer.status).toBe(401);
    expect(await answer.json()).toEqual({ error: 'refused' });
  });

  it("refuses every page when the app's own token is refused", async () => {
    const { ask } = gitHub({ 'POST https://api.github.com/app/installations/7/access_tokens': () => new Response(null, { status: 401 }) });
    expect((await handle(post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }), ENV, ask)).status).toBe(403);
  });
});

describe('/revoke', () => {
  it("asks GitHub, as the app, to forget the cookie's key, and clears the cookie", async () => {
    const { ask, seen } = gitHub();
    const answer = await handle(post(`/revoke?repo=${REPO}`, {}, PAGE, await signedIn()), ENV, ask);
    expect(answer.status).toBe(204);
    expect(answer.headers.get('access-control-allow-credentials')).toBe('true');
    expect((answer.headers.get('set-cookie') ?? '').split('; ')).toContain('Max-Age=0');
    const revoke = seen.find((s) => s.method === 'DELETE');
    expect(revoke?.headers.get('authorization')).toBe(`Basic ${btoa('Iv1.app:the-secret')}`);
    expect(JSON.parse(revoke?.body ?? '')).toEqual({ access_token: 'ghu_user' });
  });

  it('clears the cookie even when GitHub refuses to forget the key', async () => {
    const { ask } = gitHub({ 'DELETE https://api.github.com/applications/Iv1.app/token': () => new Response(null, { status: 500 }) });
    const answer = await handle(post(`/revoke?repo=${REPO}`, {}, PAGE, await signedIn()), ENV, ask);
    expect(answer.status).toBe(204);
    expect((answer.headers.get('set-cookie') ?? '').split('; ')).toContain('Max-Age=0');
  });

  it('clears the cookie even when GitHub cannot be reached to forget the key', async () => {
    const { ask: reach } = gitHub();
    const ask = (input: RequestInfo | URL, init?: RequestInit) =>
      new Request(input, init).method === 'DELETE' ? Promise.reject(new TypeError('fetch failed')) : reach(input, init);
    const answer = await handle(post(`/revoke?repo=${REPO}`, {}, PAGE, await signedIn()), ENV, ask);
    expect(answer.status).toBe(204);
    expect((answer.headers.get('set-cookie') ?? '').split('; ')).toContain('Max-Age=0');
  });

  it('with no cookie, clears it and asks GitHub nothing', async () => {
    const { ask, seen } = gitHub();
    const answer = await handle(post(`/revoke?repo=${REPO}`, {}), ENV, ask);
    expect(answer.status).toBe(204);
    expect((answer.headers.get('set-cookie') ?? '').split('; ')).toContain('Max-Age=0');
    expect(seen.some((s) => s.method === 'DELETE')).toBe(false);
  });

  it('refuses another page', async () => {
    const { ask, seen } = gitHub();
    expect((await handle(post(`/revoke?repo=${REPO}`, {}, 'https://evil.test', await signedIn()), ENV, ask)).status).toBe(403);
    expect(seen.some((s) => s.method === 'DELETE')).toBe(false);
  });
});

describe('/installed', () => {
  it('says the app is installed', async () => {
    const { ask } = gitHub();
    expect(await (await handle(at(`/installed?repo=${REPO}`), ENV, ask)).json()).toEqual({ installed: true });
  });

  it('says no when the copy has no Pages site, so a private repository stays unconfirmed', async () => {
    const { ask } = gitHub({ [`GET https://api.github.com/repos/${REPO}/pages`]: () => new Response(null, { status: 404 }) });
    expect(await (await handle(at(`/installed?repo=${REPO}`), ENV, ask)).json()).toEqual({ installed: false });
  });

  it('refuses a question that names no repository', async () => {
    const { ask, seen } = gitHub();
    expect((await handle(at('/installed'), ENV, ask)).status).toBe(400);
    expect(seen).toEqual([]);
  });

  it('says the app is not installed', async () => {
    const { ask } = gitHub({ [`GET https://api.github.com/repos/${REPO}/installation`]: () => new Response(null, { status: 404 }) });
    expect(await (await handle(at(`/installed?repo=${REPO}`), ENV, ask)).json()).toEqual({ installed: false });
  });
});

/** A page call that is not a post: its origin, its header, and the owner's cookie when signed in. */
const call = (method: string, path: string, more: Record<string, string> = {}, body?: unknown) =>
  at(path, {
    method,
    headers: { origin: PAGE, 'x-hands-on': '1', 'content-type': 'application/json', ...more },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const FILE = `https://api.github.com/repos/${REPO}/contents/photo.jpg`;
const unreachable = () => {
  throw new TypeError('fetch failed');
};

describe('/me', () => {
  it('says who the cookie signs in as, asking GitHub with its key', async () => {
    const { ask, seen } = gitHub({
      'GET https://api.github.com/user': () => Response.json({ login: 'ShydenMcM', avatar_url: 'https://avatars.test/u/1', email: 'x' }),
    });
    const answer = await handle(call('GET', `/me?repo=${REPO}`, await signedIn()), ENV, ask);
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ login: 'ShydenMcM', avatar_url: 'https://avatars.test/u/1', admin: true, kept: false });
    expect(answer.headers.get('access-control-allow-credentials')).toBe('true');
    for (const url of ['https://api.github.com/user', `https://api.github.com/repos/${REPO}`])
      expect(seen.find((s) => s.url === url)?.headers.get('authorization')).toBe('Bearer ghu_user');
    expect(answer.headers.get('set-cookie'), 'a key with an hour left is not renewed').toBeNull();
  });

  it('with no cookie, is signed out and asks GitHub nothing with a key', async () => {
    const { ask, seen } = gitHub();
    const answer = await handle(call('GET', `/me?repo=${REPO}`), ENV, ask);
    expect(answer.status).toBe(401);
    expect(await answer.json()).toEqual({ error: 'signed_out' });
    expect(seen.some((s) => s.url === 'https://api.github.com/user')).toBe(false);
  });

  it('with a cookie sealed for another copy, is signed out', async () => {
    const { ask } = gitHub();
    const theirs = await signedIn(KEYS, 'shyden-labs/other');
    const moved = { cookie: theirs.cookie.replace(cookieName('shyden-labs/other'), cookieName(REPO)) };
    expect((await handle(call('GET', `/me?repo=${REPO}`, moved), ENV, ask)).status).toBe(401);
  });

  it('is signed out once the account no longer owns the copy', async () => {
    const { ask } = gitHub({ [`GET https://api.github.com/repos/${REPO}`]: () => Response.json({ permissions: { admin: false } }) });
    const answer = await handle(call('GET', `/me?repo=${REPO}`, await signedIn()), ENV, ask);
    expect(answer.status).toBe(401);
    expect(await answer.json()).toEqual({ error: 'signed_out' });
  });

  it('is signed out once GitHub refuses the key', async () => {
    const { ask } = gitHub({ 'GET https://api.github.com/user': () => Response.json({ message: 'Bad credentials' }, { status: 401 }) });
    expect((await handle(call('GET', `/me?repo=${REPO}`, await signedIn()), ENV, ask)).status).toBe(401);
  });

  it('says unreachable, keeping the cookie, when GitHub cannot be reached', async () => {
    const { ask: reach } = gitHub();
    const ask = (input: RequestInfo | URL, init?: RequestInit) =>
      new Request(input, init).url === 'https://api.github.com/user' ? unreachable() : reach(input, init);
    const answer = await handle(call('GET', `/me?repo=${REPO}`, await signedIn()), ENV, ask);
    expect(answer.status).toBe(502);
    expect(await answer.json()).toEqual({ error: 'unreachable' });
    expect(answer.headers.get('set-cookie')).toBeNull();
  });

  it('says unreachable when GitHub fails to answer who it is', async () => {
    const { ask } = gitHub({ 'GET https://api.github.com/user': () => new Response('down', { status: 503 }) });
    const answer = await handle(call('GET', `/me?repo=${REPO}`, await signedIn()), ENV, ask);
    expect(answer.status).toBe(502);
    expect(answer.headers.get('set-cookie')).toBeNull();
  });

  it('is signed out when the copy cannot be read with the key', async () => {
    const { ask } = gitHub({ [`GET https://api.github.com/repos/${REPO}`]: () => new Response(null, { status: 404 }) });
    expect((await handle(call('GET', `/me?repo=${REPO}`, await signedIn()), ENV, ask)).status).toBe(401);
  });

  it('fails loudly, never as signed out or unreachable, when GitHub answers what it never does', async () => {
    const { ask } = gitHub({ 'GET https://api.github.com/user': () => new Response('not json') });
    await expect(handle(call('GET', `/me?repo=${REPO}`, await signedIn()), ENV, ask)).rejects.toThrow(SyntaxError);
  });

  it('refuses another page, and the page without its header', async () => {
    const { ask, seen } = gitHub();
    const cookie = await signedIn();
    expect((await handle(call('GET', `/me?repo=${REPO}`, { ...cookie, origin: 'https://evil.test' }), ENV, ask)).status).toBe(403);
    const bare = at(`/me?repo=${REPO}`, { headers: { origin: PAGE, ...cookie } });
    expect((await handle(bare, ENV, ask)).status).toBe(403);
    expect(seen.some((s) => s.url === 'https://api.github.com/user')).toBe(false);
  });
});

describe('/file', () => {
  it("reads a file from the copy's results branch with the cookie's key", async () => {
    const { ask, seen } = gitHub({ [`GET ${FILE}?ref=results`]: () => Response.json({ sha: 's1', content: 'aGk=\n' }) });
    const answer = await handle(call('GET', `/file?repo=${REPO}&name=photo.jpg`, await signedIn()), ENV, ask);
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ content: 'aGk=' });
    expect(seen.find((s) => s.url === `${FILE}?ref=results`)?.headers.get('authorization')).toBe('Bearer ghu_user');
  });

  it('says 404 for a file not saved yet', async () => {
    const { ask } = gitHub();
    expect((await handle(call('GET', `/file?repo=${REPO}&name=photo.jpg`, await signedIn()), ENV, ask)).status).toBe(404);
  });

  it("saves to the results branch over the file GitHub has, with today's message", async () => {
    const { ask, seen } = gitHub({
      [`GET ${FILE}?ref=results`]: () => Response.json({ sha: 's1', content: 'b2xk' }),
      [`PUT ${FILE}`]: () => Response.json({}, { status: 200 }),
    });
    const answer = await handle(call('PUT', `/file?repo=${REPO}&name=photo.jpg`, await signedIn(), { content: 'aGk=' }), ENV, ask);
    expect(answer.status).toBe(204);
    const saved = seen.find((s) => s.method === 'PUT');
    expect(saved?.headers.get('authorization')).toBe('Bearer ghu_user');
    expect(JSON.parse(saved?.body ?? '')).toEqual({
      message: 'Save photo.jpg from the page',
      content: 'aGk=',
      branch: 'results',
      sha: 's1',
    });
  });

  it('saves a new file with no sha', async () => {
    const { ask, seen } = gitHub({ [`PUT ${FILE}`]: () => Response.json({}, { status: 201 }) });
    const answer = await handle(call('PUT', `/file?repo=${REPO}&name=photo.jpg`, await signedIn(), { content: 'aGk=' }), ENV, ask);
    expect(answer.status).toBe(204);
    expect(JSON.parse(seen.find((s) => s.method === 'PUT')?.body ?? '')).not.toHaveProperty('sha');
  });

  it('says so when nothing has been published yet', async () => {
    const { ask } = gitHub({ [`PUT ${FILE}`]: () => Response.json({ message: 'Not Found' }, { status: 404 }) });
    const answer = await handle(call('PUT', `/file?repo=${REPO}&name=photo.jpg`, await signedIn(), { content: 'aGk=' }), ENV, ask);
    expect(answer.status).toBe(404);
    expect(await answer.json()).toEqual({ error: 'nothing has been published yet.' });
  });

  it('refuses a save with no content', async () => {
    const { ask, seen } = gitHub();
    expect((await handle(call('PUT', `/file?repo=${REPO}&name=photo.jpg`, await signedIn(), {}), ENV, ask)).status).toBe(400);
    expect(seen.some((s) => s.method === 'PUT')).toBe(false);
  });

  it.each(['index.html', '../photo.jpg', 'photo.jpg/../x', '', 'Photo.jpg'])('refuses the name %j, asking GitHub nothing', async (name) => {
    const { ask, seen } = gitHub();
    const asked = await handle(call('GET', `/file?repo=${REPO}&name=${encodeURIComponent(name)}`, await signedIn()), ENV, ask);
    expect(asked.status).toBe(400);
    expect(seen.some((s) => s.url.includes('/contents/'))).toBe(false);
  });

  it.each(['photo.jpg', 'badge.txt', 'seen.json'])('allows %s', async (name) => {
    const { ask, seen } = gitHub();
    expect((await handle(call('GET', `/file?repo=${REPO}&name=${name}`, await signedIn()), ENV, ask)).status).toBe(404);
    expect(seen.some((s) => s.url === `https://api.github.com/repos/${REPO}/contents/${name}?ref=results`)).toBe(true);
  });

  it('with no cookie, is signed out', async () => {
    const { ask } = gitHub();
    expect((await handle(call('GET', `/file?repo=${REPO}&name=photo.jpg`), ENV, ask)).status).toBe(401);
  });

  it('refuses a call that names no file', async () => {
    const { ask } = gitHub();
    expect((await handle(call('GET', `/file?repo=${REPO}`, await signedIn()), ENV, ask)).status).toBe(400);
  });

  it("passes on GitHub's failure to read", async () => {
    const { ask } = gitHub({ [`GET ${FILE}?ref=results`]: () => new Response(null, { status: 500 }) });
    const answer = await handle(call('GET', `/file?repo=${REPO}&name=photo.jpg`, await signedIn()), ENV, ask);
    expect(answer.status).toBe(502);
    expect(await answer.json()).toEqual({ error: 'GitHub answered 500.' });
  });

  it('is signed out when GitHub refuses the save', async () => {
    const { ask } = gitHub({ [`PUT ${FILE}`]: () => new Response(null, { status: 403 }) });
    const answer = await handle(call('PUT', `/file?repo=${REPO}&name=photo.jpg`, await signedIn(), { content: 'aGk=' }), ENV, ask);
    expect(answer.status).toBe(401);
  });

  it("passes on GitHub's failure to save", async () => {
    const { ask } = gitHub({ [`PUT ${FILE}`]: () => new Response(null, { status: 500 }) });
    const answer = await handle(call('PUT', `/file?repo=${REPO}&name=photo.jpg`, await signedIn(), { content: 'aGk=' }), ENV, ask);
    expect(answer.status).toBe(502);
    expect(await answer.json()).toEqual({ error: 'GitHub answered 500.' });
  });

  it('is signed out when GitHub refuses the key', async () => {
    const { ask } = gitHub({ [`GET ${FILE}?ref=results`]: () => Response.json({ message: 'Bad credentials' }, { status: 401 }) });
    expect((await handle(call('GET', `/file?repo=${REPO}&name=photo.jpg`, await signedIn()), ENV, ask)).status).toBe(401);
  });

  it('says unreachable when GitHub cannot be reached', async () => {
    const answer = await handle(call('GET', `/file?repo=${REPO}&name=photo.jpg`, await signedIn()), ENV, async (input, init) =>
      new Request(input, init).url.includes('/contents/') ? unreachable() : gitHub().ask(input, init),
    );
    expect(answer.status).toBe(502);
  });
});

describe('renewing the key', () => {
  const nearlyDone: Keys = { ...KEYS, accessExpires: Date.now() + 30_000 };
  const renewed = () =>
    Response.json({ access_token: 'ghu_new', expires_in: 28_800, refresh_token: 'ghr_new', refresh_token_expires_in: 15_897_600 });

  it('renews a key with under a minute left, once, before the call, and sends the new keys sealed', async () => {
    const { ask, seen } = gitHub({ 'POST https://github.com/login/oauth/access_token': renewed });
    const answer = await handle(call('GET', `/me?repo=${REPO}`, await signedIn(nearlyDone)), withRenewals(SETTINGS, ask), ask);
    expect(answer.status).toBe(200);
    const swaps = seen.filter((s) => s.url === 'https://github.com/login/oauth/access_token');
    expect(swaps).toHaveLength(1);
    expect(Object.fromEntries(new URLSearchParams(swaps[0]?.body))).toEqual({
      client_id: 'Iv1.app',
      client_secret: 'the-secret',
      grant_type: 'refresh_token',
      refresh_token: 'ghr_user',
    });
    expect(seen.find((s) => s.url === 'https://api.github.com/user')?.headers.get('authorization')).toBe('Bearer ghu_new');
    expect(await cookieIn(answer)).toMatchObject({ access: 'ghu_new', refresh: 'ghr_new' });
    expect((answer.headers.get('set-cookie') ?? '').split('; ')).toContain('Max-Age=15897600');
  });

  it('renews before a save too', async () => {
    const { ask, seen } = gitHub({
      'POST https://github.com/login/oauth/access_token': renewed,
      [`PUT ${FILE}`]: () => Response.json({}, { status: 201 }),
    });
    const answer = await handle(
      call('PUT', `/file?repo=${REPO}&name=photo.jpg`, await signedIn(nearlyDone), { content: 'aGk=' }),
      withRenewals(SETTINGS, ask),
      ask,
    );
    expect(answer.status).toBe(204);
    expect(seen.find((s) => s.method === 'PUT')?.headers.get('authorization')).toBe('Bearer ghu_new');
    expect(await cookieIn(answer)).toMatchObject({ access: 'ghu_new' });
  });

  it('signs out, clearing the cookie, when GitHub refuses the refresh token', async () => {
    const { ask } = gitHub({ 'POST https://github.com/login/oauth/access_token': () => Response.json({ error: 'bad_refresh_token' }) });
    const answer = await handle(call('GET', `/me?repo=${REPO}`, await signedIn(nearlyDone)), withRenewals(SETTINGS, ask), ask);
    expect(answer.status).toBe(401);
    expect(await answer.json()).toEqual({ error: 'signed_out' });
    expect((answer.headers.get('set-cookie') ?? '').split('; ')).toContain('Max-Age=0');
  });

  it('says unreachable, keeping the cookie, when GitHub cannot be reached to renew', async () => {
    const { ask: reach } = gitHub();
    const ask = (input: RequestInfo | URL, init?: RequestInit) =>
      new Request(input, init).url === 'https://github.com/login/oauth/access_token' ? unreachable() : reach(input, init);
    const answer = await handle(call('GET', `/me?repo=${REPO}`, await signedIn(nearlyDone)), withRenewals(SETTINGS, ask), ask);
    expect(answer.status).toBe(502);
    expect(answer.headers.get('set-cookie')).toBeNull();
  });

  it('signs out when GitHub renews with an answer that is not JSON', async () => {
    const { ask } = gitHub({ 'POST https://github.com/login/oauth/access_token': () => new Response('<html>') });
    const answer = await handle(call('GET', `/me?repo=${REPO}`, await signedIn(nearlyDone)), withRenewals(SETTINGS, ask), ask);
    expect(answer.status).toBe(401);
    expect((answer.headers.get('set-cookie') ?? '').split('; ')).toContain('Max-Age=0');
  });

  it('says unreachable, keeping the cookie, when GitHub fails to renew', async () => {
    const { ask } = gitHub({ 'POST https://github.com/login/oauth/access_token': () => new Response('down', { status: 503 }) });
    const answer = await handle(call('GET', `/me?repo=${REPO}`, await signedIn(nearlyDone)), withRenewals(SETTINGS, ask), ask);
    expect(answer.status).toBe(502);
    expect(answer.headers.get('set-cookie')).toBeNull();
  });

  it('is signed out once the refresh token has run out, asking GitHub nothing', async () => {
    const { ask, seen } = gitHub();
    const spent = { ...nearlyDone, refreshExpires: Date.now() - 1 };
    const answer = await handle(call('GET', `/me?repo=${REPO}`, await signedIn(spent)), withRenewals(SETTINGS, ask), ask);
    expect(answer.status).toBe(401);
    expect(seen.some((s) => s.url.includes('oauth/access_token'))).toBe(false);
  });
});

describe('preflight and the rest', () => {
  it("lets only the copy's page call, with credentials and its header", async () => {
    const { ask } = gitHub();
    const asking = (origin: string) =>
      handle(at(`/token?repo=${REPO}`, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST' } }), ENV, ask);
    const ours = await asking(PAGE);
    expect(ours.status).toBe(204);
    expect(ours.headers.get('access-control-allow-origin')).toBe(PAGE);
    expect(ours.headers.get('access-control-allow-methods')).toBe('GET, POST, PUT');
    expect(ours.headers.get('access-control-allow-headers')).toBe('Content-Type, X-Hands-On');
    expect(ours.headers.get('access-control-allow-credentials')).toBe('true');
    // The browser reuses the answer for two hours, Chrome's most, instead of asking before every call (shyden-labs/hands-on#230).
    expect(ours.headers.get('access-control-max-age')).toBe('7200');
    expect((await asking('https://evil.test')).headers.get('access-control-allow-origin')).toBeNull();
  });

  it('answers as a Worker, through its default export', async () => {
    const waitUntil = vi.fn();
    expect((await worker.fetch(at('/'), ENV, { waitUntil })).status).toBe(404);
  });

  // The check after a KV answer must outlive the answer, which only Cloudflare's waitUntil allows (shyden-labs/hands-on#230).
  it("hands the check after a KV answer to Cloudflare's waitUntil", async () => {
    stored.set(`page:${REPO}`, `${PAGE}/`);
    const waitUntil = vi.fn();
    const preflight = at(`/token?repo=${REPO}`, {
      method: 'OPTIONS',
      headers: { origin: PAGE, 'access-control-request-method': 'POST' },
    });
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    expect((await worker.fetch(preflight, ENV, { waitUntil })).status).toBe(204);
    expect(waitUntil).toHaveBeenCalledTimes(1);
    await waitUntil.mock.calls[0]?.[0];
    expect(deletes).toEqual([]);
    vi.restoreAllMocks();
  });

  it('knows no other address', async () => {
    const { ask } = gitHub();
    expect((await handle(at('/'), ENV, ask)).status).toBe(404);
  });

  it('never gives the secrets away', async () => {
    const { ask } = gitHub();
    for (const request of [callback(`s1.${REPO}`), post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }), at('/nowhere')]) {
      const answer = await handle(request, ENV, ask);
      const said = `${[...answer.headers].join()} ${await answer.text()}`;
      expect(said).not.toContain('the-secret');
      expect(said).not.toContain(COOKIE_KEY);
      expect(said).not.toContain('ghr_');
    }
  });
});

// Every call from the page asked GitHub three times for its address first, about 1.3 s each on DEV, so a signed-in load
// took 10 s (measured 2026-12-14, shyden-labs/hands-on#230). The address is kept for five minutes.
describe('the page address, kept a while', () => {
  const preflight = (repo = REPO) =>
    at(`/token?repo=${repo}`, { method: 'OPTIONS', headers: { origin: PAGE, 'access-control-request-method': 'POST' } });
  const asked = (seen: Seen[]) => seen.filter((s) => s.url === `https://api.github.com/repos/${REPO}/pages`).length;
  afterEach(() => vi.useRealTimers());

  it('asks GitHub for it once for many calls from the page', async () => {
    const { ask, seen } = gitHub();
    expect((await handle(preflight(), ENV, ask)).status).toBe(204);
    expect((await handle(post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }), ENV, ask)).status).toBe(200);
    expect((await handle(post(`/revoke?repo=${REPO}`, { token: 'ghu_user' }), ENV, ask)).status).toBe(204);
    expect(asked(seen)).toBe(1);
  });

  it('waits on GitHub again only once a day has passed, the memory lasting five minutes and KV a day', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-14T06:00:00Z'), toFake: ['Date'] });
    const { ask, seen } = gitHub();
    const reads = vi.spyOn(PAGES, 'get');
    const later: Promise<unknown>[] = [];
    const background = (work: Promise<unknown>) => void later.push(work);
    await handle(preflight(), ENV, ask, background);
    vi.setSystemTime(new Date('2026-12-14T06:04:59Z'));
    await handle(preflight(), ENV, ask, background);
    expect(reads).toHaveBeenCalledTimes(1);
    expect(asked(seen)).toBe(1);
    // Past five minutes the address comes from KV, and GitHub is asked only after the answer, to check it.
    vi.setSystemTime(new Date('2026-12-14T06:05:01Z'));
    expect((await handle(preflight(), ENV, ask, background)).status).toBe(204);
    expect(reads).toHaveBeenCalledTimes(2);
    expect(later).toHaveLength(1);
    await Promise.all(later.splice(0));
    expect(asked(seen)).toBe(2);
    // Past a day KV has nothing, so the answer waits on GitHub.
    vi.setSystemTime(new Date('2026-12-15T06:05:02Z'));
    expect((await handle(preflight(), ENV, ask, background)).status).toBe(204);
    expect(later).toHaveLength(0);
    expect(asked(seen)).toBe(3);
    reads.mockRestore();
  });

  it('never keeps a page GitHub would not give', async () => {
    const { ask, seen } = gitHub({ [`GET https://api.github.com/repos/${REPO}/pages`]: () => new Response(null, { status: 404 }) });
    expect((await handle(preflight(), ENV, ask)).status).toBe(403);
    expect((await handle(preflight(), ENV, ask)).status).toBe(403);
    expect(asked(seen)).toBe(2);
  });

  it("keeps each copy's address apart", async () => {
    const { ask } = gitHub();
    expect((await handle(preflight(), ENV, ask)).status).toBe(204);
    expect((await handle(preflight('someone/else'), ENV, ask)).status).toBe(403);
  });
});

// A fresh Worker instance remembers nothing, so the first load after ~20 idle minutes still asked GitHub three times
// first: Sign out showed after 4.5 s (measured 2026-12-16, shyden-labs/hands-on#230). Every instance shares Workers KV
// (Shyden's choice, 2026-12-16), so the address GitHub gave is kept there for a day (his choice too: a page address
// almost never changes, and five minutes was gone after any idle spell).
describe('the page address, shared by every Worker instance', () => {
  const preflight = (repo = REPO) =>
    at(`/token?repo=${repo}`, { method: 'OPTIONS', headers: { origin: PAGE, 'access-control-request-method': 'POST' } });
  const toGitHub = (seen: Seen[]) => seen.filter((s) => s.url.startsWith('https://api.github.com/')).length;

  /** Work the Worker leaves running after it answers (Cloudflare's waitUntil), stood in. */
  const later: Promise<unknown>[] = [];
  const background = (work: Promise<unknown>) => void later.push(work);
  const finished = async () => {
    await Promise.all(later.splice(0));
  };

  it('answers from KV on a fresh instance after an idle spell, without waiting for GitHub', async () => {
    stored.set(`page:${REPO}`, `${PAGE}/`);
    const never = () => new Promise<Response>(() => undefined);
    expect((await handle(preflight(), ENV, never, background)).status).toBe(204);
    expect(later).toHaveLength(1);
    later.length = 0;
  });

  // Stale-while-revalidate (RFC 5861): an address from KV is checked with GitHub after the answer, so a page that moved
  // (its old custom domain perhaps taken by someone else) is trusted for one call at most, not for the rest of the day.
  it('checks an address from KV with GitHub afterwards, writing nothing when it still holds', async () => {
    stored.set(`page:${REPO}`, `${PAGE}/`);
    const { ask, seen } = gitHub();
    expect((await handle(preflight(), ENV, ask, background)).status).toBe(204);
    await finished();
    expect(toGitHub(seen)).toBe(3);
    expect(puts).toEqual([]);
    expect(deletes).toEqual([]);
  });

  it('forgets an address from KV that GitHub no longer gives, in KV and in memory', async () => {
    stored.set(`page:${REPO}`, `${PAGE}/`);
    const { ask } = gitHub({ [`GET https://api.github.com/repos/${REPO}/pages`]: () => new Response(null, { status: 404 }) });
    await handle(preflight(), ENV, ask, background);
    await finished();
    expect(deletes).toEqual([`page:${REPO}`]);
    expect((await handle(preflight(), ENV, ask, background)).status).toBe(403);
  });

  it('replaces an address from KV when GitHub gives another, in KV and in memory', async () => {
    stored.set(`page:${REPO}`, 'https://old.example/');
    const { ask } = gitHub();
    const fromOld = at(`/token?repo=${REPO}`, {
      method: 'OPTIONS',
      headers: { origin: 'https://old.example', 'access-control-request-method': 'POST' },
    });
    expect((await handle(fromOld, ENV, ask, background)).status).toBe(204);
    await finished();
    expect(puts).toEqual([{ key: `page:${REPO}`, value: `${PAGE}/`, options: { expirationTtl: 86_400 } }]);
    expect((await handle(fromOld, ENV, ask, background)).status).toBe(403);
    expect((await handle(preflight(), ENV, ask, background)).status).toBe(204);
  });

  it('keeps the address from KV when GitHub cannot be reached for the check', async () => {
    stored.set(`page:${REPO}`, `${PAGE}/`);
    const down = () => Promise.reject(new TypeError('fetch failed'));
    await handle(preflight(), ENV, down, background);
    await finished();
    expect(deletes).toEqual([]);
    expect((await handle(preflight(), ENV, down, background)).status).toBe(204);
  });

  it('puts the address GitHub gave in KV for a day', async () => {
    const { ask } = gitHub();
    expect((await handle(preflight(), ENV, ask)).status).toBe(204);
    expect(puts).toEqual([{ key: `page:${REPO}`, value: `${PAGE}/`, options: { expirationTtl: 86_400 } }]);
  });

  it('writes to KV only when KV did not have it', async () => {
    stored.set(`page:${REPO}`, `${PAGE}/`);
    const { ask } = gitHub();
    await handle(preflight(), ENV, ask);
    forgetPages();
    await handle(preflight(), ENV, ask);
    expect(puts).toEqual([]);
  });

  it('never puts a page GitHub would not give', async () => {
    const { ask } = gitHub({ [`GET https://api.github.com/repos/${REPO}/pages`]: () => new Response(null, { status: 404 }) });
    expect((await handle(preflight(), ENV, ask)).status).toBe(403);
    expect(puts).toEqual([]);
  });

  it("keeps each copy's address apart in KV", async () => {
    stored.set(`page:${REPO}`, `${PAGE}/`);
    const { ask } = gitHub();
    expect((await handle(preflight('someone/else'), ENV, ask)).status).toBe(403);
  });

  it('asks GitHub when KV cannot be read, and still answers', async () => {
    const { ask, seen } = gitHub();
    const broken = {
      ...ENV,
      PAGES: {
        get: () => Promise.reject(new Error('KV down')),
        put: () => Promise.reject(new Error('KV down')),
        delete: () => Promise.reject(new Error('KV down')),
      },
    };
    expect((await handle(preflight(), broken, ask)).status).toBe(204);
    expect(toGitHub(seen)).toBe(3);
  });

  it('ignores anything in KV that is not a web address', async () => {
    stored.set(`page:${REPO}`, 'not an address');
    const { ask } = gitHub();
    expect((await handle(preflight(), ENV, ask)).status).toBe(204);
  });
});

// A load after an idle spell still took 3.4 s on /me with the page address in KV (measured 2026-12-16,
// shyden-labs/hands-on#230): each answer says where its time went (W3C Server Timing), read in DevTools' Timing tab.
// A reload shows the kept sign-in at once and the page then asks the Worker to check it with GitHub (Shyden, 2026-12-17:
// stale-while-revalidate, RFC 5861, keeping "refresh means refresh"; shyden-labs/hands-on#230). After a night idle /me
// took 1.3 s, nearly all GitHub (measured 2026-12-17).
describe('the kept sign-in, then the check', () => {
  const asOwner = { login: 'ShydenMcM', avatar_url: 'https://avatars.test/u/1' };
  const ownerGitHub = (over: Record<string, () => Response> = {}) =>
    gitHub({ 'GET https://api.github.com/user': () => Response.json(asOwner), ...over });
  const keyHash = async (key = 'ghu_user') =>
    Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))).toString('hex');
  const entry = async (key = 'ghu_user') => `me:${REPO}:${await keyHash(key)}`;
  const askedAsOwner = (seen: Seen[]) => seen.filter((s) => s.headers.get('authorization') === 'Bearer ghu_user').length;
  const meCall = async (check = false) => call('GET', `/me?repo=${REPO}${check ? '&check=1' : ''}`, await signedIn());
  beforeEach(() => void stored.set(`page:${REPO}`, `${PAGE}/`));

  it('with nothing kept, asks GitHub, answers as checked, and keeps who it is for 8 hours by a hash of the key', async () => {
    const { ask, seen } = ownerGitHub();
    const answer = await handle(await meCall(), ENV, ask);
    expect(await answer.json()).toEqual({ ...asOwner, admin: true, kept: false });
    expect(askedAsOwner(seen)).toBe(2);
    expect(puts.filter((put) => put.key.startsWith('me:'))).toEqual([
      { key: await entry(), value: JSON.stringify(asOwner), options: { expirationTtl: 28_800 } },
    ]);
    expect(JSON.stringify(puts)).not.toContain('ghu_user');
  });

  it('with an answer kept for this key, answers with it at once, marked kept, asking GitHub nothing', async () => {
    stored.set(await entry(), JSON.stringify(asOwner));
    const { ask, seen } = ownerGitHub();
    const answer = await handle(await meCall(), ENV, ask);
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ ...asOwner, admin: true, kept: true });
    expect(askedAsOwner(seen)).toBe(0);
  });

  it('never gives one key the answer kept for another', async () => {
    stored.set(await entry('ghu_someone'), JSON.stringify(asOwner));
    const { ask, seen } = ownerGitHub();
    expect(await (await handle(await meCall(), ENV, ask)).json()).toMatchObject({ kept: false });
    expect(askedAsOwner(seen)).toBe(2);
  });

  it('asks GitHub when what is kept is not an answer', async () => {
    stored.set(await entry(), '{"login":1}');
    const { ask, seen } = ownerGitHub();
    expect(await (await handle(await meCall(), ENV, ask)).json()).toMatchObject({ kept: false });
    expect(askedAsOwner(seen)).toBe(2);
  });

  it('the check always asks GitHub, and writes nothing when the owner is unchanged', async () => {
    stored.set(await entry(), JSON.stringify(asOwner));
    const { ask, seen } = ownerGitHub();
    const answer = await handle(await meCall(true), ENV, ask);
    expect(await answer.json()).toEqual({ ...asOwner, admin: true, kept: false });
    expect(askedAsOwner(seen)).toBe(2);
    expect(puts.filter((put) => put.key.startsWith('me:'))).toEqual([]);
  });

  it('the check forgets the kept answer and signs out when GitHub refuses the key', async () => {
    stored.set(await entry(), JSON.stringify(asOwner));
    const { ask } = ownerGitHub({
      'GET https://api.github.com/user': () => Response.json({ message: 'Bad credentials' }, { status: 401 }),
    });
    const answer = await handle(await meCall(true), ENV, ask);
    expect(answer.status).toBe(401);
    expect(deletes).toContain(await entry());
  });

  it('the check forgets the kept answer and signs out once the account no longer owns the copy', async () => {
    stored.set(await entry(), JSON.stringify(asOwner));
    const { ask } = ownerGitHub({ [`GET https://api.github.com/repos/${REPO}`]: () => Response.json({ permissions: { admin: false } }) });
    expect((await handle(await meCall(true), ENV, ask)).status).toBe(401);
    expect(deletes).toContain(await entry());
    expect((await handle(await meCall(), ENV, ask)).status, 'nothing kept answers after that').toBe(401);
  });

  it('the check keeps the answer and says unreachable when GitHub cannot be reached', async () => {
    stored.set(await entry(), JSON.stringify(asOwner));
    const down = (input: RequestInfo | URL, init?: RequestInit) =>
      new Request(input, init).url.startsWith('https://api.github.com/user')
        ? Promise.reject(new TypeError('fetch failed'))
        : ownerGitHub().ask(input, init);
    const answer = await handle(await meCall(true), ENV, down);
    expect(answer.status).toBe(502);
    expect(deletes).toEqual([]);
  });

  it('asks GitHub when what is kept is not even JSON', async () => {
    stored.set(await entry(), 'not json');
    const { ask, seen } = ownerGitHub();
    expect(await (await handle(await meCall(), ENV, ask)).json()).toMatchObject({ kept: false });
    expect(askedAsOwner(seen)).toBe(2);
  });

  it('the check still signs out when KV cannot forget the kept answer', async () => {
    stored.set(await entry(), JSON.stringify(asOwner));
    const env: Env = { ...ENV, PAGES: { ...PAGES, delete: () => Promise.reject(new Error('KV down')) } };
    const { ask } = ownerGitHub({
      'GET https://api.github.com/user': () => Response.json({ message: 'Bad credentials' }, { status: 401 }),
    });
    expect((await handle(await meCall(true), env, ask)).status).toBe(401);
  });

  it('answers as before when KV cannot be read or written', async () => {
    const broken = () => Promise.reject(new Error('KV down'));
    const env: Env = {
      ...ENV,
      PAGES: { ...PAGES, get: (key: string) => (key.startsWith('me:') ? broken() : PAGES.get(key)), put: broken, delete: broken },
    };
    const { ask } = ownerGitHub();
    expect(await (await handle(await meCall(), env, ask)).json()).toEqual({ ...asOwner, admin: true, kept: false });
    expect(
      (
        await handle(
          await meCall(true),
          env,
          ownerGitHub({ 'GET https://api.github.com/user': () => Response.json({}, { status: 401 }) }).ask,
        )
      ).status,
    ).toBe(401);
  });

  // A cookie copied before signing out must stop working at once (shyden-labs/hands-on#227).
  it('signing out forgets the kept answer, so a cookie copied before it is signed out at once', async () => {
    stored.set(await entry(), JSON.stringify(asOwner));
    const refused = ownerGitHub({
      'GET https://api.github.com/user': () => Response.json({ message: 'Bad credentials' }, { status: 401 }),
    });
    const copied = await signedIn();
    expect((await handle(post(`/revoke?repo=${REPO}`, {}, PAGE, copied), ENV, refused.ask)).status).toBe(204);
    expect(deletes).toContain(await entry());
    expect((await handle(call('GET', `/me?repo=${REPO}`, copied), ENV, refused.ask)).status).toBe(401);
  });

  it('still signs out when KV cannot forget the answer', async () => {
    const env: Env = { ...ENV, PAGES: { ...PAGES, delete: () => Promise.reject(new Error('KV down')) } };
    const { ask, seen } = ownerGitHub();
    expect((await handle(post(`/revoke?repo=${REPO}`, {}, PAGE, await signedIn()), env, ask)).status).toBe(204);
    expect(seen.some((s) => s.method === 'DELETE')).toBe(true);
  });
});

describe('where the time went', () => {
  const entries = (answer: Response) => (answer.headers.get('server-timing') ?? '').split(', ').filter(Boolean);

  it('names each KV read and GitHub call with its duration', async () => {
    const { ask } = gitHub();
    const answer = await handle(call('GET', `/me?repo=${REPO}`, await signedIn()), ENV, ask);
    expect(answer.status).toBe(200);
    const named = entries(answer).map((entry) => entry.replace(/;dur=\d+$/, ''));
    expect(named).toEqual(
      expect.arrayContaining([
        'kv;desc="get"',
        'github;desc="/repos/shyden-labs/hands-on/installation"',
        'github;desc="/user"',
        'github;desc="/repos/shyden-labs/hands-on"',
      ]),
    );
    for (const entry of entries(answer)) expect(entry).toMatch(/;dur=\d+$/);
  });

  it('lets the page read it too', async () => {
    const { ask } = gitHub();
    const answer = await handle(call('GET', `/me?repo=${REPO}`, await signedIn()), ENV, ask);
    expect(answer.headers.get('timing-allow-origin')).toBe(PAGE);
  });

  // Only the copy's own page sees it, and no id GitHub keeps (security review, 2026-12-16).
  it('tells no one but the page', async () => {
    const { ask } = gitHub();
    expect((await handle(at(`/installed?repo=${REPO}`), ENV, ask)).headers.get('server-timing')).toBeNull();
    expect((await handle(callback(`s1.${REPO}`), ENV, ask)).headers.get('server-timing')).toBeNull();
    const elsewhere = await handle(call('GET', `/me?repo=${REPO}`, { ...(await signedIn()), origin: 'https://evil.test' }), ENV, ask);
    expect(elsewhere.headers.get('server-timing')).toBeNull();
  });

  it('names no number GitHub keeps', async () => {
    const { ask } = gitHub();
    const answer = await handle(post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }), ENV, ask);
    expect(answer.headers.get('server-timing')).toContain('github;desc="/app/installations/:id/access_tokens"');
    expect(answer.headers.get('server-timing')).not.toMatch(/installations\/7/);
  });

  it('gives no time to an answer that asked nothing', async () => {
    expect((await handle(at('/'), ENV, gitHub().ask)).headers.get('server-timing')).toBeNull();
  });
});

// Cloudflare's fetch refuses to run as another object's method ("Illegal invocation"): the token swap crashed on the
// real Worker with error 1101, which the page saw as "Failed to fetch" (measured 2026-12-14, shyden-labs/hands-on#185).
describe('calling fetch as Cloudflare requires', () => {
  /** The stand-in, but refusing any `this`, as the Workers runtime's fetch does. */
  const strict = (ask: ReturnType<typeof gitHub>['ask']) =>
    function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
      if (this !== undefined) throw new TypeError('Illegal invocation: function called with incorrect `this` reference.');
      return ask(input, init);
    };
  it.each([
    ['the token swap', () => post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }), 200],
    ['signing out', async () => post(`/revoke?repo=${REPO}`, {}, PAGE, await signedIn()), 204],
    ['the callback', () => callback(`s1.${REPO}`), 302],
    ['the installed question', () => at(`/installed?repo=${REPO}`), 200],
    ['who is signed in', async () => call('GET', `/me?repo=${REPO}`, await signedIn()), 200],
    ['a save', async () => call('PUT', `/file?repo=${REPO}&name=photo.jpg`, await signedIn(), { content: 'aGk=' }), 204],
  ])('works for %s', async (_, request, status) => {
    const answer = await handle(await request(), ENV, strict(gitHub().ask));
    expect(answer.status).toBe(status);
  });
});

// What the browser sent, for the page's sign-in check (shyden-labs/hands-on#338): Mac Safari lost the sign-in after a
// quit, and the terminal cannot read Safari's stores, so the page shows whether its cookie still reaches the Worker.
describe('/cookie', () => {
  it('with no cookie, says none came', async () => {
    const answer = await handle(call('GET', `/cookie?repo=${REPO}`), ENV, gitHub().ask);
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ cookie: 'none' });
    expect(answer.headers.get('access-control-allow-credentials')).toBe('true');
  });

  it('with a cookie it cannot open, says so', async () => {
    const theirs = await signedIn(KEYS, 'shyden-labs/other');
    const moved = { cookie: theirs.cookie.replace(cookieName('shyden-labs/other'), cookieName(REPO)) };
    const answer = await handle(call('GET', `/cookie?repo=${REPO}`, moved), ENV, gitHub().ask);
    expect(await answer.json()).toEqual({ cookie: 'unreadable' });
  });

  it('with the cookie, gives the time its sign-in ends, asking GitHub nothing with its key and setting no cookie', async () => {
    const { ask, seen } = gitHub();
    const answer = await handle(call('GET', `/cookie?repo=${REPO}`, await signedIn()), ENV, ask);
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ cookie: 'kept', ends: KEYS.refreshExpires });
    expect(seen.some((s) => s.headers.get('authorization') === 'Bearer ghu_user')).toBe(false);
    expect(answer.headers.get('set-cookie')).toBeNull();
  });

  it('answers only the copy’s own page', async () => {
    const answer = await handle(call('GET', `/cookie?repo=${REPO}`, { origin: 'https://evil.test' }), ENV, gitHub().ask);
    expect(answer.status).toBe(403);
  });

  it('lets the page ask, with its header, from its own origin', async () => {
    const answer = await handle(at(`/cookie?repo=${REPO}`, { method: 'OPTIONS', headers: { origin: PAGE } }), ENV, gitHub().ask);
    expect(answer.status).toBe(204);
    expect(answer.headers.get('access-control-allow-origin')).toBe(PAGE);
  });
});
