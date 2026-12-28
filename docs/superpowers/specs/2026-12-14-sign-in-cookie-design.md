# The sign-in Worker keeps the GitHub key (shyden-labs/hands-on#227)

## Why

Since shyden-labs/hands-on#185 (PR shyden-labs/hands-on#221) the page keeps the owner's GitHub key in `localStorage`. A copy
lives at `https://<owner>.github.io/<repo>/`, and every Pages site of that owner shares that one origin, so any of them can read
the key. Shyden, 2026-12-14: "do it the way every other place does it"; "We cannot expect people to use their own domain".

## Standard

RFC 10017 (OAuth 2.0 for Browser-Based Applications, BCP 212), the Backend for Frontend pattern: the Worker holds the key and
makes the API calls; the browser holds only a cookie (`Secure`, `HttpOnly`, `__Host-` prefix). Page and Worker are on different
sites, so the cookie is `SameSite=None; Partitioned` (CHIPS), and the Worker accepts only the copy's origin with a custom
request header (RFC 10017 6.1.3.3.2). GitHub's own advice for GitHub Apps: user keys expire (8 h) and are renewed with the
refresh token ("Refreshing user access tokens"); both apps have expiry on (`docs/sign-in-app.md`).

## Measured (comments on shyden-labs/hands-on#185, 2026-12-14)

Chrome 159, Firefox 162, Safari 27.2 (Mac) and 27.0 (iPhone Simulator) keep such a cookie from `workers.dev`, share it across
tabs, keep it after quitting (Mac Safari with every tab closed included), and do not send it from another site.

## Goals

- The key never reaches the page: no page storage holds it and no page script can read it.
- Every GitHub call the page makes goes through the Worker, which adds the key.
- One sign-in serves every tab of that copy and outlasts quitting the browser, until GitHub's refresh token runs out
  (about 6 months) or Sign out.
- Sign out ends it in every tab and revokes the key at GitHub.
- GitHub not reached keeps the sign-in and says so, as today.

## Non-goals

- A custom domain per copy (ruled out by Shyden).
- Server storage (KV, D1) as the sign-in's home: Shyden chose the encrypted cookie, 2026-12-14. One exception, ruled
  2026-12-19 ("follow industry standard, update my ruling if it conflicts"): a renewed cookie is kept, sealed, for 30 seconds
  (Renewal, below).
- Any GitHub call the page does not make today.

## Anti-goals

- A generic proxy. Every Pages site of the owner shares the copy's origin and cookie partition, so CORS cannot tell them apart:
  whatever the Worker does for the copy, the owner's other sites can ask it to do. Shyden, by question, 2026-12-14: "follow
  industry standard"; RFC 10017 is silent on scope, so OWASP's least privilege settles it: the Worker does only the page's calls.

## Approaches

| Where the key lives | Trade-off | Chosen |
|---|---|---|
| Sealed (AES-GCM) in the cookie | No storage, no clean-up, no write limits; cannot be ended server-side, so Sign out revokes at GitHub | **Yes** (Shyden) |
| KV, cookie holds a session id | Server-side end; 1,000 free writes a day; expired sessions to clear | No |
| D1 | As KV, plus a table, migrations, a clean-up job and its dead-man's switch | No |

| What the Worker will do | Trade-off | Chosen |
|---|---|---|
| Only the page's calls | Another site of the owner can at worst change the copy's three results files; a new page feature needs a Worker change | **Yes** (standard) |
| Any GitHub call | No Worker change for new features; another site of the owner can do anything the App may | No |

## Design

### The cookie

- One cookie per copy, so two copies of one owner (same partition) never mix: name `__Host-hands-on-<base64url(owner/repo)>`
  (my call). Attributes `Secure; HttpOnly; SameSite=None; Partitioned; Path=/`, `Max-Age` = GitHub's
  `refresh_token_expires_in`.
- Value: AES-256-GCM over `{ access, accessExpires, refresh, refreshExpires }` (JSON), 12-byte random IV, the repository
  `owner/repo` as additional data so a cookie cannot be moved to another copy; `base64url(iv || ciphertext)`.
- Key: Wrangler secret `COOKIE_KEY` (32 random bytes, base64), one per environment, kept in the macOS Keychain as
  `hands-on-sign-in-<dev|prod>-cookie-key` like the other secrets. A cookie that fails to open counts as signed out.

### The Worker's routes (`workers/sign-in/sign-in.ts`)

Every page route (all but `/callback` and `/installed`) keeps today's check: `Origin` equals the copy's Pages origin from
`pageOf`. It also needs the header `X-Hands-On: 1` (forces a preflight; answered with `access-control-allow-headers:
Content-Type, X-Hands-On`), and answers with `access-control-allow-origin: <origin>`, `access-control-allow-credentials: true`,
`vary: Origin`.

