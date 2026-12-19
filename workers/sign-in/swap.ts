// GitHub's keys for a copy's owner: swapped for a code or a refresh token, then sealed at once.
import { seal, type Keys } from './cookie.ts';
import type { Env } from './sign-in.ts';

/** What GitHub answers a swap of a code, or of a refresh token, for the owner's keys. */
export interface Swapped {
  access_token?: string;
  error?: string;
  refresh_token?: string;
  expires_in?: number;
  refresh_token_expires_in?: number;
}

/** Keys that expire and renew: both apps turn expiry on (docs/sign-in-app.md), so anything less is refused. */
export type Complete = Required<Omit<Swapped, 'error'>>;
export const complete = (swapped: Swapped): swapped is Complete =>
  typeof swapped.access_token === 'string' &&
  typeof swapped.refresh_token === 'string' &&
  typeof swapped.expires_in === 'number' &&
  typeof swapped.refresh_token_expires_in === 'number';

/** Asks GitHub for the owner's keys, adding the app's secret. Called on its own, never as asked.ask(): Cloudflare's
 * fetch refuses another `this` (shyden-labs/hands-on#185). */
export function swap({ env, ask }: { env: Env; ask: typeof fetch }, grant: Record<string, string>): Promise<Response> {
  return ask('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.CLIENT_ID, client_secret: env.CLIENT_SECRET, ...grant }),
  });
}

/** The owner's keys as their cookie holds them, and how many seconds the cookie lasts. */
export interface Sealed {
  sealed: string;
  maxAge: number;
}

/** The keys GitHub gave, sealed for the cookie that holds them until the refresh token runs out. */
export async function sealedFrom(swapped: Complete, repo: string, env: Env): Promise<Sealed> {
  const now = Date.now();
  const keys: Keys = {
    access: swapped.access_token,
    accessExpires: now + swapped.expires_in * 1000,
    refresh: swapped.refresh_token,
    refreshExpires: now + swapped.refresh_token_expires_in * 1000,
  };
  return { sealed: await seal(keys, repo, env.COOKIE_KEY), maxAge: swapped.refresh_token_expires_in };
}
