import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { finishSignIn, signedInAs, signOut, startSignIn } from '../../../game/sign-in.ts';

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

describe('finishSignIn', () => {
  const pending = { [PENDING]: JSON.stringify({ verifier: 'v1', state: `s1.${REPO}` }) };
  const back = `https://pages.test/?code=c1&state=${encodeURIComponent(`s1.${REPO}`)}#medals`;

  /** The Worker, stood in: gives this answer, and keeps what it was asked. */
  function worker(status = 200, body: unknown = { token: 'ghu_owner' }) {
    const asked: { url: string; init: RequestInit | undefined }[] = [];
    const ask = (url: RequestInfo | URL, init?: RequestInit) => {
      asked.push({ url: url instanceof Request ? url.url : url.toString(), init });
      return Promise.resolve(Response.json(body, { status }));
    };
    return { asked, ask };
  }

  it('does nothing when the address carries no code, as after Back', async () => {
    const { asked, ask } = worker();
    let cleaned = '';
    const token = await finishSignIn({
      worker: WORKER,
      repo: REPO,
      href: 'https://pages.test/',
      keep: tab(),
      share: tab(),
      ask,
      clean: (url) => (cleaned = url),
    });
    expect(token).toBeNull();
    expect(asked).toEqual([]);
    expect(cleaned).toBe('');
  });

  // The token is shared by every tab of the browser (Shyden, 2026-12-14, "Share across tabs"); the pending sign-in
  // stays with the tab GitHub sends back to.
  it('takes the code and state out of the address, then swaps the code with the verifier, keeping the token for every tab', async () => {
    const { asked, ask } = worker();
    const keep = tab(pending);
    const share = tab();
    const order: string[] = [];
    const token = await finishSignIn({
      worker: WORKER,
      repo: REPO,
      href: back,
      keep,
      share,
      ask: (url: RequestInfo | URL, init?: RequestInit) => (order.push('swap'), ask(url, init)),
      clean: (url) => order.push(url),
    });
    expect(order).toEqual(['https://pages.test/#medals', 'swap']);
    expect(token).toBe('ghu_owner');
    expect(asked[0]?.url).toBe(`${WORKER}/token?repo=${REPO}`);
    expect(asked[0]?.init?.method).toBe('POST');
    expect(asked[0]?.init?.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(asked[0]?.init?.body as string)).toEqual({ code: 'c1', verifier: 'v1' });
    expect([...share.items]).toEqual([[TOKEN, 'ghu_owner']]);
    expect([...keep.items], 'the pending sign-in is gone from the tab').toEqual([]);
  });

  it.each([
    ['in another tab, with nothing pending', {}],
    ['with another state', { [PENDING]: JSON.stringify({ verifier: 'v1', state: `s2.${REPO}` }) }],
  ])('refuses a sign-in begun %s, asking nothing', async (_case, start) => {
    const { asked, ask } = worker();
    const keep = tab(start);
    await expect(finishSignIn({ worker: WORKER, repo: REPO, href: back, keep, share: tab(), ask, clean: () => undefined })).rejects.toThrow(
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
    const approvedShares = tab();
    const { asked, ask } = worker(200, { signedIn: true });
    const returned = `https://pages.test/?code=c1&state=${encodeURIComponent(state)}`;
    await expect(
      finishSignIn({ worker: WORKER, repo: REPO, href: returned, keep: approvedIn, share: approvedShares, ask, clean: () => undefined }),
    ).rejects.toThrow('Sign-in did not finish in this tab. Press Sign in with GitHub again.');
    expect(asked, 'the browser that approved never swaps the code').toEqual([]);
    expect([...approvedShares.items], 'and keeps no token').toEqual([]);
    expect(JSON.parse(begun.getItem(PENDING) ?? '{}'), 'the verifier stays only in the browser that began').toEqual({
      verifier: RFC_VERIFIER,
      state,
    });
  });

  // The other account is never named (Shyden, 2026-12-14, "Don't name it"); the owner is, so the page can offer them.
  it('says the account is not the owner, naming only the owner, when it does not own the copy', async () => {
    const { ask } = worker(403, { error: 'not_owner' });
    const keep = tab(pending);
    await expect(
      finishSignIn({ worker: WORKER, repo: REPO, href: back, keep, share: tab(), ask, clean: () => undefined }),
    ).rejects.toMatchObject({
      message: "That GitHub account isn't ShydenMcM's.",
      owner: 'ShydenMcM',
    });
    expect(keep.getItem(TOKEN)).toBeNull();
  });

  it('says so when the Worker answers with no JSON', async () => {
    const keep = tab(pending);
    const ask = () => Promise.resolve(new Response('Bad gateway', { status: 502 }));
    await expect(finishSignIn({ worker: WORKER, repo: REPO, href: back, keep, share: tab(), ask, clean: () => undefined })).rejects.toThrow(
      'GitHub did not sign you in. Press Sign in with GitHub again.',
    );
  });

  it('says so when GitHub, through the Worker, refuses', async () => {
    const { ask } = worker(401, { error: 'bad_verification_code' });
    const keep = tab(pending);
    await expect(finishSignIn({ worker: WORKER, repo: REPO, href: back, keep, share: tab(), ask, clean: () => undefined })).rejects.toThrow(
      'GitHub did not sign you in. Press Sign in with GitHub again.',
    );
    expect(keep.getItem(TOKEN)).toBeNull();
  });
});

describe('signOut', () => {
  it('forgets the token first, then asks the Worker to revoke it', async () => {
    const share = tab({ [TOKEN]: 'ghu_owner' });
    const asked: { url: string; body: unknown; kept: string | null }[] = [];
    const ask = (url: RequestInfo | URL, init?: RequestInit) => {
      asked.push({ url: url as string, body: JSON.parse(init?.body as string), kept: share.getItem(TOKEN) });
      return Promise.resolve(new Response(null, { status: 204 }));
    };
    await signOut({ worker: WORKER, repo: REPO, share, ask });
    expect(asked).toEqual([{ url: `${WORKER}/revoke?repo=${REPO}`, body: { token: 'ghu_owner' }, kept: null }]);
  });

  it('still signs out when the revoke fails', async () => {
    const share = tab({ [TOKEN]: 'ghu_owner' });
    await signOut({ worker: WORKER, repo: REPO, share, ask: () => Promise.reject(new Error('offline')) });
    expect(share.getItem(TOKEN)).toBeNull();
  });

  it('asks nothing when no one is signed in', async () => {
    let asked = 0;
    await signOut({ worker: WORKER, repo: REPO, share: tab(), ask: () => (asked++, Promise.resolve(new Response())) });
    expect(asked).toBe(0);
  });
});

it('the RFC vector holds in Node too, so the test data is right', () => {
  expect(createHash('sha256').update(RFC_VERIFIER).digest('base64url')).toBe(RFC_CHALLENGE);
  expect(Buffer.from(RFC_OCTETS).toString('base64url')).toBe(RFC_VERIFIER);
});

// Who the owner is signed in as, asked of GitHub on every load, so a reload never trusts a kept token (Shyden,
// 2026-12-14: "refresh means refresh").
describe('signedInAs', () => {
  /** GitHub, stood in: who the token is, and what it may do with the copy. */
  function gitHub(user: () => Promise<Response>, copy: () => Promise<Response>) {
    const asked: { url: string; auth: string | null }[] = [];
    const ask = (url: RequestInfo | URL, init?: RequestInit) => {
      const at = url instanceof Request ? url.url : url.toString();
      asked.push({ url: at, auth: new Headers(init?.headers).get('authorization') });
      return at.endsWith('/user') ? user() : copy();
    };
    return { asked, ask };
  }
  const me = () => Promise.resolve(Response.json({ login: 'ShydenMcM', avatar_url: 'https://avatars.test/u/1', id: 9 }));
  const owns = () => Promise.resolve(Response.json({ permissions: { admin: true, push: true } }));

  it('asks GitHub, with the token, for the account and whether it owns the copy, and gives its name and picture', async () => {
    const { asked, ask } = gitHub(me, owns);
    expect(await signedInAs({ token: 'ghu_owner', repo: REPO, ask })).toEqual({ login: 'ShydenMcM', avatar: 'https://avatars.test/u/1' });
    expect(asked).toEqual([
      { url: 'https://api.github.com/user', auth: 'Bearer ghu_owner' },
      { url: `https://api.github.com/repos/${REPO}`, auth: 'Bearer ghu_owner' },
    ]);
  });
  it.each([
    ['GitHub no longer accepts the token', () => Promise.resolve(Response.json({ message: 'Bad credentials' }, { status: 401 })), owns],
    ['the answer is not JSON', () => Promise.resolve(new Response('no')), owns],
    ["the copy's answer is not JSON", me, () => Promise.resolve(new Response('no'))],
    ["the copy's answer is empty", me, () => Promise.resolve(Response.json(null))],
    ['the account no longer owns the copy', me, () => Promise.resolve(Response.json({ permissions: { admin: false, push: true } }))],
    ['the copy cannot be read with it', me, () => Promise.resolve(new Response(null, { status: 404 }))],
  ])('gives nothing when %s', async (_, user, copy) => {
    expect(await signedInAs({ token: 'ghu_owner', repo: REPO, ask: gitHub(user, copy).ask })).toBeNull();
  });
  // GitHub not reached is not GitHub saying no: the page keeps the sign-in and says it could not check it.
  it('fails, rather than giving nothing, when GitHub cannot be reached', async () => {
    const offline = gitHub(() => Promise.reject(new TypeError('Failed to fetch')), owns);
    await expect(signedInAs({ token: 'ghu_owner', repo: REPO, ask: offline.ask })).rejects.toThrow('Failed to fetch');
  });
  it('asks nothing when no token is kept', async () => {
    const { asked, ask } = gitHub(me, owns);
    expect(await signedInAs({ token: '', repo: REPO, ask })).toBeNull();
    expect(asked).toEqual([]);
  });
});
