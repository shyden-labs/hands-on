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

/** sessionStorage or localStorage, or a stand-in: the pending sign-in is kept by the tab, the token by every tab. */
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
 * Back from GitHub: takes the code and state out of the address, checks the state, and swaps the code for a token
 * through the Worker. Gives null when the address carries no code; throws, in words for the page, when it fails.
 */
export async function finishSignIn({
  worker,
  repo,
  href,
  keep,
  share,
  ask,
  clean,
}: {
  worker: string;
  repo: string;
  href: string;
  /** This tab's storage: the pending sign-in GitHub sends this tab back to. */
  keep: Keep;
  /** The browser's shared storage: the token, for every tab (Shyden, 2026-12-14, "Share across tabs"). */
  share: Keep;
  ask: typeof fetch;
  clean: (url: string) => void;
}): Promise<string | null> {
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
  const { token, error } = (await reply.json().catch((): unknown => ({}))) as { token?: string; error?: string };
  if (error === 'not_owner') {
    // Only the owner is named, never the account that signed in (Shyden, 2026-12-14, "Don't name it").
    const owner = repo.slice(0, repo.indexOf('/'));
    throw Object.assign(new Error(`That GitHub account isn't ${owner}'s.`), { owner });
  }
  if (!reply.ok || !token) throw new Error('GitHub did not sign you in. Press Sign in with GitHub again.');
  // Named after the copy: every repository of one GitHub account shares its Pages origin (security review 2026-12-14).
  share.setItem(`hands-on-token:${repo}`, token);
  return token;
}

/** Forgets the token at once, then asks the Worker to revoke it; a failed revoke still signs out (it expires in 8 h). */
export async function signOut({
  worker,
  repo,
  share,
  ask,
}: {
  worker: string;
  repo: string;
  share: Keep;
  ask: typeof fetch;
}): Promise<void> {
  const token = share.getItem(`hands-on-token:${repo}`);
  share.removeItem(`hands-on-token:${repo}`);
  if (!token) return;
  try {
    await ask(`${worker}/revoke?repo=${repo}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
  } catch {
    // Offline or refused: the token is already forgotten here, and GitHub expires it within 8 hours.
  }
}

/**
 * Who the kept token is signed in as, asked of GitHub on every load (Shyden, 2026-12-14: "refresh means refresh"):
 * the account's name and picture, only while GitHub still takes the token and the account still owns the copy (its
 * admin, as the Worker requires); nothing otherwise, so the page shows no controls it cannot use.
 */
export async function signedInAs({
  token,
  repo,
  ask,
}: {
  token: string;
  repo: string;
  ask: typeof fetch;
}): Promise<{ login: string; avatar: string } | null> {
  if (!token) return null;
  const headers = { authorization: `Bearer ${token}` };
  // GitHub not reached throws, for the page to keep the sign-in; GitHub saying no, or an answer it cannot read, is null.
  const user = await ask('https://api.github.com/user', { headers });
  if (!user.ok) return null;
  const me = (await user.json().catch(() => null)) as { login: string; avatar_url: string } | null;
  if (!me) return null;
  const copy = await ask(`https://api.github.com/repos/${repo}`, { headers });
  if (!copy.ok) return null;
  const { permissions } = ((await copy.json().catch(() => ({}))) ?? {}) as { permissions?: { admin?: boolean } };
  return permissions?.admin ? { login: me.login, avatar: me.avatar_url } : null;
}

/** Not built yet: shyden-labs/hands-on#227, Task 4 (a stub so its red tests compile). */
export const throughWorker: (repo: string, ask: typeof fetch, locks: Pick<LockManager, 'request'>) => typeof fetch = () => {
  throw new Error('Not built yet.');
};

/** Not built yet: shyden-labs/hands-on#227, Task 4 (a stub so its red tests compile). */
export const forgetOldKey: (repo: string, share: Keep) => void = () => {
  throw new Error('Not built yet.');
};
