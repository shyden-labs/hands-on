// The page's side of Sign in with GitHub (shyden-labs/hands-on#185; spec
// docs/superpowers/specs/2026-12-13-sign-in-with-github-design.md): OAuth with PKCE through the sign-in Worker, a
// token-mediating backend (IETF "OAuth 2.0 for Browser-Based Applications", 6.2). The recorder puts each function into
// the page as text, so each uses nothing from outside itself.

/**
 * The shared Hands-On app's sign-in Worker, which every copy's page signs in with. The client id is the PROD GitHub
 * App's, public by design, and app its address name (github.com/apps/<app>); both are empty until that app exists, and
 * then a page shows no Sign in link and the setup leaves out its install step.
 */
export const SIGN_IN = { worker: 'https://sign-in.hands-on.shyden.co.uk', clientId: '', app: '' };

/** sessionStorage or localStorage, or a stand-in: the pending sign-in is kept by the tab. */
export type Keep = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Makes a PKCE verifier and a state, keeps both for this tab, and goes to GitHub's sign-in. */
export async function startSignIn({
  clientId,
  worker,
  repo,
  keep,
  go,
  random = (bytes) => crypto.getRandomValues(bytes),
  as,
}: {
  clientId: string;
  worker: string;
  repo: string;
  keep: Keep;
  go: (url: string) => void;
  random?: <T extends Uint8Array<ArrayBuffer>>(bytes: T) => T;
  /** The account to suggest in GitHub's account chooser: the owner, after another account signed in. */
  as?: string;
}): Promise<void> {
  const base64url = (bytes: Uint8Array) =>
    btoa(String.fromCodePoint(...bytes))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', '');
  const verifier = base64url(random(new Uint8Array(32)));
  // The repository rides in the state, so the Worker knows which copy's page to send the browser back to.
  const state = `${base64url(random(new Uint8Array(16)))}.${repo}`;
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  keep.setItem('hands-on-sign-in', JSON.stringify({ verifier, state }));
  const to = new URL('https://github.com/login/oauth/authorize');
  to.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${worker}/callback`,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    // GitHub's account chooser, suggesting this account (GitHub's authorize parameters login and prompt).
    ...(as ? { login: as, prompt: 'select_account' } : {}),
  }).toString();
  go(to.href);
}

/**
 * Every call the page makes to the Worker: with the copy's cookie (credentials) and the header only a script can send,
 * one at a time per copy across the browser's tabs (Web Locks), so two tabs never both renew the key and one loses it
 * (shyden-labs/hands-on#227).
 */
export function throughWorker(repo: string, ask: typeof fetch, locks: Pick<LockManager, 'request'>): typeof fetch {
  return (url, init) => {
    const headers = new Headers(init?.headers);
    headers.set('X-Hands-On', '1');
    return locks.request(`hands-on-worker:${repo}`, () => ask(url, { ...init, credentials: 'include', headers }));
  };
}

/**
 * Back from GitHub: takes the code and state out of the address, checks the state, and has the Worker swap the code;
 * the Worker keeps the key, sealed in the copy's cookie, so the page keeps none. Gives null when the address carries no
 * code and true once signed in; throws, in words for the page, when it fails.
 */
export async function finishSignIn({
  worker,
  repo,
  href,
  keep,
  ask,
  clean,
}: {
  worker: string;
  repo: string;
  href: string;
  /** This tab's storage: the pending sign-in GitHub sends this tab back to. */
  keep: Keep;
  ask: typeof fetch;
  clean: (url: string) => void;
}): Promise<true | null> {
  const at = new URL(href);
  const code = at.searchParams.get('code');
  if (!code) return null;
  const state = at.searchParams.get('state');
  at.searchParams.delete('code');
  at.searchParams.delete('state');
  clean(at.href);
  type Pending = { verifier?: string; state?: string } | null;
  let pending: Pending = null;
  try {
    pending = JSON.parse(keep.getItem('hands-on-sign-in') ?? 'null') as Pending;
  } catch {
    // Something else wrote there: the same as nothing pending.
  }
  keep.removeItem('hands-on-sign-in');
  if (!pending?.verifier || pending.state !== state)
    throw new Error('Sign-in did not finish in this tab. Press Sign in with GitHub again.');
  const reply = await ask(`${worker}/token?repo=${repo}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, verifier: pending.verifier }),
  });
  const { signedIn, error } = (await reply.json().catch((): unknown => ({}))) as { signedIn?: boolean; error?: string };
  if (error === 'not_owner') {
    // Only the owner is named, never the account that signed in (Shyden, 2026-12-14, "Don't name it").
    const owner = repo.slice(0, repo.indexOf('/'));
    throw Object.assign(new Error(`That GitHub account isn't ${owner}'s.`), { owner });
  }
  if (!reply.ok || signedIn !== true) throw new Error('GitHub did not sign you in. Press Sign in with GitHub again.');
  return true;
}

