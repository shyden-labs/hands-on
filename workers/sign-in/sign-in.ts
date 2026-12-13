// The sign-in Worker (shyden-labs/hands-on#185): a stub, so the red tests compile. Task 1 of
// docs/superpowers/plans/2026-12-13-sign-in-with-github.md writes it.

export interface Env {
  CLIENT_ID: string;
  CLIENT_SECRET: string;
  APP_ID: string;
  APP_KEY: string;
}

/** Task 1's signature: handle(request: Request, env: Env, ask: typeof fetch = fetch). */
export function handle(): Promise<Response> {
  return Promise.resolve(new Response('Not written yet.', { status: 501 }));
}

export default { fetch: () => handle() };
