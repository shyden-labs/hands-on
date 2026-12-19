import type { Env } from './sign-in.ts';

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

/** Stub: nothing is renewed or kept yet (shyden-labs/hands-on#283). */
export class Renewal {
  readonly given: unknown[];
  constructor(state: RenewalState, env: Env, ask: typeof fetch = fetch) {
    this.given = [state, env, ask];
  }
  fetch(request: Request): Promise<Response> {
    return Promise.resolve(new Response(request.method, { status: 501 }));
  }
  alarm(): Promise<void> {
    return Promise.resolve();
  }
}
