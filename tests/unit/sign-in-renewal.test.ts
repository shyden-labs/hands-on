import { generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cookieName, open, seal, type Keys } from '../../workers/sign-in/cookie.ts';
import { forgetPages, handle, type Env } from '../../workers/sign-in/sign-in.ts';
import { durableObjects } from '../durable-objects.ts';

/**
 * A renewal whose answer is lost (shyden-labs/hands-on#283). GitHub's refresh tokens work once ("Refreshing user access
 * tokens"), so when a page load is cut off while its key is renewed, the browser still holds the spent token. The Worker
 * keeps the renewed, sealed cookie for a 30 second grace period (Okta's default, "Rotate refresh tokens") in a Durable
 * Object named by a hash of the spent token.
 */

const REPO = 'shyden-labs/hands-on';
const PAGE = 'https://progress.shyden.co.uk';
const SWAP = 'https://github.com/login/oauth/access_token';
const COOKIE_KEY = Buffer.alloc(32, 5).toString('base64');
const APP_KEY = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });

/** GitHub, stood in: each refresh token works once, as the real one's do. */
function gitHub(over: { swap?: () => Promise<Response | undefined> | Response | undefined } = {}) {
  const spent = new Set<string>();
  let swaps = 0;
  const revoked: string[] = [];
  const ask = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    const { pathname } = new URL(request.url);
    if (request.url === SWAP) {
      swaps += 1;
      const refresh = new URLSearchParams(await request.text()).get('refresh_token') ?? '';
      const instead = await over.swap?.();
      if (instead) return instead;
      if (spent.has(refresh)) return Response.json({ error: 'bad_refresh_token' });
      spent.add(refresh);
      const more = { expires_in: 28_800, refresh_token_expires_in: 15_897_600 };
      return Response.json({ access_token: `ghu_new${swaps}`, refresh_token: `ghr_new${swaps}`, ...more });
    }
    if (request.method === 'DELETE') {
      revoked.push(((await request.json()) as { access_token: string }).access_token);
      return new Response(null, { status: 204 });
    }
    if (pathname.endsWith('/installation')) return Response.json({ id: 7 });
    if (pathname.endsWith('/access_tokens')) return Response.json({ token: 'ghs_app' }, { status: 201 });
    if (pathname.endsWith('/pages')) return Response.json({ html_url: `${PAGE}/` });
    if (pathname === '/user') return Response.json({ login: 'ShydenMcM', avatar_url: 'https://avatars.test/1' });
    return Response.json({ permissions: { admin: true } });
  };
  return { ask, swaps: () => swaps, revoked };
}

function worker(over: Parameters<typeof gitHub>[0] & { object?: () => Promise<Response> } = {}) {
  const github = gitHub(over);
  const { objects, namespace } = durableObjects(() => env, github.ask);
  const forgotten: string[] = [];
  const PAGES = {
    get: () => Promise.resolve(null),
    put: () => Promise.resolve(),
    delete: (key: string) => Promise.resolve(void forgotten.push(key)),
  };
  const { object } = over;
  const RENEWALS = object ? { ...namespace, get: () => ({ fetch: object }) } : namespace;
  const env: Env = { CLIENT_ID: 'Iv1.app', CLIENT_SECRET: 's', APP_ID: '42', APP_KEY, COOKIE_KEY, PAGES, RENEWALS };
  const later: Promise<unknown>[] = [];
  const call = (path: string, method: string) => (cookie: string) =>
    handle(
      new Request(`https://sign-in.test${path}?repo=${REPO}`, { method, headers: { origin: PAGE, 'x-hands-on': '1', cookie } }),
      env,
      github.ask,
      (work) => void later.push(work),
    );
  const [me, signOut] = [call('/me', 'GET'), call('/revoke', 'POST')];
  return { me, signOut, objects, later, forgotten, swaps: github.swaps, revoked: github.revoked };
}

/** The cookie of an owner whose key has 30 seconds left, so the next call renews it. */
async function nearlyDone(): Promise<string> {
  const now = Date.now();
  const keys: Keys = { access: 'ghu_old', accessExpires: now + 30_000, refresh: 'ghr_old', refreshExpires: now + 86_400_000 };
  return `${cookieName(REPO)}=${await seal(keys, REPO, COOKIE_KEY)}`;
}
/** The keys in the cookie an answer sets. */
const given = async (answer: Response) =>
  open((answer.headers.get('set-cookie') ?? '').split(';')[0]?.slice(`${cookieName(REPO)}=`.length) ?? '', REPO, COOKIE_KEY);

/** One Durable Object, asked directly; GitHub must not be asked, so a renewal that tries answers 502. */
async function objectAlone() {
  const env = { COOKIE_KEY } as Env;
  const { objects, namespace } = durableObjects(
    () => env,
    () => Promise.reject(new Error('GitHub is not asked')),
  );
  const object = namespace.get('any');
  const cookie = await nearlyDone();
  const post = JSON.stringify({ repo: REPO, sealed: cookie.slice(cookie.indexOf('=') + 1) });
  const made = () => {
    const there = objects.get('any');
    if (!there) throw new Error('The object was never asked.');
    return there;
  };
  return { object, post, made, signOut: () => object.fetch('https://renewal/', { method: 'DELETE' }) };
}

