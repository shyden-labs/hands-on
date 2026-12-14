import { generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, { forgetPages, handle, type Env } from '../../workers/sign-in/sign-in.ts';

/**
 * The sign-in Worker (shyden-labs/hands-on#185; plan docs/superpowers/plans/2026-12-13-sign-in-with-github.md,
 * Task 1): it swaps a GitHub code for a token for a copy's own page, and sends a browser back only to that page.
 */

const KEY = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
const ENV: Env = { CLIENT_ID: 'Iv1.app', CLIENT_SECRET: 'the-secret', APP_ID: '42', APP_KEY: KEY };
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
    'POST https://github.com/login/oauth/access_token': () => Response.json({ access_token: 'ghu_user' }),
    'DELETE https://api.github.com/applications/Iv1.app/token': () => new Response(null, { status: 204 }),
    [`GET https://api.github.com/repos/${REPO}`]: () => Response.json({ permissions: { admin: true, push: true } }),
    'GET https://api.github.com/user': () => Response.json({ login: 'ShydenMcM' }),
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
const post = (path: string, body: unknown, origin = PAGE) =>
  at(path, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const callback = (state: string) => at(`/callback?code=c1&state=${encodeURIComponent(state)}`);

// Each test starts with no page address kept (shyden-labs/hands-on#230).
beforeEach(() => {
  forgetPages();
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
  it('swaps the code and verifier, adding the secret, and gives the token to the page', async () => {
    const { ask, seen } = gitHub();
    const answer = await handle(post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }), ENV, ask);
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ token: 'ghu_user' });
    expect(answer.headers.get('access-control-allow-origin')).toBe(PAGE);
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

  it("passes on GitHub's refusal", async () => {
    const { ask } = gitHub({ 'POST https://github.com/login/oauth/access_token': () => Response.json({ error: 'bad_verification_code' }) });
    const answer = await handle(post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }), ENV, ask);
    expect(answer.status).toBe(401);
    expect(await answer.json()).toEqual({ error: 'bad_verification_code' });
  });

  it('refuses a body that is not the code and verifier', async () => {
    const { ask } = gitHub();
    expect((await handle(post(`/token?repo=${REPO}`, { code: 'c1' }), ENV, ask)).status).toBe(400);
  });

  it('refuses a body that is not JSON', async () => {
    const { ask } = gitHub();
    const request = at(`/token?repo=${REPO}`, { method: 'POST', headers: { origin: PAGE }, body: 'not json' });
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
  it('refuses a body with no token', async () => {
    const { ask, seen } = gitHub();
    expect((await handle(post(`/revoke?repo=${REPO}`, {}), ENV, ask)).status).toBe(400);
    expect(seen.some((s) => s.method === 'DELETE')).toBe(false);
  });

  it('asks GitHub, as the app, to forget the token', async () => {
    const { ask, seen } = gitHub();
    const answer = await handle(post(`/revoke?repo=${REPO}`, { token: 'ghu_user' }), ENV, ask);
    expect(answer.status).toBe(204);
    const revoke = seen.find((s) => s.method === 'DELETE');
    expect(revoke?.headers.get('authorization')).toBe(`Basic ${btoa('Iv1.app:the-secret')}`);
    expect(JSON.parse(revoke?.body ?? '')).toEqual({ access_token: 'ghu_user' });
  });

  it('refuses another page', async () => {
    const { ask } = gitHub();
    expect((await handle(post(`/revoke?repo=${REPO}`, { token: 'ghu_user' }, 'https://evil.test'), ENV, ask)).status).toBe(403);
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

describe('preflight and the rest', () => {
  it("lets only the copy's page post", async () => {
    const { ask } = gitHub();
    const asking = (origin: string) =>
      handle(at(`/token?repo=${REPO}`, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST' } }), ENV, ask);
    const ours = await asking(PAGE);
    expect(ours.status).toBe(204);
    expect(ours.headers.get('access-control-allow-origin')).toBe(PAGE);
    expect(ours.headers.get('access-control-allow-methods')).toBe('POST');
    expect(ours.headers.get('access-control-allow-headers')).toBe('Content-Type');
    // The browser reuses the answer for two hours, Chrome's most, instead of asking before every call (shyden-labs/hands-on#230).
    expect(ours.headers.get('access-control-max-age')).toBe('7200');
    expect((await asking('https://evil.test')).headers.get('access-control-allow-origin')).toBeNull();
  });

  it('answers as a Worker, through its default export', async () => {
    expect((await worker.fetch(at('/'), ENV)).status).toBe(404);
  });

  it('knows no other address', async () => {
    const { ask } = gitHub();
    expect((await handle(at('/'), ENV, ask)).status).toBe(404);
  });

  it('never gives the secret away', async () => {
    const { ask } = gitHub();
    for (const request of [callback(`s1.${REPO}`), post(`/token?repo=${REPO}`, { code: 'c1', verifier: 'v1' }), at('/nowhere')]) {
      const answer = await handle(request, ENV, ask);
      expect(`${[...answer.headers].join()} ${await answer.text()}`).not.toContain('the-secret');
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

  it('asks again once five minutes have passed, and not before', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-14T06:00:00Z'), toFake: ['Date'] });
    const { ask, seen } = gitHub();
    await handle(preflight(), ENV, ask);
    vi.setSystemTime(new Date('2026-12-14T06:04:59Z'));
    await handle(preflight(), ENV, ask);
    expect(asked(seen)).toBe(1);
    vi.setSystemTime(new Date('2026-12-14T06:05:01Z'));
    expect((await handle(preflight(), ENV, ask)).status).toBe(204);
    expect(asked(seen)).toBe(2);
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
    ['signing out', () => post(`/revoke?repo=${REPO}`, { token: 'ghu_user' }), 204],
    ['the callback', () => callback(`s1.${REPO}`), 302],
    ['the installed question', () => at(`/installed?repo=${REPO}`), 200],
  ])('works for %s', async (_, request, status) => {
    const answer = await handle(request(), ENV, strict(gitHub().ask));
    expect(answer.status).toBe(status);
  });
});
