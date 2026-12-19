// A key is renewed once, and the answer kept for a moment (shyden-labs/hands-on#283). GitHub's refresh tokens work once
// ("Refreshing user access tokens"), so a page load cut off during a renewal would leave the browser with a spent one and
// sign the owner out. Sign-in services give a short grace period for this (Okta, "Rotate refresh tokens"); GitHub gives
// none. A Durable Object, because its storage is strongly consistent: the next load comes within milliseconds, and
// Workers KV says not to rely on it seeing a write that soon (Cloudflare, "How KV works").
import { hashOf, open } from './cookie.ts';
import type { Env } from './sign-in.ts';
import { complete, sealedFrom, swap, type Sealed, type Swapped } from './swap.ts';

/** The part of a Durable Object's state this one uses. */
export interface RenewalState {
  storage: {
    get(key: string): Promise<unknown>;
    put(key: string, value: unknown): Promise<void>;
    setAlarm(at: number): Promise<void>;
    deleteAll(): Promise<void>;
  };
}

/** A Durable Object namespace, as far as this Worker uses it: one object per name. */
export interface Renewals {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(url: string, init: RequestInit): Promise<Response> };
}

/** Okta's default grace period. */
const KEEP_FOR = 30_000;

/** What the Worker asks with: the copy, and its owner's cookie, still sealed. */
interface Spent {
  repo: string;
  sealed: string;
}
interface Kept extends Sealed {
  until: number;
}

type Asking = Spent & { refresh: string };
/** Asks the one object for this spent token: the same token always reaches the same object. */
async function objectFor(renewals: Renewals, method: 'POST' | 'DELETE', { repo, sealed, refresh }: Asking): Promise<Response> {
  const object = renewals.get(renewals.idFromName(await hashOf(refresh)));
  return object.fetch('https://renewal/', { method, body: JSON.stringify({ repo, sealed }) });
}

/** The renewed cookie for a spent one. */
export const renewed = (renewals: Renewals, asking: Asking): Promise<Response> => objectFor(renewals, 'POST', asking);

/** Signing out: the renewal kept for this cookie, if any, kept no longer, so its key can be revoked too. */
export async function takenBack(renewals: Renewals, asking: Asking): Promise<Sealed | null> {
  const answer = await objectFor(renewals, 'DELETE', asking);
  return answer.ok ? ((await answer.json()) as Sealed) : null;
}

/** One spent refresh token's renewal: a Durable Object. It holds the new cookie only sealed, as the browser does. */
export class Renewal {
  readonly #storage: RenewalState['storage'];
  readonly #env: Env;
  readonly #ask: typeof fetch;
  #underWay: Promise<Sealed | 'refused'> | null = null;
  /** Set before anything is waited for, so a renewal that comes while the sign-out is being stored sees it too. */
  #signedOut = false;

  constructor(state: RenewalState, env: Env, ask: typeof fetch = fetch) {
    this.#storage = state.storage;
    this.#env = env;
    this.#ask = ask;
  }

  /** The new cookie (200), refused by GitHub (401), or GitHub could not say (502). */
  async fetch(request: Request): Promise<Response> {
    if (request.method === 'DELETE') return this.#takeBack();
    const spent = (await request.json()) as Spent;
    this.#underWay ??= this.#renew(spent).finally(() => {
      this.#underWay = null;
    });
    try {
      const found = await this.#underWay;
      return found === 'refused' || this.#signedOut ? new Response(null, { status: 401 }) : Response.json(found);
    } catch {
      return new Response(null, { status: 502 });
    }
  }

  alarm(): Promise<void> {
    this.#signedOut = false;
    return this.#storage.deleteAll();
  }

  /**
   * What was kept (200), kept no longer, or nothing (404). A renewal under way is waited for, so it cannot be missed, and
   * one that comes later, from a page load that crossed the sign-out, is refused (shyden-labs/hands-on#301).
   */
  async #takeBack(): Promise<Response> {
    this.#signedOut = true;
    await this.#underWay?.catch(() => undefined);
    const kept = (await this.#storage.get('kept')) as Kept | undefined;
    await this.#storage.deleteAll();
    await this.#storage.put('signedOut', true);
    await this.#storage.setAlarm(Date.now() + KEEP_FOR);
    return kept ? Response.json(kept) : new Response(null, { status: 404 });
  }

  async #renew({ repo, sealed }: Spent): Promise<Sealed | 'refused'> {
    if (this.#signedOut || (await this.#storage.get('signedOut'))) return 'refused';
    const keys = await open(sealed, repo, this.#env.COOKIE_KEY);
    if (!keys) return 'refused';
    const kept = (await this.#storage.get('kept')) as Kept | undefined;
    if (kept && kept.until > Date.now()) return { sealed: kept.sealed, maxAge: kept.maxAge };
    const answer = await swap({ env: this.#env, ask: this.#ask }, { grant_type: 'refresh_token', refresh_token: keys.refresh });
    if (!answer.ok) throw new Error(`GitHub answered ${answer.status}.`);
    const swapped = (await answer.json().catch(() => ({}))) as Swapped;
    if (!complete(swapped)) return 'refused';
    const fresh = await sealedFrom(swapped, repo, this.#env);
    const until = Date.now() + KEEP_FOR;
    await this.#storage.put('kept', { ...fresh, until } satisfies Kept);
    await this.#storage.setAlarm(until);
    return fresh;
  }
}
