# Sign in with GitHub Implementation Plan (shyden-labs/hands-on#185)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.
> Steps use checkbox (`- [ ]`) syntax for tracking. Strict TDD: every test is seen failing before its code exists;
> the e2e test (Task 5) is seen failing ON CI, by name, before Tasks 1 to 4's code is written (global rule,
> shyden-labs/shyden.co.uk#1080). Branch: `185-sign-in` in this checkout (no worktrees). Run unit, lint and type checks on the
> laptop; e2e is CI's.

**Goal:** A copy's page offers "Sign in with GitHub"; only its signed-in owner sees Wear and Change picture, with no
pasted key and no `#edit`.

**Architecture:** One shared GitHub App ("Hands-On") and one Cloudflare Worker (`workers/sign-in/`) do the OAuth code
swap with PKCE (a token-mediating backend). The page's sign-in helpers live in `game/sign-in.ts` and are put into the
page as text, like `pageStore`. The token lives in `sessionStorage` only. `game/store.ts` is unchanged.

**Tech Stack:** TypeScript (Node 26, `--experimental-strip-types` style as today), Cloudflare Workers + Wrangler,
`jose` (already a devDependency) for the app's JWT, Vitest (unit), Playwright (e2e, CI only).

**Spec:** `docs/superpowers/specs/2026-12-13-sign-in-with-github-design.md` (approved by Shyden 2026-12-13).

## Global Constraints

- PROD address `https://sign-in.hands-on.shyden.co.uk`; DEV `https://dev-sign-in.hands-on.shyden.co.uk`, behind
  Cloudflare Access. DEV has its own GitHub App, secret and Cloudflare account; DEV can never reach PROD.
- App permissions: Contents read and write, Metadata read, **Pages read** (added by this plan: measured 2026-12-13,
  `GET /repos/shyden-labs/hands-on/pages` answers 404 without a token and `https://progress.shyden.co.uk/` with one).
  No webhook. User tokens expire (8 h). "Request user authorization (OAuth) during installation" on. Callback URL:
  `<worker>/callback`.
- The Worker keeps nothing: no storage, no logs of codes or tokens.
- A token never appears in a URL, log or storage outliving the tab (`sessionStorage` only).
- `#edit` and the pasted key (`hands-on-key`, `#keyBox`) are removed; `hands-on-key` is deleted from localStorage
  on load.
- A page built with `"repo":""` shows no Sign in link. A custom domain works: the Worker takes the address from
  `html_url`, and CORS allows only that address's origin.
- Words shown on the page and in the setup are exactly the ones in this plan; they are English UI copy (no
  translation exists for the page today).
- Secrets (client secret, private key, Cloudflare tokens) are typed by Shyden into `wrangler secret put` or GitHub
  environment secrets; never by an agent, never in a file.