/** Asks the Worker to revoke the key and clear the cookie; a failed call still signs the page out. */
export async function signOut({ worker, repo, ask }: { worker: string; repo: string; ask: typeof fetch }): Promise<void> {
  try {
    await ask(`${worker}/revoke?repo=${repo}`, { method: 'POST' });
  } catch {
    // Offline or refused: the page shows itself signed out, and GitHub expires the key within 8 hours.
  }
}

/**
 * Who the cookie is signed in as: the account's name and picture while the account owns the copy, with `kept` true when
 * it is the Worker's kept answer, which the page shows at once and then checks (`check`), so every load still asks GitHub
 * (Shyden, 2026-12-14: "refresh means refresh"; 2026-12-17: kept first, then checked, shyden-labs/hands-on#230);
 * signed_out when the Worker says so; unreachable when GitHub or the Worker could not be reached, so the page keeps the
 * sign-in and says it could not check it.
 */
export async function signedInAs({
  worker,
  repo,
  ask,
  check = false,
}: {
  worker: string;
  repo: string;
  ask: typeof fetch;
  check?: boolean;
}): Promise<{ login: string; avatar: string; kept: boolean } | 'signed_out' | 'unreachable'> {
  try {
    const reply = await ask(`${worker}/me?repo=${repo}${check ? '&check=1' : ''}`);
    if (reply.status === 401 || reply.status === 403) return 'signed_out';
    if (!reply.ok) return 'unreachable';
    const { login, avatar_url, kept } = (await reply.json()) as { login: string; avatar_url: string; kept?: boolean };
    return { login, avatar: avatar_url, kept: kept === true };
  } catch {
    return 'unreachable';
  }
}

/**
 * Asks who is signed in from the page's head, while the rest is still arriving (shyden-labs/hands-on#230). Null when
 * there is nothing to ask yet: this browser is not signed in, its storage cannot be read (a sandboxed frame), or it is
 * back from GitHub with a sign-in still to finish.
 */
export function askEarly({
  worker,
  repo,
  href,
  share,
  ask,
}: {
  worker: string;
  repo: string;
  href: string;
  /** The storage every tab shares, read only here: reading it can throw. */
  share: () => Pick<Keep, 'getItem'>;
  ask: typeof fetch;
}): Promise<Response> | null {
  const at = new URL(href);
  // The sign-in check asks for the cookie before /me can clear it (shyden-labs/hands-on#338).
  if (at.searchParams.has('code') || at.hash === '#sign-in-check') return null;
  try {
    if (share().getItem(`hands-on-signed-in:${repo}`) === null) return null;
  } catch {
    return null;
  }
  const answer = ask(`${worker}/me?repo=${repo}`);
  // The page meets a failure when it reads the answer; until then it must not count as unhandled.
  answer.catch(() => undefined);
  return answer;
}

/**
 * What the page shows at #sign-in-check (shyden-labs/hands-on#338): whether this browser kept its signed-in marker, what
 * cookie reached the sign-in Worker and when its sign-in ends, and whether the page has storage access
 * (`document.hasStorageAccess`, Storage Access API). Read in a browser after a quit, it says which part was lost.
 */
export async function signInCheck({
  worker,
  repo,
  ask,
  marker,
  access,
}: {
  worker: string;
  repo: string;
  ask: typeof fetch;
  /** The marker's value as the page loaded, before anything removed it. */
  marker: string | null;
  access?: () => Promise<boolean>;
}): Promise<string[]> {
  const when = (ms: number) => new Date(ms).toISOString();
  const kept = marker === null ? 'none' : `kept, from ${when(Number(marker))}`;
  let cookie: string;
  try {
    const reply = await ask(`${worker}/cookie?repo=${repo}`);
    if (reply.ok) {
      const said = (await reply.json()) as { cookie: string; ends?: number };
      if (said.cookie === 'kept') cookie = `kept, its sign-in ends ${when(Number(said.ends))}`;
      else if (said.cookie === 'unreadable') cookie = 'one came that it cannot open';
      else cookie = 'none came';
    } else cookie = `refused (${reply.status})`;
  } catch {
    cookie = 'could not be reached';
  }
  let granted: string;
  if (access) {
    try {
      granted = (await access()) ? 'granted' : 'not granted';
    } catch {
      granted = 'could not be read';
    }
  } else granted = 'not offered by this browser';
  return [`Signed-in marker in this browser: ${kept}`, `Cookie at the sign-in Worker: ${cookie}`, `Storage access: ${granted}`];
}

/** Removes the key the page kept before the Worker kept it (shyden-labs/hands-on#185), so none is left to leak. */
export function forgetOldKey(repo: string, share: Keep): void {
  share.removeItem(`hands-on-token:${repo}`);
}
