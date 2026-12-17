// The sign-in Worker (shyden-labs/hands-on#185; spec docs/superpowers/specs/2026-12-13-sign-in-with-github-design.md).
// One shared Hands-On GitHub App signs a copy's owner in on the copy's own page: this Worker holds the app's secret,
// swaps GitHub's code (with the page's PKCE verifier) for a user token, and sends a browser back only to the address
// GitHub gives for that copy's Pages site. It keeps nothing: no storage, and no code or token is logged. The owner's keys
// go back sealed in a locked cookie only this Worker can read (shyden-labs/hands-on#227, RFC 10017's Backend for Frontend).
import { importPKCS8, SignJWT } from 'jose';
import { clearCookie, open, readCookie, seal, setCookie, type Keys } from './cookie.ts';

export interface Env {
  /** The GitHub App's client id and id: public, in cloudflare.config.ts. */
  CLIENT_ID: string;
  APP_ID: string;
  /** The app's client secret and its private key (PKCS#8 PEM): Wrangler secrets, typed by Shyden. */
  CLIENT_SECRET: string;
  APP_KEY: string;
  /** 32 random bytes, base64, that seal the owner's keys in their cookie: a Wrangler secret. */
  COOKIE_KEY: string;
  /** Workers KV, shared by every instance: each copy's page address, kept a day (shyden-labs/hands-on#230). */
  PAGES: PageStore;
}

/** The part of a Workers KV namespace this Worker uses. */
export interface PageStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options: { expirationTtl: number }): Promise<void>;
  delete(key: string): Promise<void>;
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
  /** Work left running after the answer is sent: Cloudflare's waitUntil. */
  later: (work: Promise<unknown>) => void;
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
 * How long KV keeps it, shared by every instance: a day, since a page address almost never changes and five minutes was
 * gone after any idle spell (Shyden's choice, 2026-12-16, shyden-labs/hands-on#230). A moved page signs in within a day.
 */
const STORE_PAGE_FOR = 86_400;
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

/** The copy's page address in KV, or null when KV has none, holds something else, or cannot be read. */
async function storedPageOf(asked: Asked): Promise<URL | null> {
  const stored = await asked.env.PAGES.get(`page:${asked.repo}`).catch(() => null);
  return stored && URL.canParse(stored) ? new URL(stored) : null;
}

/** Keeps the copy's page address in this instance's memory for a while, or forgets it when there is none. */
function remember(repo: string, page: URL | null): void {
  if (page) pages.set(repo, { page, until: Date.now() + KEEP_PAGE_FOR });
  else pages.delete(repo);
}

/** Puts GitHub's answer in KV for every instance, or takes the copy out when GitHub refused; a KV failure is let go. */
async function store(asked: Asked, page: URL | null): Promise<void> {
  const key = `page:${asked.repo}`;
  await (page ? asked.env.PAGES.put(key, page.href, { expirationTtl: STORE_PAGE_FOR }) : asked.env.PAGES.delete(key)).catch(
    () => undefined,
  );
}

/** Asks GitHub for the address and puts it in KV; null, and nothing kept, when GitHub refuses. */
async function freshPageOf(asked: Asked): Promise<URL | null> {
  const page = await pageOf(asked);
  await store(asked, page);
  return page;
}

/**
 * After an answer given from KV, checks the address with GitHub (stale-while-revalidate, RFC 5861): a page that moved,
 * its old custom domain perhaps taken by someone else, is trusted for that one call, not for the rest of the day. KV is
 * written only when GitHub's answer differs; a GitHub that cannot be reached leaves things as they are.
 */
async function recheck(asked: Asked, stored: URL): Promise<void> {
  const page = await pageOf(asked).catch(() => stored);
  if (page?.href === stored.href) return;
  remember(asked.repo, page);
  await store(asked, page);
}

/**
 * The copy's page address, kept a while once GitHub has given it: in this instance's memory, then in KV, which every
 * instance shares, so a fresh instance after an idle spell need not wait on GitHub (shyden-labs/hands-on#230).
 */
async function keptPageOf(asked: Asked): Promise<URL | null> {
  const kept = pages.get(asked.repo);
  if (kept && kept.until > Date.now()) return kept.page;
  const stored = await storedPageOf(asked);
  if (stored) asked.later(recheck(asked, stored));
  const page = stored ?? (await freshPageOf(asked));
  remember(asked.repo, page);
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

const cors = (origin: string) => ({ 'access-control-allow-origin': origin, 'access-control-allow-credentials': 'true', vary: 'Origin' });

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

/** The page's own calls: refused from any other origin, and without the header no form, link or image can send. Every
 * Pages site of an owner shares that origin, so this Worker does only the page's few calls (OWASP least privilege). */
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
          'access-control-allow-methods': 'GET, POST, PUT',
          'access-control-allow-headers': 'Content-Type, X-Hands-On',
          // Seconds the browser reuses this answer, Chrome's most (Fetch standard, CORS preflight cache).
          'access-control-max-age': '7200',
        },
      });
    if (asked.request.headers.get('x-hands-on') !== '1') return new Response('Not this page.', { status: 403 });
    return then(asked, origin, (await asked.request.json().catch(() => ({}))) as Record<string, unknown>);
  };