- Workflows that deploy the Worker run only in the original: `if: github.repository == 'shyden-labs/hands-on'`
  (copies get every workflow; shyden-labs/hands-on#190).

## Decisions made here (left to the builder by the spec)

- **`repo` travels inside `state`** (`<random>.<owner>/<name>`), never as a `redirect_uri` query. It works whatever
  GitHub's callback matching does, so the spec's "measure whether `?repo=` survives" is not needed.
- **The Worker asks GitHub as the app** (JWT from `APP_ID` + `APP_KEY`, then the copy's installation token) for
  `/pages` and `/installed`; that is why Pages: read is added.
- **Setup's opener** is added here as `Wizard.open(url)` (macOS `open`, Linux `xdg-open`, Windows `cmd /c start ""`);
  shyden-labs/hands-on#188 reuses it for the token page.
- **PROD deploys in `pages.yml`** after its existing `approve` job (environment `prod`, Shyden's approval), so one
  approval puts a release's page and Worker live. DEV deploys on every push to `main` in a new
  `deploy-sign-in.yml`, environment `dev`.

## Review Focus

1. A copy's owner whose GitHub login differs in case from the repository owner (`ShydenMcM` vs `shydenmcm`):
   still the owner: the Worker asks GitHub whether the user can write to the copy, which is case-blind. Test in Task 1.
2. A page opened in a second tab mid-sign-in (no pending `state` in this tab's `sessionStorage`): says "Sign-in
   did not finish in this tab. Press Sign in with GitHub again." and stays a visitor. Test in Task 2.
3. A forged `/callback` whose `state` names a repo the app is not installed on, or a malformed repo: 400, no
   redirect. Test in Task 1.
4. The token expiring mid-visit (8 h): the next save's 401 signs the owner out with "GitHub signed you out. Sign in
   again to save." Test in Task 5 (refused token).
5. The user pressing Back after sign-in (address already cleaned by `replaceState`): no second swap, no error.
   Test in Task 2 (`finishSignIn` with no `code` returns `null`).

---

### Task 0: Foundations (Shyden's steps where marked)

Task 5's red tests and Tasks 1 to 4 need none of this (GitHub and the Worker are stood in); Task 6's deploys and
Task 7 do. Start it first, so the outside waits run while the code is written.

**Files:** none in git except `docs/sign-in-app.md` (the steps below, kept for the next release).

- [ ] **Step 1: Ask the shyden.co.uk session** (it owns the zone, its front door and Access) to route
  `dev-sign-in.hands-on.shyden.co.uk` through its front door to the DEV Worker's workers.dev address and put it
  behind Access, and to say how a custom domain for `sign-in.hands-on.shyden.co.uk` is added in its production
  account (Workers Custom Domains issue their own certificate for a two-level name: Cloudflare docs, "Custom
  Domains"). Ask for its order and an ETA (global rule "tell what you wait on").
- [ ] **Step 2: Shyden creates two GitHub Apps** (DEV "Hands-On (dev)", PROD "Hands-On") on `shyden-labs`, with the
  Global Constraints' settings, public ("Any account" may install). Write the steps in `docs/sign-in-app.md`,
  including turning the downloaded PKCS#1 key into PKCS#8 for `jose`:
  `openssl pkcs8 -topk8 -nocrypt -in key.pem -out key-pkcs8.pem`.
- [ ] **Step 3: Shyden types the secrets:** `npx wrangler secret put CLIENT_SECRET --env dev` and `APP_KEY` (and
  `--env prod`); `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` into the GitHub environments `dev` (new,
  every branch allowed) and `prod` (exists, Shyden as reviewer). `CLIENT_ID` and `APP_ID` are public: they go in
  `wrangler.jsonc` `vars` per environment.
- [ ] **Step 4: Measure the install page.** With the DEV app made, open
  `https://github.com/apps/<slug>/installations/new` and record in `docs/sign-in-app.md` which query (if any)
  preselects a repository. Task 4 uses the measured address.

### Task 5 (red first): the e2e journey, failing on CI before any code

Written first; numbered 5 because it is finished last.

**Files:**
- Create: `tests/e2e/sign-in.spec.ts`
- Modify: `tests/e2e/picture.spec.ts` (drop the `#edit` and key parts; its upload and crop steps move into the
  signed-in journey)
- Modify: `tests/e2e/player.ts` (`build()` passes `signIn: { worker: 'https://sign-in.test', clientId: 'Iv1.test' }`
  to `record`)

**Interfaces:**
- Consumes: `record({ ..., signIn })` (Task 3); the Worker's `handle` (Task 1), called from a Playwright route on
  `https://sign-in.test/**` with GitHub stood in by routes on `https://github.com/login/**` and
  `https://api.github.com/**`.

- [ ] **Step 1: Write one journey test, all assertions** (`only the signed-in owner can edit`), with real clicks:
  1. No Wear or Change picture; `#edit` then reload: still none; "Sign in with GitHub" link visible in the footer.
  2. Click it: the stand-in authorize page bounces to `/callback`; the page shows "Sign out", Change picture and
     Wear with no reload; the address has no `code` or `state`.
  3. Wear a badge without changing the picture: a PUT of `badge.txt` reaches the stand-in API.
  4. Upload, crop, save a picture: PUT `photo.jpg`; `#keyBox` does not exist.
  5. Light and dark: contrast of the Sign out link and any message ≥ 4.5 (`contrast()` from `player.ts`).
  6. Sign out: controls gone, "Sign in with GitHub" back, the stand-in saw `DELETE` of the token.
- [ ] **Step 2: A second test, `another account stays a visitor`:** stand-in `/user` answers `someone-else`; the page
  says "This GitHub account cannot change this page: it belongs to shyden-labs." and shows no controls.
- [ ] **Step 3: A third, `a refused token signs the owner out`:** the stand-in answers 401 to the save; the page says
  "GitHub signed you out. Sign in again to save." and shows "Sign in with GitHub".
- [ ] **Step 4: Commit the tests alone** (plus the empty `signIn` option type so it compiles), push `185-sign-in`, open a
  **draft** PR titled `feat: Sign in with GitHub on every copy's page (Refs shyden-labs/hands-on#185)`, and read each new test failing by
  name in the e2e job's log. Record the run id on shyden-labs/hands-on#185.

### Task 1: The sign-in Worker

**Files:**
- Create: `workers/sign-in/sign-in.ts`, `workers/sign-in/wrangler.jsonc`
- Test: `tests/unit/sign-in-worker.test.ts`

**Interfaces:**
- Produces: `export interface Env { CLIENT_ID: string; CLIENT_SECRET: string; APP_ID: string; APP_KEY: string }`;
  `export async function handle(request: Request, env: Env, ask: typeof fetch = fetch): Promise<Response>`;
  `export default { fetch: (request: Request, env: Env) => handle(request, env) }`.
- Routes:
  - `GET /callback?code&state` → repo = `state` after its first `.`, must match `^[\w-]+\/[\w.-]+$`; asks as the app
    for `GET /repos/{repo}/pages`; `302` to `html_url` + `?code=…&state=…`. Bad repo, no install (404), or no Pages: `400`
    with text "This page cannot sign you in yet." Never any other redirect.
  - `POST /token?repo=` body `{ code, verifier }` (the repository rides in the query, since a CORS preflight has no body) → `Origin` must equal the origin of that repo's `html_url`, else `403`;
    POSTs `client_id`, `client_secret`, `code`, `code_verifier` to `https://github.com/login/oauth/access_token`
    (`Accept: application/json`); then `GET /repos/{repo}` with the new token: `permissions.push` → `{ token }`; otherwise it revokes the token and answers `403 { error: 'not_owner' }` (no login: whoever began the sign-in would learn who followed it) (security review, 2026-12-13; spec step 4). A refused swap → `401 { error }` with GitHub's `error` value.
  - `POST /revoke?repo=` body `{ token }` → same Origin check; `DELETE /applications/{CLIENT_ID}/token` with Basic
    auth `CLIENT_ID:CLIENT_SECRET` and `{ access_token }`; `204`.
  - `GET /installed?repo=` → `{ installed: boolean }`: whether the copy's Pages address can be read as the app, so a private repository is never confirmed.
  - `OPTIONS` on `/token` and `/revoke`: CORS preflight for the checked origin only (`POST`, `Content-Type`).
  - Anything else: `404`.
- App JWT: `jose` `SignJWT` with `iss: APP_ID`, `iat: now − 60`, `exp: now + 540`, RS256, key from `importPKCS8(APP_KEY)`;
  installation token from `POST /app/installations/{id}/access_tokens`.

- [ ] **Step 1: Write the failing tests**, one per case, `ask` stood in by a recorder of requests: callback redirects to
  `https://progress.shyden.co.uk/?code=c&state=s.shyden-labs/hands-on` exactly; callback with `state` `s.evil` or
  `s.a/b/../c` → 400 and `ask` never called for a redirect target; repo with no install → 400; token with wrong
  Origin → 403 and GitHub never asked; token swap sends `code_verifier` and the secret; GitHub's
  `bad_verification_code` → 401 `{ error: 'bad_verification_code' }`; revoke sends Basic auth and the token; installed
  true/false; preflight allows only the page's origin; unknown path 404; no response body or header ever contains
  the client secret.
- [ ] **Step 2:** `npm run test:unit -- tests/unit/sign-in-worker.test.ts` → FAIL (module not found).
- [ ] **Step 3: Implement `handle`** and `wrangler.jsonc` (name `hands-on-sign-in`, `workers_dev` true for DEV only behind
  the front door, `preview_urls` false; `env.dev` and `env.prod` with their `vars` and routes: PROD
  `{ "pattern": "sign-in.hands-on.shyden.co.uk", "custom_domain": true }`).
- [ ] **Step 4:** the same command → PASS; `npm run typecheck && npm run lint` clean.
- [ ] **Step 5: Mutate once** (flip the Origin check, drop the repo pattern): the matching tests go red; restore.
- [ ] **Step 6: Commit** `feat: the sign-in Worker swaps a code for a token, for a copy's own page only (Refs shyden-labs/hands-on#185)`.

### Task 2: The page's sign-in helpers

**Files:**
- Create: `game/sign-in.ts`
- Test: `tests/unit/game/sign-in.test.ts`

**Interfaces:** (each self-contained: no imports, since the recorder puts them into the page as text)
- `startSignIn(o: { clientId: string; worker: string; repo: string; keep: Storage; go: (url: string) => void }): Promise<void>`:
  32 random bytes → base64url verifier; S256 challenge (`crypto.subtle.digest`); `state` = base64url(16 bytes) + `.` +
  repo; keeps `{ verifier, state }` as JSON under `hands-on-sign-in`; `go` to
  `https://github.com/login/oauth/authorize?client_id&redirect_uri=<worker>/callback&state&code_challenge&code_challenge_method=S256`.
- `finishSignIn(o: { worker: string; repo: string; href: string; keep: Storage; ask: typeof fetch; clean: (url: string) => void }): Promise<string | null>`:
  no `code` → `null`; calls `clean` with the address minus `code` and `state` first; pending missing or `state` differs →
  throws `Error('Sign-in did not finish in this tab. Press Sign in with GitHub again.')`; POSTs to `/token?repo=`; a non-OK
  answer → throws `Error('GitHub did not sign you in. Press Sign in with GitHub again.')`; keeps the token under
  `hands-on-token`, removes `hands-on-sign-in`, returns the token.
- A `403 { error: 'not_owner' }` (no login: whoever began the sign-in would learn who followed it) from `/token` → `finishSignIn` throws `Error('This GitHub account cannot change this page: it belongs to <owner>.')`, owner being the repository's first part.
- `signOut(o: { worker: string; repo: string; keep: Storage; ask: typeof fetch }): Promise<void>`: removes `hands-on-token`
  first, then POSTs `/revoke?repo=`; a failed revoke is swallowed (the token still expires in 8 h).

- [ ] **Step 1: Write the failing tests:** verifier is 43 base64url chars and the challenge is its SHA-256 (RFC 7636
  appendix B vector: verifier `dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk` → challenge
  `E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM`); the authorize address's every parameter; `finishSignIn` with no
  code → null and no fetch; mismatched and missing state → the exact words; `clean` called before the fetch; token
  kept only in the given `keep`; a `not_owner` answer → `This GitHub account cannot change this page: it belongs to ShydenMcM.`; `signOut` removes
  the token even when revoke rejects.
- [ ] **Step 2:** `npm run test:unit -- tests/unit/game/sign-in.test.ts` → FAIL.
- [ ] **Step 3: Implement** in `game/sign-in.ts` (the verifier generator takes `crypto.getRandomValues`; tests pass the RFC
  bytes through a stubbed `crypto`).
- [ ] **Step 4:** PASS; typecheck and lint clean. **Step 5:** mutate the state compare; red; restore.
- [ ] **Step 6: Commit** `feat: the page signs in with PKCE and keeps the token for the tab only (Refs shyden-labs/hands-on#185)`.

### Task 3: The page uses them

**Files:**
- Modify: `game/recorder.ts:100-172` (option `signIn?: { worker: string; clientId: string }`, default
  `SIGN_IN` from `game/sign-in.ts` = `{ worker: 'https://sign-in.hands-on.shyden.co.uk', clientId: '<PROD client id from Task 0>' }`;
  `D.signIn`; inject `startSignIn, finishSignIn, signOut` beside `pageStore`)
- Modify: `page.html` (footer link `#signIn`; remove `#keyBox`, the `hands-on-key` code and the `#edit` test; the
  owner's controls switch on from `connect()` after `GET /user`; `localStorage.removeItem('hands-on-key')` on load;
  messages in an `aria-live="polite"` `#signSaid` beside the link)
- Test: `tests/unit/game/page.test.ts`, `tests/unit/game/recorder.test.ts`

- [ ] **Step 1: Write the failing tests:** the built page's `wear` no longer throws "change your picture first" (Wear
  saves with the signed-in token alone); the built page holds `D.signIn` with the given values; a page built with
  `repo: ''` has no visible `#signIn`; the built page contains no `hands-on-key` save, no `#edit` and no `keyBox`;
  the four helpers are in the page's script.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS, typecheck, lint.
- [ ] **Step 5: Commit** `feat: the page signs its owner in, and #edit and the pasted key are gone (Refs shyden-labs/hands-on#185)`.

**Built 2026-12-13:** `SIGN_IN` is `{ worker, clientId: '', app: '' }` until Task 0 makes the PROD app; a page with
no client id shows no Sign in link, and the setup leaves its install step out, so `main` stays releasable meanwhile.
Task 0 fills `clientId` and `app` (the app's address name, `github.com/apps/<app>`).

### Task 4: The setup opens the app's install page

**Files:**
- Modify: `game/setup.ts` (`Wizard.open(url: string): void`, `Wizard.get(url: string): Promise<unknown>`, `opener(platform, url)`; the repository read from git's origin; a step after "Turning on GitHub Pages":
  `'Letting your page sign you in'`), `setup.mjs` (the real `open`)
- Test: `tests/unit/game/setup.test.ts`

- [ ] **Step 1: Write the failing tests:** when `/installed` says false, the step says
  `Opening <install address> so your page can sign you in. If it does not open, go there yourself.`, calls `open`
  once with it, then asks `/installed` every 5 s up to 10 minutes (`pause`), saying `Done` once true; a timeout fails
  naming "the Hands-On app was not installed on <owner>/<name> within 10 minutes"; installed already → no `open`;
  `open` throwing still prints the address and waits.
- [ ] **Step 2:** FAIL. **Step 3:** implement (the install address measured in Task 0 Step 4). **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat: the setup has the Hands-On app installed on the copy (Refs shyden-labs/hands-on#185)`.

### Task 6: Deploys

**Files:**
- Create: `.github/workflows/deploy-sign-in.yml` (push to `main` touching `workers/sign-in/**`, original only,
  environment `dev`, `npx wrangler deploy --env dev`; restores the npm cache)
- Modify: `.github/workflows/pages.yml` (job `sign-in` after `approve`, environment `prod`, restores nothing,
  `wrangler deploy --env prod`), `.github/workflows/actions.lock` (`gh actions-lock`), `package.json` (`wrangler`
  devDependency, exact version)
- Test: `tests/unit/sign-in-workflow.test.ts`

- [ ] **Step 1: Failing tests:** both jobs carry the original-only `if`; PROD only behind `approve` in `prod`; DEV only
  in `dev`; neither has `pull_request_target`; the PROD job restores no cache.
- [ ] **Step 2:** FAIL. **Step 3:** implement. **Step 4:** PASS, `npm run workflow-lint`.
- [ ] **Step 5: Commit**, push; e2e now green on CI by name; PR ready for review; squash-merge when every check is
  green on the head SHA. DEV deploys; measure `dev-sign-in` answering behind Access.

### Task 7: Measured (keeps shyden-labs/hands-on#185 open until done)

- [ ] Shyden signs in on DEV with a DEV-built page and wears a badge (evidence on shyden-labs/hands-on#185).
- [ ] At the next release, after Shyden's approval: he signs in on https://progress.shyden.co.uk and on a fresh
  install's page, wears a badge, signs out; screenshots on shyden-labs/hands-on#185. Then shyden-labs/hands-on#185 closes and shyden-labs/hands-on#187 is unblocked.
