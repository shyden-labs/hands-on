import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  askEarly,
  finishSignIn,
  forgetOldKey,
  signedInAs,
  signInCheck,
  signOut,
  startSignIn,
  throughWorker,
} from '../../../game/sign-in.ts';

/**
 * The page's side of Sign in with GitHub (shyden-labs/hands-on#185; plan
 * docs/superpowers/plans/2026-12-13-sign-in-with-github.md, Task 2): PKCE, the state, and a token kept for the tab only.
 */

// RFC 7636, appendix B: these 32 octets make this verifier, whose S256 challenge is this.
const RFC_OCTETS = [
  116, 24, 223, 180, 151, 153, 224, 37, 79, 250, 96, 125, 216, 173, 187, 186, 22, 212, 37, 77, 105, 214, 191, 240, 91, 88, 5, 88, 83, 132,
  141, 121,
];
const RFC_VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
const RFC_CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
const WORKER = 'https://sign-in.test';
const REPO = 'ShydenMcM/hands-on';
const PENDING = 'hands-on-sign-in';
// Named after the copy: every repository of one GitHub account shares its Pages origin, so another site there must not
// find this copy's token under a common name (shyden-labs/hands-on#185, security review 2026-12-14).
const TOKEN = `hands-on-token:${REPO}`;

/** sessionStorage, stood in. */
function tab(start: Record<string, string> = {}) {
  const items = new Map(Object.entries(start));
  return {
    items,
    getItem: (name: string) => items.get(name) ?? null,
    setItem: (name: string, value: string) => void items.set(name, value),
    removeItem: (name: string) => void items.delete(name),
  };
}
/** The RFC's octets for the verifier, and sixteen 1s for the state. */
const random = <T extends Uint8Array<ArrayBuffer>>(bytes: T): T => {
  bytes.set(bytes.length === 32 ? RFC_OCTETS : Array<number>(bytes.length).fill(1));
  return bytes;
};

describe('startSignIn', () => {
  it("goes to GitHub's sign-in with the app, the Worker's callback, the state and the S256 challenge", async () => {
    const keep = tab();
    let went = '';
    await startSignIn({ clientId: 'Iv1.app', worker: WORKER, repo: REPO, keep, go: (url) => (went = url), random });
    const url = new URL(went);
    expect(`${url.origin}${url.pathname}`).toBe('https://github.com/login/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'Iv1.app',
      redirect_uri: `${WORKER}/callback`,
      state: `AQEBAQEBAQEBAQEBAQEBAQ.${REPO}`,
      code_challenge: RFC_CHALLENGE,
      code_challenge_method: 'S256',
    });
    expect(JSON.parse(keep.getItem(PENDING) ?? '')).toEqual({ verifier: RFC_VERIFIER, state: `AQEBAQEBAQEBAQEBAQEBAQ.${REPO}` });
  });

  // "Sign in as <owner>" after another account (Shyden, 2026-12-14): GitHub's chooser, suggesting the owner.
  it("asks GitHub for its account chooser, suggesting the owner's account, when told whom to sign in as", async () => {
    let went = '';
    await startSignIn({ clientId: 'Iv1.app', worker: WORKER, repo: REPO, keep: tab(), go: (url) => (went = url), random, as: 'ShydenMcM' });
    const { searchParams } = new URL(went);
    expect(searchParams.get('login')).toBe('ShydenMcM');
    expect(searchParams.get('prompt')).toBe('select_account');
  });

  it('makes a fresh verifier of 43 characters each time, by default from the browser', async () => {
    const made: { verifier: string; state: string }[] = [];
    for (let made_ = 0; made_ < 2; made_++) {
      const keep = tab();
      await startSignIn({ clientId: 'Iv1.app', worker: WORKER, repo: REPO, keep, go: () => undefined });
      made.push(JSON.parse(keep.getItem(PENDING) ?? '') as { verifier: string; state: string });
    }
    expect(made[0]?.verifier).toMatch(/^[\w-]{43}$/);
    expect(made[0]?.verifier).not.toBe(made[1]?.verifier);
    expect(made[0]?.state).not.toBe(made[1]?.state);
  });
});

