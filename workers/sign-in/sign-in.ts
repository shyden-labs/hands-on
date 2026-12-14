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

/** What every route needs: the request, its copy, and GitHub asked as the app or with a token. */
interface Asked {
  request: Request;
  url: URL;
  env: Env;
  ask: typeof fetch;
  repo: string;
  state: string;
}
type Route = (asked: Asked) => Promise<Response>;

const github = ({ ask }: Asked, path: string, token: string, init: RequestInit = {}) =>
  ask(`${API}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'hands-on-sign-in' },
  });

/** The app's installation on the copy, asked with a JWT the app signs (GitHub: "Authenticating as a GitHub App"). */
async function installation(asked: Asked): Promise<{ id: number; jwt: string } | null> {
  const now = Math.floor(Date.now() / 1000);
  const jwt = await new SignJWT({})
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer(asked.env.APP_ID)
    .setIssuedAt(now - 60)
    .setExpirationTime(now + 540)
    .sign(await importPKCS8(asked.env.APP_KEY, 'RS256'));
  const found = await github(asked, `/repos/${asked.repo}/installation`, jwt);
  return found.ok ? { id: ((await found.json()) as { id: number }).id, jwt } : null;
}

/** The copy's Pages address, which GitHub gives only to someone allowed to read the repository. */
async function pageOf(asked: Asked): Promise<URL | null> {
  const app = await installation(asked);
  if (!app) return null;
  const token = await github(asked, `/app/installations/${app.id}/access_tokens`, app.jwt, { method: 'POST' });
  if (!token.ok) return null;
  const pages = await github(asked, `/repos/${asked.repo}/pages`, ((await token.json()) as { token: string }).token);
  return pages.ok ? new URL(((await pages.json()) as { html_url: string }).html_url) : null;
}

/** How long a copy's checked page address is kept before GitHub is asked again. */
const KEEP_PAGE_FOR = 5 * 60_000;
/**
 * Each copy's page address as GitHub last gave it, kept in this Worker's memory, which lasts across requests while
 * the isolate runs (Cloudflare: "How Workers works"); the Cache API does nothing on workers.dev, where DEV runs. Asking
 * GitHub on every call took about 1.3 s each (shyden-labs/hands-on#230). A refusal is never kept.
 */
const pages = new Map<string, { page: URL; until: number }>();

/** Forgets every kept page address. */
export function forgetPages(): void {
  pages.clear();
}

/** The copy's page address, kept a while once GitHub has given it. */
async function keptPageOf(asked: Asked): Promise<URL | null> {
  const kept = pages.get(asked.repo);
  if (kept && kept.until > Date.now()) return kept.page;
  const page = await pageOf(asked);
  if (page) pages.set(asked.repo, { page, until: Date.now() + KEEP_PAGE_FOR });
  else pages.delete(asked.repo);
  return page;
}

/** GitHub forgets a token ("Delete an app token", Basic auth with the app's client id and secret). */
function revoke({ ask, env }: Asked, token: string): Promise<Response> {
  const credentials = btoa(`${env.CLIENT_ID}:${env.CLIENT_SECRET}`);
  return ask(`${API}/applications/${env.CLIENT_ID}/token`, {
    method: 'DELETE',
    headers: { authorization: `Basic ${credentials}`, accept: 'application/vnd.github+json', 'user-agent': 'hands-on-sign-in' },
    body: JSON.stringify({ access_token: token }),
  });
}

const cors = (origin: string) => ({ 'access-control-allow-origin': origin, vary: 'Origin' });

/** Back from GitHub: on to the copy's own page with the code and state, and nowhere else. */
const callback: Route = async (asked) => {
  const code = asked.url.searchParams.get('code');
  const page = code ? await pageOf(asked) : null;
  if (!code || !page) return new Response(CANNOT, { status: 400 });
  page.search = new URLSearchParams({ code, state: asked.state }).toString();
  return Response.redirect(page.href, 302);
};

/** Whether this copy's page can sign its owner in: asked of its public Pages site, so it confirms no private repository. */
const installed: Route = async (asked) => Response.json({ installed: (await pageOf(asked)) !== null });

/** The page's own calls: refused from any other origin. */
const fromThePage =
  (then: (asked: Asked, origin: string, body: Record<string, unknown>) => Promise<Response>): Route =>
  async (asked) => {
    const origin = asked.request.headers.get('origin');
    if (!origin || origin !== (await keptPageOf(asked))?.origin) return new Response('Not this page.', { status: 403 });
    if (asked.request.method === 'OPTIONS')
      return new Response(null, {
        status: 204,
        headers: {
          ...cors(origin),
          'access-control-allow-methods': 'POST',
          'access-control-allow-headers': 'Content-Type',
          // Seconds the browser reuses this answer, Chrome's most (Fetch standard, CORS preflight cache).
          'access-control-max-age': '7200',
        },
      });
    return then(asked, origin, (await asked.request.json().catch(() => ({}))) as Record<string, unknown>);
  };

/** Swaps the code and verifier for a token, given only to a user who can write to the copy. */
const token = fromThePage(async (asked, origin, { code, verifier }) => {
  if (typeof code !== 'string' || typeof verifier !== 'string')
    return new Response('A code and a verifier, please.', { status: 400, headers: cors(origin) });
  // Called on its own, never as asked.ask(): Cloudflare's fetch refuses another `this` (shyden-labs/hands-on#185).
  const { env, ask } = asked;
  const swapped = await ask('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.CLIENT_ID, client_secret: env.CLIENT_SECRET, code, code_verifier: verifier }),
  });
  const { access_token: user, error } = (await swapped.json().catch(() => ({}))) as { access_token?: string; error?: string };
  if (!user) return Response.json({ error: error ?? 'refused' }, { status: 401, headers: cors(origin) });
  // A sign-in someone else began could name their own copy; the token goes only to the copy's owner, and anyone else's
  // is revoked at once. GitHub's owner is the repository's admin: the account itself for a personal copy, the
  // organisation's owners for an organisation's; a collaborator who can only push is not (Shyden, 2026-12-14). Nor is
  // the account named: whoever began it would learn who followed it.
  const copy = await github(asked, `/repos/${asked.repo}`, user);
  const { permissions } = (copy.ok ? await copy.json() : {}) as { permissions?: { admin?: boolean } };
  if (permissions?.admin) return Response.json({ token: user }, { headers: cors(origin) });
  await revoke(asked, user);
  return Response.json({ error: 'not_owner' }, { status: 403, headers: cors(origin) });
});

/** Signing out: GitHub forgets the page's token. */
const signOut = fromThePage(async (asked, origin, body) => {
  if (typeof body.token !== 'string') return new Response('A token, please.', { status: 400, headers: cors(origin) });
  await revoke(asked, body.token);
  return new Response(null, { status: 204, headers: cors(origin) });
});

const ROUTES: Record<string, Route> = {
  'GET /callback': callback,
  'GET /installed': installed,
  'POST /token': token,
  'OPTIONS /token': token,
  'POST /revoke': signOut,
  'OPTIONS /revoke': signOut,
};

export async function handle(request: Request, env: Env, ask: typeof fetch = fetch): Promise<Response> {
  const url = new URL(request.url);
  const route = ROUTES[`${request.method} ${url.pathname}`];
  if (!route) return new Response('Not found.', { status: 404 });
  // The repository rides in the state on the way back from GitHub (<random>.<owner>/<name>), and in the query otherwise.
  const state = url.searchParams.get('state') ?? '';
  const named = url.pathname === '/callback' ? state.split('.').slice(1).join('.') : (url.searchParams.get('repo') ?? '');
  if (!REPO.test(named)) return new Response(CANNOT, { status: 400 });
  return route({ request, url, env, ask, repo: named, state });
}

export default { fetch: (request: Request, env: Env) => handle(request, env) };