describe('a renewal whose answer is lost', () => {
  beforeEach(() => {
    forgetPages();
    vi.useFakeTimers({ toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is given again to the next call with the spent cookie, which stays signed in', async () => {
    const { me, swaps } = worker();
    const cookie = await nearlyDone();
    await me(cookie);
    const again = await me(cookie);
    expect(again.status).toBe(200);
    expect(await given(again)).toMatchObject({ access: 'ghu_new1', refresh: 'ghr_new1' });
    expect(swaps(), 'the spent token is not sent to GitHub twice').toBe(1);
  });

  it('is shared by calls that arrive while it is under way', async () => {
    const { me, swaps } = worker();
    const cookie = await nearlyDone();
    const both = await Promise.all([me(cookie), me(cookie)]);
    expect(both.map((answer) => answer.status)).toEqual([200, 200]);
    for (const answer of both) expect(await given(answer)).toMatchObject({ access: 'ghu_new1' });
    expect(swaps()).toBe(1);
  });

  it('is still given 29 seconds later', async () => {
    const { me } = worker();
    const cookie = await nearlyDone();
    await me(cookie);
    vi.setSystemTime(Date.now() + 29_000);
    expect((await me(cookie)).status).toBe(200);
  });

  it('is refused after 30 seconds, even when the alarm that deletes it is late', async () => {
    const { me } = worker();
    const cookie = await nearlyDone();
    await me(cookie);
    vi.setSystemTime(Date.now() + 30_000);
    const late = await me(cookie);
    expect(late.status).toBe(401);
    expect(late.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('is deleted by an alarm after 30 seconds', async () => {
    const { me, objects } = worker();
    const began = Date.now();
    await me(await nearlyDone());
    const [made] = objects.values();
    expect(made?.kept.size, 'something is kept').toBeGreaterThan(0);
    expect(made?.alarm).toBe(began + 30_000);
    await made?.object.alarm();
    expect(made?.kept.size).toBe(0);
  });

  it('is kept only sealed, under a hash of the spent token', async () => {
    const { me, objects } = worker();
    await me(await nearlyDone());
    expect([...objects.keys()]).toEqual([expect.stringMatching(/^[0-9a-f]{64}$/)]);
    const kept = JSON.stringify([...objects.values()].flatMap((made) => [...made.kept]));
    expect(kept.length, 'something is kept').toBeGreaterThan(2);
    expect(kept).not.toMatch(/gh[ur]_/);
  });

  it('keeps nothing when GitHub refuses', async () => {
    const { me, objects } = worker({ swap: () => Response.json({ error: 'bad_refresh_token' }) });
    expect((await me(await nearlyDone())).status).toBe(401);
    const [made] = objects.values();
    expect(made, 'the object was asked').toBeDefined();
    expect(made?.kept.size).toBe(0);
  });

  it('is tried again by the next call when GitHub could not be reached', async () => {
    let down = true;
    const { me } = worker({ swap: () => (down ? Promise.reject(new TypeError('fetch failed')) : undefined) });
    const cookie = await nearlyDone();
    expect((await me(cookie)).status).toBe(502);
    down = false;
    expect((await me(cookie)).status).toBe(200);
  });

  it('is finished even when the page that asked has gone', async () => {
    const { me, later } = worker();
    await me(await nearlyDone());
    expect(later, 'given to waitUntil').toHaveLength(1);
    await expect(Promise.all(later)).resolves.toBeDefined();
  });

  it('says unreachable, keeping the cookie, when the Durable Object cannot be reached', async () => {
    const { me, later } = worker({ object: () => Promise.reject(new Error('overloaded')) });
    const answer = await me(await nearlyDone());
    expect(answer.status).toBe(502);
    expect(answer.headers.get('set-cookie')).toBeNull();
    await expect(Promise.all(later), 'nothing is left to fail unseen').resolves.toBeDefined();
  });

  it('signs out when the kept cookie cannot be opened', async () => {
    const { me } = worker({ object: () => Promise.resolve(Response.json({ sealed: 'nonsense', maxAge: 60 })) });
    const answer = await me(await nearlyDone());
    expect(answer.status).toBe(401);
    expect(answer.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('is revoked and forgotten when the owner signs out with the spent cookie', async () => {
    const { me, signOut, objects, revoked, forgotten } = worker();
    const cookie = await nearlyDone();
    await me(cookie);
    expect((await signOut(cookie)).status).toBe(204);
    expect(revoked).toEqual(['ghu_old', 'ghu_new1']);
    expect(forgotten, 'who each key belongs to is forgotten too').toHaveLength(2);
    expect([...([...objects.values()][0]?.kept.keys() ?? [])], 'no key is kept').toEqual(['signedOut']);
    expect((await me(cookie)).status, 'the spent cookie is signed out').toBe(401);
  });

  it('is revoked when the owner signs out while it is under way', async () => {
    let answer = () => {};
    const held = new Promise<undefined>((resolve) => {
      answer = () => {
        resolve(undefined);
      };
    });
    const { me, signOut, objects, swaps, revoked } = worker({ swap: () => held });
    const cookie = await nearlyDone();
    const renewing = me(cookie);
    await vi.waitFor(() => {
      expect(swaps()).toBe(1);
    });
    const leaving = signOut(cookie);
    await vi.waitFor(() => {
      expect([...objects.values()][0]?.asked, 'sign-out waits at the object').toEqual(['POST', 'DELETE']);
    });
    answer();
    const [late] = await Promise.all([renewing, leaving]);
    expect(revoked).toContain('ghu_new1');
    expect(late.status, 'the page is given no new key').toBe(401);
    expect(late.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('does not stop the owner signing out when it fails under way', async () => {
    let fail = () => {};
    const held = new Promise<undefined>((_, reject) => {
      fail = () => {
        reject(new TypeError('fetch failed'));
      };
    });
    const { me, signOut, objects, swaps } = worker({ swap: () => held });
    const cookie = await nearlyDone();
    const renewing = me(cookie);
    await vi.waitFor(() => {
      expect(swaps()).toBe(1);
    });
    const leaving = signOut(cookie);
    await vi.waitFor(() => {
      expect([...objects.values()][0]?.asked, 'sign-out waits at the object').toEqual(['POST', 'DELETE']);
    });
    fail();
    expect((await renewing).status).toBe(502);
    expect((await leaving).status).toBe(204);
    expect([...([...objects.values()][0]?.kept.keys() ?? [])], 'the sign-out is stored').toEqual(['signedOut']);
    expect((await me(cookie)).status, 'the key is signed out all the same').toBe(401);
    expect(swaps(), 'GitHub is not asked again').toBe(1);
  });

  // A page load and a sign-out can cross (shyden-labs/hands-on#301): the key a late renewal made would stay good.
  it('is refused just after the owner signs out, asking GitHub for nothing', async () => {
    const { me, signOut, swaps } = worker();
    const cookie = await nearlyDone();
    await signOut(cookie);
    vi.setSystemTime(Date.now() + 29_000);
    const late = await me(cookie);
    expect(late.status).toBe(401);
    expect(late.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(swaps()).toBe(0);
  });

  it('is refused when its request is still being read as the owner signs out', async () => {
    const { object, post, signOut } = await objectAlone();
    let send = () => {};
    const body = new ReadableStream<Uint8Array>({
      start(stream) {
        send = () => {
          stream.enqueue(new TextEncoder().encode(post));
          stream.close();
        };
      },
    });
    const slow = object.fetch('https://renewal/', { method: 'POST', body, duplex: 'half' } as RequestInit);
    await signOut();
    send();
    expect((await slow).status).toBe(401);
  });

  it('is refused when it comes while the sign-out is still being stored', async () => {
    const { object, post, signOut, made } = await objectAlone();
    await signOut();
    await made().storage.deleteAll();
    made().restart();
    let stored = () => {};
    vi.spyOn(made().storage, 'deleteAll').mockReturnValueOnce(
      new Promise((resolve) => {
        stored = resolve;
      }),
    );
    const leaving = signOut();
    const crossing = await object.fetch('https://renewal/', { method: 'POST', body: post });
    expect(crossing.status).toBe(401);
    stored();
    await leaving;
  });

  it('is refused after signing out even when its Durable Object has restarted', async () => {
    const { me, signOut, objects, swaps } = worker();
    const cookie = await nearlyDone();
    await signOut(cookie);
    for (const made of objects.values()) made.restart();
    expect((await me(cookie)).status).toBe(401);
    expect(swaps()).toBe(0);
  });

  it('leaves nothing stored 30 seconds after signing out', async () => {
    const { signOut, objects } = worker();
    const began = Date.now();
    await signOut(await nearlyDone());
    const [made] = objects.values();
    expect(made?.alarm).toBe(began + 30_000);
    await made?.object.alarm();
    expect(made?.kept.size).toBe(0);
  });

  it('does not stop the owner signing out when the Durable Object cannot be reached', async () => {
    const { signOut, revoked } = worker({ object: () => Promise.reject(new Error('overloaded')) });
    const answer = await signOut(await nearlyDone());
    expect(answer.status).toBe(204);
    expect(answer.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(revoked).toEqual(['ghu_old']);
  });

  it('refuses a call whose cookie this Worker did not seal', async () => {
    const env = { COOKIE_KEY } as Env;
    const { objects, namespace } = durableObjects(
      () => env,
      () => Promise.reject(new Error('GitHub is not asked')),
    );
    const answer = await namespace
      .get('any')
      .fetch('https://renewal/', { method: 'POST', body: JSON.stringify({ repo: REPO, sealed: 'nonsense' }) });
    expect(answer.status).toBe(401);
    expect([...objects.values()][0]?.kept.size).toBe(0);
  });
});