| Route | Does |
|---|---|
| `GET /callback`, `GET /installed` | As today. |
| `POST /token` | As today, but the owner's keys go into the cookie (`Set-Cookie`), never the body: `{ "signedIn": true }`. Not the owner: revoke, 403 `not_owner`, as today. |
| `GET /me` | Opens the cookie (renewing first, below), asks GitHub `/user` and `/repos/<repo>`; answers `{ login, avatar_url, admin }`. No cookie or not admin: 401 `signed_out`. GitHub not reached: 502 `unreachable`, cookie untouched. |
| `GET /file?name=` | The `results` branch's file, as `{ content }` (base64), or 404. |
| `PUT /file?name=` | Body `{ content }`; reads the file's `sha` and saves it to `results` with today's commit message. |
| `POST /revoke` | Revokes the access key at GitHub (Basic auth, as today) and clears the cookie (`Max-Age=0`), whatever GitHub says. |

`name` must be one of `photo.jpg`, `badge.txt`, `seen.json` (the page's three files today); anything else is 400.

### Renewal

When the access key has under 60 s left, the Worker swaps the refresh token (`grant_type=refresh_token`) before the call and
sends the resealed cookie back. GitHub replaces the refresh token each time, so two tabs renewing at once would race. The page
therefore makes every Worker call under one Web Lock (`navigator.locks.request('hands-on-worker:<repo>', ...)`), so calls queue
across tabs and only one renews (waiting on a held resource, never a retry). A refused refresh (`bad_refresh_token`) clears the
cookie and answers 401 `signed_out`.

GitHub takes each refresh token once and gives no second chance, so an answer cut off by a reload would lose the renewed
key and sign the owner out (shyden-labs/hands-on#283). Each renewal therefore runs in a Durable Object named by the
SHA-256 of the spent refresh token, which keeps the new cookie, still sealed, for a **30 second grace period** and gives it
again to a call that still holds the spent one. Calls at the same moment share one renewal. An alarm deletes it, and a late
alarm cannot extend it. Signing out with the spent cookie takes the kept renewal back and revokes its key too. For 30 seconds after
signing out, that object refuses to renew, so a page load that crossed the sign-out makes no new key (shyden-labs/hands-on#301). Sources: Okta, "Refresh access tokens and rotate refresh tokens" (a grace period for tokens that
"might not reach the client app", 30 s by default, 60 at most); RFC 9700 4.14 has none; Cloudflare, "How KV works" (an
immediate read after a write is "not guaranteed") and "What are Durable Objects?" (storage is "strongly consistent").

### The page (`game/sign-in.ts`, `game/store.ts`, `page.html`)

- Every Worker call uses `credentials: 'include'` and the `X-Hands-On` header, inside the Web Lock.
- `finishSignIn` keeps no key; `signedInAs` asks `/me`; `pageStore` reads and saves through `/file`; `signOut` posts
  `/revoke`.
- Tabs: the page writes a non-secret marker `hands-on-signed-in:<repo>` (a timestamp) to `localStorage` on sign-in and
  sign-out; the existing `storage` listener reloads other tabs on it.
- Old key: on load the page removes any `hands-on-token:<repo>` left in `localStorage` (only the trial copy ever had one; it
  expires within 8 h).
- Messages stay as today: 401 shows Sign in; 502 keeps the sign-in, shows no controls and says "GitHub could not be reached to
  check your sign-in. Refresh to try again."

### Tests (red first, on CI)

Unit (Worker, with `ask` mocked): seal and open, tampered or moved cookie refused, each route's answers, the origin and header
checks, `name` allow-list, renewal and its refusal, revoke clears the cookie. Unit (page modules): credentials and header on
every call, the lock, the marker, the old-key removal. End-to-end on CI against the DEV Worker where the suite reaches it.
Then measured by hand on DEV in Chrome, Firefox, Safari (Mac) and Safari (iPhone): key unreadable from the page (devtools and
`document.cookie`), two tabs, quit and reopen, sign out in every tab, GitHub not reached.

## Measured on DEV, with Sign out

- Does "Delete an app token" on the access key also end its refresh token? GitHub's docs do not say (REST "Delete an app
  token"; "Refreshing user access tokens" says only that a used refresh token stops working). Shyden, by question, 2026-12-14:
  measure it on DEV once the Worker is there: copy the cookie, sign out, then try the copy. If the copy still renews, the
  choice (revoke the whole grant, which signs the owner out of every copy and device, or accept it) goes to Shyden by
  question before sign-out is finished.

## Left to the builder

- Error answers stay as today's (`PUT /file` on a copy with nothing published: "nothing has been published yet.").

- How the Worker's tests reach the cookie code (Web Crypto is in Node 26 and Workers).
- Whether `pageOf`'s three GitHub calls per request need caching (not needed for the page's few calls).
- Moving the trial copy (`trial/dev-sign-in`) once merged, as with shyden-labs/hands-on#221.
