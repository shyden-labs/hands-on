# The Hands-On GitHub App and its sign-in Worker (shyden-labs/hands-on#185)

Every copy's page signs its owner in through one shared GitHub App and one Cloudflare Worker
(`workers/sign-in/sign-in.ts`). There are two of each: DEV and PROD, which never share an app, a secret or an
account. These are Shyden's steps; the secrets are typed by Shyden alone and never written to a file.

## 1. Make the two GitHub Apps

Open https://github.com/organizations/shyden-labs/settings/apps/new once for each:

| Field | DEV | PROD |
| --- | --- | --- |
| GitHub App name | `Hands-On (dev)` | `Hands-On` |
| Homepage URL | `https://github.com/shyden-labs/hands-on` | the same |
| Callback URL | `https://dev-sign-in.hands-on.shyden.co.uk/callback` | `https://sign-in.hands-on.shyden.co.uk/callback` |
| Expire user authorization tokens | on | on |
| Request user authorization (OAuth) during installation | on | on |
| Enable Device Flow | off | off |
| Webhook, Active | off | off |
| Repository permissions | Contents: Read and write; Metadata: Read-only; Pages: Read-only | the same |
| Where can this GitHub App be installed? | Any account | Any account |

Then, on each app's page:

1. Note its **App ID** and **Client ID** (both public) and its address name, the last part of
   `https://github.com/apps/<name>`. They go into `workers/sign-in/cloudflare.config.ts` and `game/sign-in.ts` (`SIGN_IN`).
2. **Generate a new client secret** and keep the page open for step 3.
3. **Generate a private key**: a `.pem` file downloads. `jose` reads keys in PKCS#8, so convert it:
   `openssl pkcs8 -topk8 -nocrypt -in <downloaded>.pem -out key-pkcs8.pem`

## 2. Give the Worker its secrets

The Worker is configured and deployed with `cf`, Cloudflare's CLI (shyden-labs/hands-on#240). Sign in once with
`cf auth login` (it does not reuse Wrangler's sign-in). Then, from this repository, once per environment (shown for
DEV, whose Worker is `hands-on-sign-in-dev`), naming that environment's account. `read -rs` keeps the client secret
out of the shell history; paste it when the line waits:

```sh
export CLOUDFLARE_ACCOUNT_ID=<the environment's account id>
read -rs SECRET && cf workers secrets update CLIENT_SECRET --worker hands-on-sign-in-dev --type secret_text --text "$SECRET" && unset SECRET
cf workers secrets update APP_KEY --worker hands-on-sign-in-dev --type secret_text --text "$(cat key-pkcs8.pem)"
```

Then delete both `.pem` files.

## 2a. Give the Worker its page-address store

Every Worker instance shares each copy's page address through Workers KV (shyden-labs/hands-on#230). KV also keeps
who each sign-in key belongs to, by a SHA-256 of the key (never the key), for the key's 8-hour life: a reload shows it
at once, then the page asks the Worker to check it with GitHub and signs out straight away if GitHub says no; signing
out forgets it. Once per environment, naming that environment's account:

```sh
CLOUDFLARE_ACCOUNT_ID=<the environment's account id> cf kv namespaces create --title PAGES
```

Put the `id` it prints in that mode's `PAGES: bindings.kv({ id })` in `workers/sign-in/cloudflare.config.ts` (DEV's is
`7c2e0604e02f4dc9ba1dee64a2014343`, made 2026-12-16).

Each key is renewed in a Durable Object (`Renewal` in `workers/sign-in/renewal.ts`), which keeps the new cookie, sealed, for
30 seconds in case the answer is lost (shyden-labs/hands-on#283). There is nothing to create: `cf deploy` makes it from the
mode's `exports` and its `RENEWALS` binding in `workers/sign-in/cloudflare.config.ts`, which every mode needs.

## 2b. Deploy

From `workers/sign-in`, where `cf` finds the Worker's own `package.json`, `vite.config.ts` and `cloudflare.config.ts`
(an npm workspace of this repository, so `npm ci` at the top installs it). `--dry-run` builds and lists the bindings
without uploading:

```sh
cd workers/sign-in
CLOUDFLARE_ACCOUNT_ID=<the environment's account id> npx cf deploy --mode dev --dry-run
CLOUDFLARE_ACCOUNT_ID=<the environment's account id> npx cf deploy --mode dev
```

## 3. Give the deploys their Cloudflare tokens

In https://github.com/shyden-labs/hands-on/settings/environments: in `dev` (every branch allowed) and in `prod`
(Shyden as required reviewer), the secrets `CLOUDFLARE_API_TOKEN` (Workers Scripts: Edit, for that account only) and
`CLOUDFLARE_ACCOUNT_ID`. DEV uses the non-prod account; PROD the production account that holds shyden.co.uk.

## 4. Measure the install page

With the DEV app made, open `https://github.com/apps/<dev name>/installations/new` and note whether it offers the
repository to pick, and which address the setup should open. Record it on shyden-labs/hands-on#185.
