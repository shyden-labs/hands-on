# Sign in with GitHub on every copy's page (shyden-labs/hands-on#185)

## Intent

A copy's page (GitHub Pages, static) lets only its owner wear a badge and change the picture. Today the owner pastes a
GitHub key into the page or opens it at `#edit`, and nothing on the page says so (Shyden could not find the controls on
https://progress.shyden.co.uk). Shyden chose, 2026-12-13: a visible "Sign in with GitHub", and no edit control for
anyone until the signed-in account is the page owner's.

## Goals

- One "Sign in with GitHub" link at the page foot; once the owner is signed in it reads "Sign out".
- The owner's controls (Wear, Change picture) appear at once after sign-in, with no reload, and only for the owner.
- Wear works without changing the picture first.
- Nothing for a user to create: the setup opens the shared app's install page for their copy.

## Non-goals and anti-goals

- No accounts, database or analytics of our own; the sign-in service keeps nothing.
- Not a token in a page address (URL), log or storage that outlives the tab.
- No per-user app, Worker, domain or Cloudflare account (Shyden: "We can't expect them to buy a domain").
- `#edit` is retired (Shyden, 2026-12-13), not kept as a shortcut.

## Approaches (Shyden picked the first, 2026-12-13)

1. **One shared "Hands-On" GitHub App and one Cloudflare Worker** (the giscus/utterances model). Users install the app
   on their copy; a user token only reaches repositories the app is installed on (GitHub docs, "About the user access
   token"). Picked: smallest for users, nothing secret on their side.
2. An app per copy (GitHub's App manifest flow) and a Worker in each user's own Cloudflare account. Dropped: every user
   would need Cloudflare, and the setup grows a lot.
3. No sign-in service: a fine-grained key pasted into the page (today). Dropped: it is what Shyden could not find, and a
   pasted long-lived key in localStorage is the weaker pattern.

## Decided

- **Address:** a subdomain of shyden.co.uk (Shyden, 2026-12-13): `sign-in.hands-on.shyden.co.uk` for PROD and
  `dev-sign-in.hands-on.shyden.co.uk` for DEV, behind Cloudflare Access like every DEV (global rule), so DEV has its own
  GitHub App too (DEV can never reach PROD: separate app, secret and account).
- **App:** permissions Contents: read and write, Metadata: read; no webhook; user tokens expire (GitHub's default, 8 h);
  "Request user authorization during installation" on, callback the Worker's `/callback`. Shyden creates it once from
  steps; the secret goes straight into `wrangler secret put` (his typing, never mine).

## Flow (token-mediating backend with PKCE: IETF "OAuth 2.0 for Browser-Based Applications", section 6.2)

1. The owner presses **Sign in with GitHub**. The page makes a PKCE verifier and a random `state`, keeps both in
   `sessionStorage`, and goes to `https://github.com/login/oauth/authorize` with the app's client id, the S256 challenge,
   `state`, and `redirect_uri` = the Worker's `/callback?repo=<owner>/<name>`.
2. GitHub sends the browser to the Worker's `/callback` with `code` and `state`. The Worker reads the copy's Pages address
   from GitHub's public API (`GET /repos/{owner}/{repo}/pages`, `html_url`) and redirects to exactly that address with
   `?code=…&state=…`. It never redirects anywhere else, so it cannot be used to send a code to another site.
3. The page checks `state`, removes `code` and `state` from the address (`history.replaceState`), and POSTs
   `{ code, verifier }` to the Worker's `/token`. The Worker adds the client secret, swaps them at
   `https://github.com/login/oauth/access_token`, and returns the token. CORS allows only that copy's Pages origin.
4. The page keeps the token in `sessionStorage` (gone when the tab closes), asks `GET /user`, and shows the owner's
   controls only when the login is the copy's owner (`D.repo`'s owner, compared case-insensitively). Another account
   gets: "This GitHub account cannot change this page: it belongs to <owner>." (changed 2026-12-13 from naming the
   login, which the security review showed would tell whoever began a sign-in who followed it) and stays a visitor.
   **Changed 2026-12-13, while building (security review):** the Worker gives the token back only to a user who can
   write to the copy (`permissions.push` on `GET /repos/{repo}` with the new token), and revokes anyone else's at once,
   answering `403 { error: 'not_owner' }` (no login: whoever began the sign-in would learn who followed it). Otherwise a sign-in begun by someone else, naming their own copy,
   would hand them the token. It also lets an organisation's copy (shyden-labs/hands-on, signed in as ShydenMcM) work,
   which comparing the login with the repository's owner would not. `/installed` answers from the copy's Pages site,
   so it confirms no private repository.
5. **Sign out** forgets the token and asks the Worker to revoke it (`DELETE /applications/{client_id}/token`).
6. A refused token (401) or a failed step says why in words and leaves the visitor view (WCAG 3.3.1).
7. The old pasted key (`hands-on-key` in localStorage) is removed on load.

`game/store.ts` keeps saving to the `results` branch with whatever token it is given; only where the token comes from
changes.

## Setup (game/setup.ts)

A step "Letting your page sign you in" opens the app's install page for the copy (through shyden-labs/hands-on#188's opener, address printed
too), then waits until the app is installed on the copy, read back through the Worker's `/installed?repo=` (which asks
GitHub as the app); a rerun with it installed skips the step. The page's built data (`D`) gains the Worker's address.

## Tests (red first; e2e red on CI first)

- Unit: the Worker's routes (redirect only to the copy's Pages address, CORS, swap, revoke, refusals), the page's PKCE and
  state, and the setup step, with GitHub and the opener stood in.
- e2e (tests/e2e/picture.spec.ts pattern, CI only): sign in, sign out, another account, refused token, wear without a
  picture, no controls before sign-in and at `#edit`, light and dark, real clicks, against a stand-in GitHub.
- Measured: Shyden signs in on https://progress.shyden.co.uk and on a fresh install's page, and wears a badge.

## Left to the builder

- Worker code layout (`worker/` in this repository, Wrangler), and its CI deploy (DEV on merge, PROD from a release
  tag with Shyden's approval, under the repo's existing release flow).
- The exact install-page URL parameters, and that GitHub keeps a `?repo=` query on `redirect_uri`, both measured on
  GitHub first (if it does not, `repo` travels inside `state` instead).
- A page built with no repository (`"repo":""`, the claude.ai copy) shows no Sign in link.
- A custom domain (progress.shyden.co.uk) works unchanged: `html_url` gives it, and CORS uses its origin.
- Wording of each message, read back as for any copy.

## Estimate

13 (was 8): the Worker, its two environments and the setup step are new.