/** What GitHub answers a swap of a code, or of a refresh token, for the owner's keys. */
interface Swapped {
  access_token?: string;
  error?: string;
  refresh_token?: string;
  expires_in?: number;
  refresh_token_expires_in?: number;
}

/** Keys that expire and renew: both apps turn expiry on (docs/sign-in-app.md), so anything less is refused. */
type Complete = Required<Omit<Swapped, 'error'>>;
const complete = (swapped: Swapped): swapped is Complete =>
  typeof swapped.access_token === 'string' &&
  typeof swapped.refresh_token === 'string' &&
  typeof swapped.expires_in === 'number' &&
  typeof swapped.refresh_token_expires_in === 'number';

/** Asks GitHub for the owner's keys, adding the app's secret. Called on its own, never as asked.ask(): Cloudflare's
 * fetch refuses another `this` (shyden-labs/hands-on#185). */
function swap({ env, ask }: Asked, grant: Record<string, string>): Promise<Response> {
  return ask('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.CLIENT_ID, client_secret: env.CLIENT_SECRET, ...grant }),
  });
}

/** The keys GitHub gave, sealed into the cookie that holds them until the refresh token runs out. */
async function cookieFor(asked: Asked, swapped: Complete): Promise<{ keys: Keys; cookie: string }> {
  const now = Date.now();
  const keys: Keys = {
    access: swapped.access_token,
    accessExpires: now + swapped.expires_in * 1000,
    refresh: swapped.refresh_token,
    refreshExpires: now + swapped.refresh_token_expires_in * 1000,
  };
  const sealed = await seal(keys, asked.repo, asked.env.COOKIE_KEY);
  return { keys, cookie: setCookie(asked.repo, sealed, swapped.refresh_token_expires_in) };
}

/** Swaps the code and verifier for a token, given only to a user who can write to the copy. */
const token = fromThePage(async (asked, origin, { code, verifier }) => {
  if (typeof code !== 'string' || typeof verifier !== 'string')
    return new Response('A code and a verifier, please.', { status: 400, headers: cors(origin) });
  const swapped = (await (await swap(asked, { code, code_verifier: verifier })).json().catch(() => ({}))) as Swapped;
  if (!complete(swapped)) return Response.json({ error: swapped.error ?? 'refused' }, { status: 401, headers: cors(origin) });
  // A sign-in someone else began could name their own copy; the token goes only to the copy's owner, and anyone else's
  // is revoked at once. GitHub's owner is the repository's admin: the account itself for a personal copy, the
  // organisation's owners for an organisation's; a collaborator who can only push is not (Shyden, 2026-12-14). Nor is
  // the account named: whoever began it would learn who followed it.
  const user = swapped.access_token;
  const copy = await github(asked, `/repos/${asked.repo}`, user);
  const { permissions } = (copy.ok ? await copy.json() : {}) as { permissions?: { admin?: boolean } };
  if (permissions?.admin) {
    const { cookie } = await cookieFor(asked, swapped);
    return Response.json({ signedIn: true }, { headers: { ...cors(origin), 'set-cookie': cookie } });
  }
  await revoke(asked, user);
  return Response.json({ error: 'not_owner' }, { status: 403, headers: cors(origin) });
});