/** The Worker, stood in: gives this answer, and keeps what it was asked. */
function worker(status = 200, body: unknown = { signedIn: true }) {
  const asked: { url: string; init: RequestInit | undefined }[] = [];
  const ask = (url: RequestInfo | URL, init?: RequestInit) => {
    asked.push({ url: url instanceof Request ? url.url : url.toString(), init });
    return Promise.resolve(Response.json(body, { status }));
  };
  return { asked, ask };
}

// Every call the page makes goes through the Worker with the copy's cookie (shyden-labs/hands-on#227; plan
// docs/superpowers/plans/2026-12-14-sign-in-cookie.md, Task 4).
describe('throughWorker', () => {
  /** navigator.locks, stood in: keeps each name asked for and runs one call at a time, as the browser does. */
  function lock() {
    const names: string[] = [];
    let held: Promise<unknown> = Promise.resolve();
    const request = ((name: string, run: () => Promise<unknown>) => {
      names.push(name);
      const turn = held.then(run);
      held = turn.catch(() => undefined);
      return turn;
    }) as unknown as LockManager['request'];
    return { names, locks: { request } };
  }

  it('every Worker call carries credentials and the header', async () => {
    const { asked, ask } = worker();
    const call = throughWorker(REPO, ask, lock().locks);
    await call(`${WORKER}/token?repo=${REPO}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    await call(`${WORKER}/me?repo=${REPO}`);
    expect(asked.map(({ init }) => init?.credentials)).toEqual(['include', 'include']);
    expect(asked.map(({ init }) => new Headers(init?.headers).get('x-hands-on'))).toEqual(['1', '1']);
    expect(new Headers(asked[0]?.init?.headers).get('content-type'), "the call's own headers stay").toBe('application/json');
    expect([asked[0]?.init?.method, asked[0]?.init?.body]).toEqual(['POST', '{}']);
    expect(asked.map(({ url }) => url)).toEqual([`${WORKER}/token?repo=${REPO}`, `${WORKER}/me?repo=${REPO}`]);
  });

  // Two tabs whose calls would both renew the key: the second waits, and uses the renewed cookie (spec, review focus 3).
  it('calls queue on one lock per copy', async () => {
    const { names, locks } = lock();
    const order: string[] = [];
    let finish: (reply: Response) => void = () => undefined;
    const ask = (url: RequestInfo | URL) => {
      const at = url instanceof Request ? url.url : url.toString();
      order.push(`asked ${at}`);
      return at.endsWith('first') ? new Promise<Response>((done) => (finish = done)) : Promise.resolve(new Response('second'));
    };
    const call = throughWorker(REPO, ask, locks);
    const first = call(`${WORKER}/first`);
    const second = call(`${WORKER}/second`);
    await Promise.resolve();
    expect(order, 'the second waits for the first').toEqual([`asked ${WORKER}/first`]);
    finish(new Response('first'));
    expect(await (await first).text()).toBe('first');
    expect(await (await second).text()).toBe('second');
    expect(order).toEqual([`asked ${WORKER}/first`, `asked ${WORKER}/second`]);
    expect(names).toEqual([`hands-on-worker:${REPO}`, `hands-on-worker:${REPO}`]);
  });
});

describe('finishSignIn', () => {
  const pending = { [PENDING]: JSON.stringify({ verifier: 'v1', state: `s1.${REPO}` }) };
  const back = `https://pages.test/?code=c1&state=${encodeURIComponent(`s1.${REPO}`)}#medals`;

  it('does nothing when the address carries no code, as after Back', async () => {
    const { asked, ask } = worker();
    let cleaned = '';
    const done = await finishSignIn({
      worker: WORKER,
      repo: REPO,
      href: 'https://pages.test/',
      keep: tab(),
      ask,
      clean: (url) => (cleaned = url),
    });
    expect(done).toBeNull();
    expect(asked).toEqual([]);
    expect(cleaned).toBe('');
  });

  // The Worker keeps the key, sealed in its cookie; the page keeps nothing it could leak (shyden-labs/hands-on#227).
  it('finishing sign-in keeps no key anywhere', async () => {
    const { asked, ask } = worker(200, { signedIn: true });
    const keep = tab(pending);
    const order: string[] = [];
    const done = await finishSignIn({
      worker: WORKER,
      repo: REPO,
      href: back,
      keep,
      ask: (url: RequestInfo | URL, init?: RequestInit) => (order.push('swap'), ask(url, init)),
      clean: (url) => order.push(url),
    });
    expect(order).toEqual(['https://pages.test/#medals', 'swap']);
    expect(done).toBe(true);
    expect(asked[0]?.url).toBe(`${WORKER}/token?repo=${REPO}`);
    expect(asked[0]?.init?.method).toBe('POST');
    expect(asked[0]?.init?.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(asked[0]?.init?.body as string)).toEqual({ code: 'c1', verifier: 'v1' });
    expect([...keep.items], 'the pending sign-in is gone from the tab, and no key is kept').toEqual([]);
  });

  it.each([
    ['in another tab, with nothing pending', {}],
    ['with another state', { [PENDING]: JSON.stringify({ verifier: 'v1', state: `s2.${REPO}` }) }],
  ])('refuses a sign-in begun %s, asking nothing', async (_case, start) => {
    const { asked, ask } = worker();
    const keep = tab(start);
    await expect(finishSignIn({ worker: WORKER, repo: REPO, href: back, keep, ask, clean: () => undefined })).rejects.toThrow(
      'Sign-in did not finish in this tab. Press Sign in with GitHub again.',
    );
    expect(asked).toEqual([]);
    expect(keep.getItem(PENDING)).toBeNull();
  });

  // RFC 9700 4.7.1: PKCE binds a sign-in to the browser that began it, so no nonce cookie is added (shyden-labs/hands-on#248,
  // Shyden 2026-12-18). One browser begins; GitHub sends whoever approves back with the code: in another browser that
  // code is never swapped, and the browser holding the verifier never sees it.
  it('a sign-in begun in one browser and approved in another is never swapped', async () => {
    const begun = tab();
    let toGitHub = '';
    await startSignIn({ clientId: 'Iv1.app', worker: WORKER, repo: REPO, keep: begun, go: (url) => (toGitHub = url), random });
    const state = new URL(toGitHub).searchParams.get('state') ?? '';
    const approvedIn = tab();
    const { asked, ask } = worker(200, { signedIn: true });
    const returned = `https://pages.test/?code=c1&state=${encodeURIComponent(state)}`;
    await expect(
      finishSignIn({ worker: WORKER, repo: REPO, href: returned, keep: approvedIn, ask, clean: () => undefined }),
    ).rejects.toThrow('Sign-in did not finish in this tab. Press Sign in with GitHub again.');
    expect(asked, 'the browser that approved never swaps the code').toEqual([]);
    expect([...approvedIn.items], 'and keeps nothing').toEqual([]);
    expect(JSON.parse(begun.getItem(PENDING) ?? '{}'), 'the verifier stays only in the browser that began').toEqual({
      verifier: RFC_VERIFIER,
      state,
    });
  });

  // The other account is never named (Shyden, 2026-12-14, "Don't name it"); the owner is, so the page can offer them.
  it('says the account is not the owner, naming only the owner, when it does not own the copy', async () => {
    const { ask } = worker(403, { error: 'not_owner' });
    await expect(
      finishSignIn({ worker: WORKER, repo: REPO, href: back, keep: tab(pending), ask, clean: () => undefined }),
    ).rejects.toMatchObject({
      message: "That GitHub account isn't ShydenMcM's.",
      owner: 'ShydenMcM',
    });
  });

  it.each([
    ['answers with no JSON', () => Promise.resolve(new Response('Bad gateway', { status: 502 }))],
    ['passes on GitHub refusing', worker(401, { error: 'bad_verification_code' }).ask],
    ['answers OK without signing in', worker(200, {}).ask],
  ])('says GitHub did not sign you in when the Worker %s', async (_case, ask) => {
    await expect(finishSignIn({ worker: WORKER, repo: REPO, href: back, keep: tab(pending), ask, clean: () => undefined })).rejects.toThrow(
      'GitHub did not sign you in. Press Sign in with GitHub again.',
    );
  });
});

describe('signOut', () => {
  it('sign out posts /revoke', async () => {
    const { asked, ask } = worker(204, null);
    await signOut({ worker: WORKER, repo: REPO, ask });
    expect(asked.map(({ url, init }) => `${String(init?.method)} ${url}`)).toEqual([`POST ${WORKER}/revoke?repo=${REPO}`]);
  });

  it('still signs out when the revoke fails', async () => {
    await expect(signOut({ worker: WORKER, repo: REPO, ask: () => Promise.reject(new Error('offline')) })).resolves.toBeUndefined();
  });
});

it('the RFC vector holds in Node too, so the test data is right', () => {
  expect(createHash('sha256').update(RFC_VERIFIER).digest('base64url')).toBe(RFC_CHALLENGE);
  expect(Buffer.from(RFC_OCTETS).toString('base64url')).toBe(RFC_VERIFIER);
});

// Who the cookie signs in as, asked of the Worker on every load, so a reload never trusts what it kept (Shyden,
// 2026-12-14: "refresh means refresh").
describe('signedInAs', () => {
  it('who is signed in comes from /me', async () => {
    const { asked, ask } = worker(200, { login: 'ShydenMcM', avatar_url: 'https://avatars.test/u/1', admin: true, kept: false });
    expect(await signedInAs({ worker: WORKER, repo: REPO, ask })).toEqual({
      login: 'ShydenMcM',
      avatar: 'https://avatars.test/u/1',
      kept: false,
    });
    expect(asked.map(({ url, init }) => `${init?.method ?? 'GET'} ${url}`)).toEqual([`GET ${WORKER}/me?repo=${REPO}`]);
  });
  // A reload shows the kept sign-in at once, then checks it with GitHub (shyden-labs/hands-on#230).
  it('says when the answer is the kept one, so the page checks it', async () => {
    const { ask } = worker(200, { login: 'ShydenMcM', avatar_url: 'https://avatars.test/u/1', admin: true, kept: true });
    expect(await signedInAs({ worker: WORKER, repo: REPO, ask })).toEqual({
      login: 'ShydenMcM',
      avatar: 'https://avatars.test/u/1',
      kept: true,
    });
  });
  it('a check asks the Worker to ask GitHub', async () => {
    const { asked, ask } = worker(200, { login: 'ShydenMcM', avatar_url: 'https://avatars.test/u/1', admin: true, kept: false });
    await signedInAs({ worker: WORKER, repo: REPO, ask, check: true });
    expect(asked.map(({ url }) => url)).toEqual([`${WORKER}/me?repo=${REPO}&check=1`]);
  });
  it.each([
    ['signed out', 401, { error: 'signed_out' }],
    ['refused by the Worker as not this page', 403, null],
  ])('gives signed_out when %s', async (_case, status, body) => {
    expect(await signedInAs({ worker: WORKER, repo: REPO, ask: worker(status, body).ask })).toBe('signed_out');
  });
  // GitHub not reached is not GitHub saying no: the page keeps the sign-in and says it could not check it.
  it.each([
    ['GitHub is unreachable', () => worker(502, { error: 'unreachable' }).ask],
    ['the Worker cannot be reached', () => () => Promise.reject(new TypeError('Failed to fetch'))],
    ['the answer is not JSON', () => () => Promise.resolve(new Response('no'))],
  ])('gives unreachable when %s', async (_case, ask) => {
    expect(await signedInAs({ worker: WORKER, repo: REPO, ask: ask() })).toBe('unreachable');
  });
});

describe('forgetOldKey', () => {
  it('the old key is removed', () => {
    const other = 'hands-on-token:ShydenMcM/another';
    const share = tab({ [TOKEN]: 'ghu_old', [other]: 'ghu_other' });
    forgetOldKey(REPO, share);
    expect([...share.items], "only this copy's old key goes").toEqual([[other, 'ghu_other']]);
  });
});

describe('askEarly', () => {
  const MARKER = `hands-on-signed-in:${REPO}`;
  const PAGE = 'https://shydenmcm.github.io/hands-on/';
  /** Asks as the page's head does, saying what the Worker was asked. */
  const early = (over: Partial<Parameters<typeof askEarly>[0]> = {}) => {
    const asked: string[] = [];
    const answer = askEarly({
      worker: WORKER,
      repo: REPO,
      href: PAGE,
      share: () => tab({ [MARKER]: '1' }),
      ask: (url) => {
        asked.push(url as string);
        return Promise.resolve(new Response('{}'));
      },
      ...over,
    });
    return { asked, answer };
  };

  it('asks who is signed in, and gives the answer to the page, when this browser signed in', async () => {
    const { asked, answer } = early();
    expect(asked).toEqual([`${WORKER}/me?repo=${REPO}`]);
    expect((await answer)?.status).toBe(200);
  });

  it('asks nothing when this browser has not signed in', () => {
    expect(early({ share: () => tab() })).toEqual({ asked: [], answer: null });
  });

  // The sign-in check asks for the cookie before /me can clear it (shyden-labs/hands-on#338), so the head waits.
  it('asks nothing while the page runs its sign-in check', () => {
    expect(early({ href: `${PAGE}#sign-in-check` })).toEqual({ asked: [], answer: null });
  });

  it('asks nothing on the way back from GitHub, whose sign-in is not finished yet', () => {
    expect(early({ href: `${PAGE}?code=c1&state=s1` })).toEqual({ asked: [], answer: null });
  });

  it('asks nothing where storage cannot be read (a sandboxed frame)', () => {
    const share = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    expect(early({ share })).toEqual({ asked: [], answer: null });
  });

  it('gives a Worker it cannot reach to the page as a refusal', async () => {
    const { answer } = early({ ask: () => Promise.reject(new TypeError('Failed to fetch')) });
    // The page reads it only once it has loaded; until then the browser must not report it as unhandled.
    await new Promise((later) => setTimeout(later, 0));
    await expect(answer).rejects.toThrow('Failed to fetch');
  });
});

// What the page shows at #sign-in-check (shyden-labs/hands-on#338): Mac Safari lost the sign-in after a quit, and its
// stores cannot be read from the terminal, so the page says what it kept and what reached the Worker.
describe('signInCheck', () => {
  const ENDS = Date.UTC(2027, 5, 1, 8, 0, 0);
  const SIGNED = String(Date.UTC(2026, 11, 30, 7, 0, 0));
  const check = (over: Partial<Parameters<typeof signInCheck>[0]> = {}) =>
    signInCheck({ worker: WORKER, repo: REPO, ask: worker(200, { cookie: 'kept', ends: ENDS }).ask, marker: SIGNED, ...over });

  it('asks the Worker what cookie came, for this copy', async () => {
    const { asked, ask } = worker(200, { cookie: 'none' });
    await check({ ask });
    expect(asked.map(({ url }) => url)).toEqual([`${WORKER}/cookie?repo=${REPO}`]);
  });

  it('a kept sign-in: the marker, the cookie and when it ends, storage access', async () => {
    expect(await check({ access: () => Promise.resolve(true) })).toEqual([
      'Signed-in marker in this browser: kept, from 2026-12-30T07:00:00.000Z',
      'Cookie at the sign-in Worker: kept, its sign-in ends 2027-06-01T08:00:00.000Z',
      'Storage access: granted',
    ]);
  });

  it('a lost sign-in: no marker and no cookie, and storage access not granted', async () => {
    expect(await check({ marker: null, ask: worker(200, { cookie: 'none' }).ask, access: () => Promise.resolve(false) })).toEqual([
      'Signed-in marker in this browser: none',
      'Cookie at the sign-in Worker: none came',
      'Storage access: not granted',
    ]);
  });

  it('a cookie the Worker cannot open, and a browser that offers no storage access', async () => {
    expect(await check({ ask: worker(200, { cookie: 'unreadable' }).ask })).toEqual([
      'Signed-in marker in this browser: kept, from 2026-12-30T07:00:00.000Z',
      'Cookie at the sign-in Worker: one came that it cannot open',
      'Storage access: not offered by this browser',
    ]);
  });

  it('says so when the Worker cannot be reached or refuses, and when storage access fails', async () => {
    const down = () => Promise.reject(new TypeError('Load failed'));
    const lines = await check({ ask: down, access: () => Promise.reject(new Error('no')) });
    expect(lines.slice(1)).toEqual(['Cookie at the sign-in Worker: could not be reached', 'Storage access: could not be read']);
    expect((await check({ ask: worker(403, 'Not this page.').ask }))[1]).toBe('Cookie at the sign-in Worker: refused (403)');
  });
});
