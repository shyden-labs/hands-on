import { Renewal, type RenewalState, type Renewals } from '../workers/sign-in/renewal.ts';
import type { Env } from '../workers/sign-in/sign-in.ts';

/** Durable Objects, stood in: one object per name, each with its own storage and alarm. */
export function durableObjects(env: () => Env, ask: typeof fetch) {
  const objects = new Map<string, { object: Renewal; kept: Map<string, unknown>; alarm: number | null; asked: string[] }>();
  const named = (name: string) => {
    const there = objects.get(name);
    if (there) return there;
    const kept = new Map<string, unknown>();
    const storage: RenewalState['storage'] = {
      get: (key) => Promise.resolve(kept.get(key)),
      put: (key, value) => {
        kept.set(key, structuredClone(value));
        return Promise.resolve();
      },
      setAlarm: (at) => {
        made.alarm = at;
        return Promise.resolve();
      },
      deleteAll: () => {
        kept.clear();
        return Promise.resolve();
      },
    };
    const made = { object: new Renewal({ storage }, env(), ask), kept, alarm: null as number | null, asked: [] as string[] };
    objects.set(name, made);
    return made;
  };
  return {
    objects,
    namespace: {
      idFromName: (name: string) => name,
      get: (id: unknown) => ({
        fetch: (url: string, init: RequestInit) => {
          const { object, asked } = named(String(id));
          asked.push(init.method ?? 'GET');
          return object.fetch(new Request(url, init));
        },
      }),
    },
  };
}

/** These settings with each renewal made by a stood-in Durable Object that asks `ask` as GitHub. */
export function withRenewals(settings: Omit<Env, 'RENEWALS'>, ask: typeof fetch): Env {
  const env: Env = { ...settings, RENEWALS: durableObjects(() => env, ask).namespace satisfies Renewals };
  return env;
}