/** Signing out: KV and GitHub forget the cookie's key, and the cookie goes, whatever GitHub answers. */
const signOut = fromThePage(async (asked, origin) => {
  const sealed = readCookie(asked.request, asked.repo);
  const keys = sealed ? await open(sealed, asked.repo, asked.env.COOKIE_KEY) : null;
  if (keys) {
    // A cookie copied before signing out must not be shown as signed in from KV (shyden-labs/hands-on#227, shyden-labs/hands-on#230).
    await asked.env.PAGES.delete(await ownerKey(asked.repo, keys.access)).catch(() => undefined);
    await revoke(asked, keys.access).catch(() => undefined);
  }
  return new Response(null, { status: 204, headers: { ...cors(origin), 'set-cookie': clearCookie(asked.repo) } });
});

/** GitHub could not be reached: the page keeps its sign-in and says so. */
class Unreachable extends Error {}
async function reach(asking: () => Promise<Response>): Promise<Response> {
  try {
    return await asking();
  } catch {
    throw new Unreachable();
  }
}

/** Renewed this long before GitHub would refuse the key (GitHub: "Refreshing user access tokens"). */
const RENEW_BEFORE = 60_000;

/** The cookie's keys, renewed first when the access key is nearly done; signed out when there are none to use. */
async function keysFor(asked: Asked): Promise<{ keys: Keys; cookie?: string } | 'signed_out'> {
  const sealed = readCookie(asked.request, asked.repo);
  const keys = sealed ? await open(sealed, asked.repo, asked.env.COOKIE_KEY) : null;
  if (!keys) return 'signed_out';
  const now = Date.now();
  if (keys.accessExpires - now >= RENEW_BEFORE) return { keys };
  if (keys.refreshExpires <= now) return 'signed_out';
  const answer = await reach(() => swap(asked, { grant_type: 'refresh_token', refresh_token: keys.refresh }));
  if (!answer.ok) throw new Unreachable();
  const swapped = (await answer.json().catch(() => ({}))) as Swapped;
  return complete(swapped) ? cookieFor(asked, swapped) : 'signed_out';
}

const failed = (origin: string, error: string, status: number, more: Record<string, string> = {}) =>
  Response.json({ error }, { status, headers: { ...cors(origin), ...more } });

/** The page's calls made with the owner's key: signed out clears the cookie, a renewed key goes back sealed. */
const withKey = (then: (asked: Asked, key: string, origin: string, body: Record<string, unknown>) => Promise<Response>): Route =>
  fromThePage(async (asked, origin, body) => {
    const signedOut = () => failed(origin, 'signed_out', 401, { 'set-cookie': clearCookie(asked.repo) });
    try {
      const found = await keysFor(asked);
      if (found === 'signed_out') return signedOut();
      const answer = await then(asked, found.keys.access, origin, body);
      if (answer.status === 401) return signedOut();
      if (found.cookie) answer.headers.append('set-cookie', found.cookie);
      return answer;
    } catch (error) {
      if (error instanceof Unreachable) return failed(origin, 'unreachable', 502);
      throw error;
    }
  });

/** Who the key signs in as, when the account owns the copy. */
interface Owner {
  login: string;
  avatar_url: string;
}

/**
 * How long KV keeps who a key signs in as: a GitHub user key's life, 8 hours (GitHub: "Refreshing user access tokens").
 * A renewed key is a new entry. After a night idle /me took 1.3 s asking GitHub (measured 2026-12-17,
 * shyden-labs/hands-on#230), so the answer is kept and re-checked after each answer, as RFC 7662 section 4 allows for a
 * token's introspection (Shyden's choice, 2026-12-17). Every save still goes to GitHub with the key itself.
 */
const STORE_OWNER_FOR = 28_800;

