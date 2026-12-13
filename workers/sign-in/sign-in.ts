// The sign-in Worker (shyden-labs/hands-on#185; spec docs/superpowers/specs/2026-12-13-sign-in-with-github-design.md).
// One shared Hands-On GitHub App signs a copy's owner in on the copy's own page: this Worker holds the app's secret,
// swaps GitHub's code (with the page's PKCE verifier) for a user token, and sends a browser back only to the address
// GitHub gives for that copy's Pages site. It keeps nothing: no storage, and no code or token is logged.
import { importPKCS8, SignJWT } from 'jose';

export interface Env {
  /** The GitHub App's client id and id: public, in wrangler.jsonc. */
  CLIENT_ID: string;
  APP_ID: string;
  /** The app's client secret and its private key (PKCS#8 PEM): Wrangler secrets, typed by Shyden. */
  CLIENT_SECRET: string;
  APP_KEY: string;
}

const API = 'https://api.github.com';
/** owner/name as GitHub allows them; a name of dots alone would climb out of the path. */
const REPO = /^[\w-]+\/(?!\.+$)[\w.-]+$/;
const CANNOT = 'This page cannot sign you in yet.';

export async function handle(request: Request, env: Env, ask: typeof fetch = fetch): Promise<Response> {
  const url = new URL(request.url);
  // The repository rides in the state on the way back from GitHub (<random>.<owner>/<name>), and in the query otherwise.
  const state = url.searchParams.get('state') ?? '';
  const asked = url.pathname === '/callback' ? state.split('.').slice(1).join('.') : (url.searchParams.get('repo') ?? '');
  const repo = REPO.test(asked) ? asked : '';
  const route = `${request.method} ${url.pathname}`;
  const github = (path: string, token: string, init: RequestInit = {}) =>
    ask(`${API}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'hands-on-sign-in' },
    });

  /** The app's installation on the copy, asked with a JWT the app signs (GitHub: "Authenticating as a GitHub App"). */
  const installation = async (): Promise<{ id: number; jwt: string } | null> => {
    const now = Math.floor(Date.now() / 1000);
    const jwt = await new SignJWT({})
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(env.APP_ID)
      .setIssuedAt(now - 60)
      .setExpirationTime(now + 540)
      .sign(await importPKCS8(env.APP_KEY, 'RS256'));
    const found = await github(`/repos/${repo}/installation`, jwt);
    return found.ok ? { id: ((await found.json()) as { id: number }).id, jwt } : null;
  };
  /** The copy's Pages address, which GitHub gives only to someone allowed to read the repository. */
  const pageOf = async (): Promise<URL | null> => {
    const app = await installation();
    if (!app) return null;
    const token = await github(`/app/installations/${app.id}/access_tokens`, app.jwt, { method: 'POST' });
    if (!token.ok) return null;
    const pages = await github(`/repos/${repo}/pages`, ((await token.json()) as { token: string }).token);
    return pages.ok ? new URL(((await pages.json()) as { html_url: string }).html_url) : null;
  };
  /** The page's own origin, when the request comes from it; otherwise null. */
  const ownOrigin = async (): Promise<string | null> => {
    const origin = request.headers.get('origin');
    return origin && origin === (await pageOf())?.origin ? origin : null;
  };
  /** GitHub forgets a token ("Delete an app token", Basic auth with the app's client id and secret). */
  const revoke = (token: string) =>
    ask(`${API}/applications/${env.CLIENT_ID}/token`, {
      method: 'DELETE',
      headers: {
        authorization: `Basic ${btoa(`${env.CLIENT_ID}:${env.CLIENT_SECRET}`)}`,
        accept: 'application/vnd.github+json',
        'user-agent': 'hands-on-sign-in',
      },
      body: JSON.stringify({ access_token: token }),
    });
  const cors = (origin: string) => ({ 'access-control-allow-origin': origin, vary: 'Origin' });

  if (!['GET /callback', 'GET /installed', 'POST /token', 'POST /revoke', 'OPTIONS /token', 'OPTIONS /revoke'].includes(route))
    return new Response('Not found.', { status: 404 });
  if (!repo) return new Response(CANNOT, { status: 400 });

  if (route === 'GET /callback') {
    const code = url.searchParams.get('code');
    const page = code ? await pageOf() : null;
    if (!code || !page) return new Response(CANNOT, { status: 400 });
    page.search = new URLSearchParams({ code, state }).toString();
    return Response.redirect(page.href, 302);
  }
  // Whether this copy's page can sign its owner in: asked of its public Pages site, so it confirms no private repository.
  if (route === 'GET /installed') return Response.json({ installed: (await pageOf()) !== null });

  const origin = await ownOrigin();
  if (!origin) return new Response('Not this page.', { status: 403 });
  if (request.method === 'OPTIONS')
    return new Response(null, {
      status: 204,
      headers: { ...cors(origin), 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'Content-Type' },
    });

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  if (route === 'POST /token') {
    const { code, verifier } = body;
    if (typeof code !== 'string' || typeof verifier !== 'string')
      return new Response('A code and a verifier, please.', { status: 400, headers: cors(origin) });
    const swapped = await ask('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: env.CLIENT_ID, client_secret: env.CLIENT_SECRET, code, code_verifier: verifier }),
    });
    const { access_token: token, error } = (await swapped.json().catch(() => ({}))) as { access_token?: string; error?: string };
    if (!token) return Response.json({ error: error ?? 'refused' }, { status: 401, headers: cors(origin) });
    // A sign-in someone else began could name their own copy; the token goes only to a user who can write to the copy
    // named, and anyone else's is revoked at once.
    const copy = await github(`/repos/${repo}`, token);
    const { permissions } = (copy.ok ? await copy.json() : {}) as { permissions?: { push?: boolean } };
    if (permissions?.push) return Response.json({ token }, { headers: cors(origin) });
    const user = await github('/user', token);
    const { login = '' } = (user.ok ? await user.json() : {}) as { login?: string };
    await revoke(token);
    return Response.json({ error: 'not_owner', login }, { status: 403, headers: cors(origin) });
  }
  if (typeof body.token !== 'string') return new Response('A token, please.', { status: 400, headers: cors(origin) });
  await revoke(body.token);
  return new Response(null, { status: 204, headers: cors(origin) });
}

export default { fetch: (request: Request, env: Env) => handle(request, env) };
