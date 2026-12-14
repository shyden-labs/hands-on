# The sign-in Worker keeps the GitHub key: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The owner's GitHub key and refresh token live only in a sealed, locked cookie the sign-in Worker reads; the page
makes its four GitHub calls through the Worker (shyden-labs/hands-on#227).

**Architecture:** `workers/sign-in/cookie.ts` seals and opens the cookie (AES-256-GCM, Web Crypto). `sign-in.ts` gains
credentialed CORS, the `X-Hands-On` header check, `/me`, `/file` and renewal, and `/token` and `/revoke` move to the cookie.
The page's `game/sign-in.ts` and `game/store.ts` call the Worker with `credentials: 'include'` under one Web Lock.

**Tech Stack:** TypeScript, Cloudflare Workers (Wrangler), Web Crypto, Vitest (unit), Playwright (e2e on CI).

**Spec:** `docs/superpowers/specs/2026-12-14-sign-in-cookie-design.md`

## Global Constraints

- Cookie: name `__Host-hands-on-<base64url(owner/repo)>`; `Secure; HttpOnly; SameSite=None; Partitioned; Path=/`;
  `Max-Age` = GitHub's `refresh_token_expires_in`; cleared with `Max-Age=0`.
- Sealed value: AES-256-GCM over JSON `{ access, accessExpires, refresh, refreshExpires }` (expiries in epoch ms), 12-byte
  random IV, additional data = `owner/repo`; value = `base64url(iv || ciphertext)`.
- Worker secret `COOKIE_KEY`: 32 random bytes, base64. Keychain service `hands-on-sign-in-dev-cookie-key`.
- Page routes require `Origin` = the copy's Pages origin AND header `X-Hands-On: 1`; answers carry
  `access-control-allow-origin: <origin>`, `access-control-allow-credentials: true`, `vary: Origin`; preflight allows
  methods `GET, POST, PUT` and headers `Content-Type, X-Hands-On`.
- File names allowed: `photo.jpg`, `badge.txt`, `seen.json`; branch `results`; anything else 400.
- Renew when under 60 000 ms of the access key is left. `bad_refresh_token` clears the cookie and answers 401 `signed_out`.
- Error bodies: `{ "error": "signed_out" | "unreachable" | "not_owner" }`; statuses 401, 502, 403.
- Page: Web Lock name `hands-on-worker:<owner/repo>`; tab marker `hands-on-signed-in:<owner/repo>` (a timestamp); on load
  remove `hands-on-token:<owner/repo>` from `localStorage`.
- Copy that stays: "GitHub could not be reached to check your sign-in. Refresh to try again."
- Strict TDD; e2e tests red on CI by name before their code (commit tests alone, push, read the failures). No retries.
- Laptop runs unit, tsc, eslint, prettier only; e2e is CI's.

## Review Focus

1. A cookie sealed for one copy sent to another copy's route (two copies, one owner): refused as signed out (Task 1, 3).
2. A tampered or truncated cookie, or one sealed with an old `COOKIE_KEY`: signed out, never a 500 (Task 1).
3. Two tabs whose calls would both renew: the second waits on the lock and uses the renewed cookie (Task 4, e2e Task 5).
4. GitHub unreachable during renewal: 502 `unreachable`, cookie untouched, sign-in kept (Task 3).
5. A request with the right Origin but no `X-Hands-On` header (a plain form post or `<img>`): 403 (Task 2).

---

### Task 1: Seal and open the cookie

**Files:**
- Create: `workers/sign-in/cookie.ts`
- Test: `tests/unit/sign-in-cookie.test.ts`

**Interfaces:**
- Produces: `interface Keys { access: string; accessExpires: number; refresh: string; refreshExpires: number }`;
  `cookieName(repo: string): string`; `seal(keys: Keys, repo: string, secret: string): Promise<string>`;
  `open(value: string, repo: string, secret: string): Promise<Keys | null>`;
  `setCookie(repo: string, value: string, maxAge: number): string`; `clearCookie(repo: string): string`;
  `readCookie(request: Request, repo: string): string | null`.

- [x] **Step 1: Write the failing tests:** `seals and opens the keys for the same copy` (round trip deep-equals);
  `refuses a cookie moved to another copy` (`open(v, 'a/other', s)` is `null`); `refuses a changed cookie` (flip one
  character: `null`); `refuses a cookie sealed with another secret` (`null`); `refuses rubbish` (`open('x', ...)`, `''`:
  `null`, no throw); `names one cookie per copy` (`cookieName('shyden-labs/hands-on')` is
  `__Host-hands-on-c2h5ZGVuLWxhYnMvaGFuZHMtb24`); `sets the locked attributes` (`setCookie` contains each of `Secure`,
  `HttpOnly`, `SameSite=None`, `Partitioned`, `Path=/`, `Max-Age=15897600`); `clears with Max-Age=0`; `reads its own cookie
  among others` from a `cookie:` header with two copies' cookies.
- [x] **Step 2: Run** `npm run test:unit -- tests/unit/sign-in-cookie.test.ts`: FAIL, module not found.
- [x] **Step 3: Implement** with `crypto.subtle` (`importKey('raw', ..., 'AES-GCM')`, `encrypt` with
  `additionalData: new TextEncoder().encode(repo)`); `open` catches every failure and gives `null`.
- [x] **Step 4: Run** the same: PASS. Mutate one line (drop `additionalData` in `open`) and watch "moved" fail; restore.
- [x] **Step 5: Commit** `feat: the sign-in Worker seals its keys in a cookie (Refs shyden-labs/hands-on#227)`.

### Task 2: Credentialed CORS, the custom header, sign-in and sign-out by cookie

**Files:**
- Modify: `workers/sign-in/sign-in.ts` (`Env`, `cors`, `fromThePage`, `token`, `signOut`, `ROUTES`)
- Modify: `workers/sign-in/wrangler.jsonc` (comment names `COOKIE_KEY` among the secrets)
- Test: `tests/unit/sign-in-worker.test.ts` (`ENV` gains `COOKIE_KEY`)

**Interfaces:**
- Consumes: Task 1.
- Produces: `Env.COOKIE_KEY: string`; `POST /token` answers `{ signedIn: true }` + `Set-Cookie`; `POST /revoke` reads the
  cookie, revokes `access`, answers 204 + cleared cookie.

- [x] **Step 1: Write the failing tests:** `answers the page with credentials allowed` (header
  `access-control-allow-credentials: true`); `refuses the page's call without X-Hands-On` (403); `preflight allows GET, POST,
  PUT and X-Hands-On`; `gives the owner a sealed cookie, never the key` (body has no `ghu_user`; `Set-Cookie` opens to
  `access: 'ghu_user'`, `refresh: 'ghr_user'` with GitHub's stand-in answering `refresh_token`, `expires_in: 28800`,
  `refresh_token_expires_in: 15897600`); `not the owner: revoked and no cookie`; `sign out revokes the cookie's key and
  clears it` (DELETE body names `ghu_user`; `Max-Age=0`); `sign out with no cookie still clears it` (204).
- [x] **Step 2: Run** `npm run test:unit -- tests/unit/sign-in-worker.test.ts`: the new tests FAIL by name; the old
  token-in-body tests are replaced, not kept.
- [x] **Step 3: Implement.** `fromThePage` checks the header after the origin; `cors(origin)` adds credentials.
- [x] **Step 4: Run** unit, `npm run typecheck`, `npm run lint`: PASS.
- [x] **Step 5: Commit** `feat: the sign-in Worker signs in and out by cookie (Refs shyden-labs/hands-on#227)`.

### Task 3: `/me`, `/file` and renewal

**Files:**
- Modify: `workers/sign-in/sign-in.ts` (new routes `GET /me`, `OPTIONS /me`, `GET /file`, `PUT /file`, `OPTIONS /file`,
  and `keysFor(asked): Promise<{ keys: Keys; renewed?: string } | 'signed_out' | 'unreachable'>`)
- Test: `tests/unit/sign-in-worker.test.ts`

**Interfaces:**
- Produces: `GET /me?repo=` → `{ login, avatar_url, admin }`; `GET /file?repo=&name=` → `{ content }` or 404;
  `PUT /file?repo=&name=` body `{ content }` → 204; errors as in Global Constraints; a renewal adds `Set-Cookie`.

- [x] **Step 1: Write the failing tests:** `me: who the cookie signs in as` (asks `/user` and `/repos/<repo>` with
  `Bearer ghu_user`); `me: no cookie is signed out` (401); `me: not admin is signed out` (401); `me: GitHub not reached is
  unreachable and keeps the cookie` (`ask` throws: 502, no `Set-Cookie`); `file: reads the results branch` (asks
  `.../contents/photo.jpg?ref=results`); `file: saves with the found sha and today's message` (`Save photo.jpg from the page`,
  `branch: 'results'`); `file: refuses another name` (`name=../x`, `index.html`: 400, GitHub never asked); `renews a key with
  under a minute left` (asks `grant_type=refresh_token` once, uses the new key, sends a resealed cookie); `a refused renewal
  signs out` (`bad_refresh_token`: 401, `Max-Age=0`); `renewal while GitHub is not reached is unreachable` (502, no
  `Set-Cookie`); `a cookie sealed for another copy is signed out` (401).
- [x] **Step 2: Run** unit: FAIL by name.
- [x] **Step 3: Implement.** `keysFor` opens the cookie, renews when `accessExpires - Date.now() < 60_000`.
- [x] **Step 4: Run** unit, typecheck, lint: PASS; mutate the 60 000 comparison and watch the renewal test fail; restore.
- [x] **Step 5: Commit** `feat: the sign-in Worker makes the page's GitHub calls and renews its key (Refs shyden-labs/hands-on#227)`.

### Task 4: The page calls the Worker

**Files:**
- Modify: `game/sign-in.ts` (`finishSignIn` returns `true | null`, no `share`; `signedInAs({ worker, repo, ask })` asks
  `/me`; `signOut({ worker, repo, ask })`; new `throughWorker(repo, ask, locks)` wrapper; `forgetOldKey(repo, share)`)
- Modify: `game/store.ts` (`pageStore({ worker, repo, ask })`: reads and saves via `/file`, keeps its queue and errors)
- Test: `tests/unit/game/sign-in.test.ts`, `tests/unit/game/store.test.ts`

**Interfaces:**
- Consumes: Task 3's routes and answers.
- Produces: `throughWorker(repo: string, ask: typeof fetch, locks: Pick<LockManager, 'request'>): typeof fetch` (adds
  `credentials: 'include'` and `X-Hands-On: 1`, runs each call inside `locks.request('hands-on-worker:<repo>', ...)`);
  `signedInAs` gives `{ login, avatar } | 'signed_out' | 'unreachable'`; `forgetOldKey(repo: string, share: Keep): void`.

- [x] **Step 1: Write the failing tests:** `every Worker call carries credentials and the header`; `calls queue on one lock
  per copy` (stand-in lock records the name and runs one at a time); `finishing sign-in keeps no key anywhere` (stand-in
  storages hold no `ghu_`); `who is signed in comes from /me`; `signed_out` and `unreachable` mapped from 401 and 502;
  `sign out posts /revoke`; `the store saves through /file` (URL, method, body `{ content }`, still one at a time); `the old
  key is removed`.
- [x] **Step 2: Run** unit: FAIL by name.
- [x] **Step 3: Implement.**
- [x] **Step 4: Run** unit, typecheck, lint: PASS.
- [x] **Step 5: Commit** `feat: the page signs in through the Worker's cookie (Refs shyden-labs/hands-on#227)`.

### Task 5: The page wired up, journeys red on CI first

**Files:**
- Modify: `tests/e2e/sign-in.spec.ts` (the stand-in GitHub answers the Worker's calls inside `forWorker`; the page's own
  `https://api.github.com/**` route counts calls and fails the test on any; `env` gains `COOKIE_KEY`)
- Modify: `page.html` (sign-in block ~3410-3540: `throughWorker`, `/me`, marker, `forgetOldKey`, no `hands-on-token`)
- Modify: `tests/unit/game/recorder.test.ts` if the page's exported list changes

- [x] **Step 1: Write the failing assertions** into the existing journeys (one journey, all its checks): the owner journey
  also asserts `page.evaluate` finds no `ghu_` in `localStorage`, `sessionStorage` or `document.cookie`, and the page made
  0 calls to `api.github.com`; the two-tab journey asserts the second tab reloads on the marker and both show "Signed in
  as"; the sign-out journey asserts the Worker saw `/revoke` and every tab is signed out; the unreachable journey keeps its
  copy. Add one new journey only for renewal: `a key near its end is renewed once, and both tabs stay signed in`.
- [x] **Step 2: Commit the tests alone and push** the branch as a draft PR; read each changed journey failing by name in
  the e2e job (`gh run view --log-failed`); note the run id on shyden-labs/hands-on#227. The owner journey asserts the Worker stand-in received
  the cookie on `/me`. That proves the browser kept a `Partitioned` cookie set by a fulfilled route. If the code is written and
  it still never arrives, stop and tell Shyden: no stand-in cookie jar (no fake fallback).
- [x] **Step 3: Implement** the page changes.
- [ ] **Step 4: Run** unit, typecheck, lint, prettier locally; push; e2e green on CI.
- [ ] **Step 5: Commit** `feat: the page keeps no GitHub key (Refs shyden-labs/hands-on#227)`.

### Task 6: DEV, measured in every browser

- [ ] **Step 1:** Make `COOKIE_KEY` (`openssl rand -base64 32`) into Keychain `hands-on-sign-in-dev-cookie-key`; `npx wrangler
  secret put COOKIE_KEY --config workers/sign-in/wrangler.jsonc --env dev` from it; deploy the branch's Worker to DEV.
- [ ] **Step 2:** Merge the branch into `trial/dev-sign-in`, push; Shyden runs `try-dev-sign-in.sh`.
- [ ] **Step 3: Measure on DEV** in Chrome, Firefox, Safari (Mac) and Safari (iPhone Simulator): no key readable from the page
  (devtools storage, `document.cookie`); two tabs; quit and reopen; GitHub not reached; sign out in every tab. Evidence on
  shyden-labs/hands-on#227.
- [ ] **Step 4: The refresh-token question:** before signing out, copy the cookie (devtools); sign out; replay the copy against
  `/me` with curl and the right `Origin` and header, its access key set expired by resealing with the DEV key locally. If it
  still renews, stop and ask Shyden (revoke the grant, or accept), per the spec.
- [ ] **Step 5:** Mark the PR ready with its last push; merge on green; deploy DEV from `main`; close shyden-labs/hands-on#227 only with every
  measurement on it.