/** The KV entry for one key on one copy: a SHA-256 of the key, so KV never holds the key. */
async function ownerKey(repo: string, key: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)));
  return `me:${repo}:${Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
}

/** Who the key signs in as, kept in KV, or null when KV has none, holds something else, or cannot be read. */
async function storedOwner(asked: Asked, entry: string): Promise<Owner | null> {
  const stored = await asked.env.PAGES.get(entry).catch(() => null);
  try {
    const owner = JSON.parse(stored ?? 'null') as Partial<Owner> | null;
    return typeof owner?.login === 'string' && typeof owner.avatar_url === 'string'
      ? { login: owner.login, avatar_url: owner.avatar_url }
      : null;
  } catch {
    return null;
  }
}

/** Asks GitHub who the key signs in as and whether that account owns the copy: an owner, 'signed_out', or throws Unreachable. */
async function askOwner(asked: Asked, key: string): Promise<Owner | 'signed_out'> {
  const [user, copy] = await Promise.all([
    reach(() => github(asked, '/user', key)),
    reach(() => github(asked, `/repos/${asked.repo}`, key)),
  ]);
  if (user.status === 401 || copy.status === 401) return 'signed_out';
  if (!user.ok) throw new Unreachable();
  const { login, avatar_url } = (await user.json()) as Owner;
  const { permissions } = (copy.ok ? await copy.json() : {}) as { permissions?: { admin?: boolean } };
  return permissions?.admin ? { login, avatar_url } : 'signed_out';
}

/** Keeps GitHub's answer in KV: an owner is written when it changed, a refusal (only ever a re-check's) forgets the entry. */
async function keepOwner(asked: Asked, entry: string, owner: Owner | 'signed_out', had: Owner | null): Promise<void> {
  if (owner === 'signed_out') {
    await asked.env.PAGES.delete(entry).catch(() => undefined);
    return;
  }
  const value = JSON.stringify(owner);
  if (value !== JSON.stringify(had)) await asked.env.PAGES.put(entry, value, { expirationTtl: STORE_OWNER_FOR }).catch(() => undefined);
}

/** Re-checks a kept owner with GitHub after the answer (stale-while-revalidate, RFC 5861); unreachable keeps it. */
async function recheckOwner(asked: Asked, key: string, entry: string, had: Owner): Promise<void> {
  try {
    await keepOwner(asked, entry, await askOwner(asked, key), had);
  } catch (error) {
    if (!(error instanceof Unreachable)) throw error;
  }
}

/** Who the cookie signs in as, and that the account still owns the copy: kept for the key's life, re-checked each load. */
const me = withKey(async (asked, key, origin) => {
  const entry = await ownerKey(asked.repo, key);
  const had = await storedOwner(asked, entry);
  if (had) asked.later(recheckOwner(asked, key, entry, had));
  const owner = had ?? (await askOwner(asked, key));
  if (owner === 'signed_out') return failed(origin, 'signed_out', 401);
  if (!had) asked.later(keepOwner(asked, entry, owner, null));
  return Response.json({ ...owner, admin: true }, { headers: cors(origin) });
});

/** The only files the page keeps, on the copy's results branch: nothing else is this Worker's to touch. */
const FILES = new Set(['photo.jpg', 'badge.txt', 'seen.json']);

/** Reads or saves one of the page's files with the owner's key. */
const fileWith = withKey(async (asked, key, origin, body) => {
  // Only ever reached with one of FILES (below).
  const name = String(asked.url.searchParams.get('name'));
  const at = `/repos/${asked.repo}/contents/${name}`;
  const found = await reach(() => github(asked, `${at}?ref=results`, key));
  if (found.status === 401 || found.status === 403) return failed(origin, 'signed_out', 401);
  if (found.status !== 404 && !found.ok) return failed(origin, `GitHub answered ${found.status}.`, 502);
  const there = found.ok ? ((await found.json()) as { sha: string; content: string }) : undefined;
  if (asked.request.method === 'GET')
    return there
      ? Response.json({ content: there.content.replaceAll('\n', '') }, { headers: cors(origin) })
      : new Response(null, { status: 404, headers: cors(origin) });
  if (typeof body.content !== 'string') return failed(origin, 'A content, please.', 400);
  const saved = await reach(() =>
    github(asked, at, key, {
      method: 'PUT',
      body: JSON.stringify({
        message: `Save ${name} from the page`,
        content: body.content,
        branch: 'results',
        ...(there && { sha: there.sha }),
      }),
    }),
  );
  if (saved.status === 404) return failed(origin, 'nothing has been published yet.', 404);
  if (saved.status === 401 || saved.status === 403) return failed(origin, 'signed_out', 401);
  if (!saved.ok) return failed(origin, `GitHub answered ${saved.status}.`, 502);
  return new Response(null, { status: 204, headers: cors(origin) });
});
const file: Route = async (asked) =>
  FILES.has(asked.url.searchParams.get('name') ?? '') ? fileWith(asked) : new Response('Not one of the page’s files.', { status: 400 });

const ROUTES: Record<string, Route> = {
  'GET /callback': callback,
  'GET /installed': installed,
  'POST /token': token,
  'OPTIONS /token': token,
  'POST /revoke': signOut,
  'OPTIONS /revoke': signOut,
  'GET /me': me,
  'OPTIONS /me': me,
  'GET /file': file,
  'PUT /file': file,
  'OPTIONS /file': file,
};

export async function handle(
  request: Request,
  env: Env,
  ask: typeof fetch = fetch,
  later: (work: Promise<unknown>) => void = (work) => void work,
): Promise<Response> {
  const url = new URL(request.url);
  const route = ROUTES[`${request.method} ${url.pathname}`];
  if (!route) return new Response('Not found.', { status: 404 });
  // The repository rides in the state on the way back from GitHub (<random>.<owner>/<name>), and in the query otherwise.
  const state = url.searchParams.get('state') ?? '';
  const named = url.pathname === '/callback' ? state.split('.').slice(1).join('.') : (url.searchParams.get('repo') ?? '');
  if (!REPO.test(named)) return new Response(CANNOT, { status: 400 });
  const timed = timing();
  const answer = await route({ request, url, env: timed.env(env), ask: timed.ask(ask), repo: named, state, later });
  return timed.on(answer);
}

/**
 * Where an answer's time went: each KV read and GitHub call with its duration, as W3C Server Timing, which DevTools
 * shows under a request's Timing tab. A load after an idle spell took 3.4 s on /me with the page address already kept
 * (measured 2026-12-16, shyden-labs/hands-on#230); this says which call cost it. Durations are whole milliseconds.
 */
function timing() {
  const entries: string[] = [];
  const time = async <T>(name: string, desc: string, work: () => Promise<T>): Promise<T> => {
    const began = Date.now();
    try {
      return await work();
    } finally {
      entries.push(`${name};desc="${desc}";dur=${Date.now() - began}`);
    }
  };
  return {
    ask:
      (ask: typeof fetch): typeof fetch =>
      (input, init) =>
        time('github', new URL(new Request(input).url).pathname.replace(/\/\d+(?=\/|$)/g, '/:id'), () => ask(input, init)),
    env: (env: Env): Env => ({
      ...env,
      PAGES: {
        get: (key) => time('kv', 'get', () => env.PAGES.get(key)),
        put: (key, value, options) => env.PAGES.put(key, value, options),
        delete: (key) => env.PAGES.delete(key),
      },
    }),
    /**
     * The answer with its timings, only when it goes to the copy's own page (it allows that origin), and with GitHub's
     * numbers in the paths left out: /installed, the callback and refusals answer anyone (security review, 2026-12-16).
     */
    on: (answer: Response): Response => {
      const allowed = answer.headers.get('access-control-allow-origin');
      if (!entries.length || !allowed) return answer;
      const timed = new Response(answer.body, answer);
      timed.headers.set('server-timing', entries.join(', '));
      timed.headers.set('timing-allow-origin', allowed);
      return timed;
    },
  };
}

/** Cloudflare's per-request context: work given to waitUntil runs on after the answer is sent. */
interface Context {
  waitUntil(work: Promise<unknown>): void;
}

export default {
  fetch: (request: Request, env: Env, context: Context) =>
    handle(request, env, fetch, (work) => {
      context.waitUntil(work);
    }),
};
