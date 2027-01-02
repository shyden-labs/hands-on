// Sign in with GitHub on a copy's page (shyden-labs/hands-on#185; plan docs/superpowers/plans/2026-12-13-sign-in-with-github.md,
// Task 5; shyden-labs/hands-on#227, plan docs/superpowers/plans/2026-12-14-sign-in-cookie.md, Task 5). The real Worker
// (workers/sign-in/sign-in.ts) answers on https://sign-in.test, in this process, and keeps the key in the copy's cookie;
// GitHub is stood in for the Worker, and the page must never call GitHub itself. The page is served from https://pages.test, as GitHub Pages serves a
// copy, so CORS sees a real origin.
import { createHash, generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Server } from 'node:https';
import { fileURLToPath } from 'node:url';
import type { Page, Route } from '@playwright/test';
import { handle } from '../../workers/sign-in/sign-in.ts';
import { withRenewals } from '../durable-objects.ts';
import { contrast, expect, nextControl, test } from './player.ts';
import { realWorker } from './real-worker.ts';

const PAGES = 'https://pages.test/';
// The address the page is built with; each test swaps in its own Worker's.
const WORKER = 'https://sign-in.test';
const CLIENT_ID = 'Iv1.test';
const SQUARE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const APP_KEY = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
const base64url = (bytes: Buffer) => bytes.toString('base64url');

/** What the stand-in GitHub saw, and how it answers. */
interface GitHub {
  login: string;
  /** Each sign-in GitHub was asked for, as its query. */
  asked: URLSearchParams[];
  /** Whether GitHub still takes the token the owner signed in with: false once it expires or is revoked. */
  accepts: boolean;
  /** How many times the page asked GitHub who is signed in. */
  whoAsks: number;
  /** Whether GitHub's API can be reached at all. */
  reachable: boolean;
  /** Where the Worker answers: a real server, on another site than the page. */
  worker: string;
  /** The built page, served to every tab. */
  built: string;
  refuseSaves: boolean;
  challenge: string;
  saved: string[];
  /** What each saved file holds, in base64, as GitHub gives it back after a reload. */
  files: Map<string, string>;
  revoked: string[];
  /** Seconds each key GitHub gives lasts: under the Worker's 60 s margin, every call renews it first. */
  expiresIn: number;
  /** Refresh tokens GitHub still takes: each works once, as GitHub's do ("Refreshing user access tokens"). */
  refreshes: Set<string>;
  /** How many renewals GitHub made, and how many came with a refresh token already used. */
  renewed: number;
  reused: number;
  /** Each call the Worker was asked, as "METHOD /path" ("GET /me, checked" when GitHub must be asked), and whether /me came with the copy's cookie. */
  workerSaw: string[];
  cookieOnMe: boolean;
  /** Calls the page made to api.github.com itself: there must be none, as the Worker makes them all. */
  pageCalls: number;
  /** While set, reading the owner's files waits for it: the page must not wait for them to show who is signed in. */
  filesHeld: Promise<void> | null;
  /** While set, GitHub's answer to who is signed in waits for it: a reload shows the kept sign-in first (shyden-labs/hands-on#230). */
  whoHeld: Promise<void> | null;
}

/** A key and a one-use refresh token, as GitHub gives them (GitHub: "Generating a user access token for a GitHub App"). */
const keys = (github: GitHub, access: string) => {
  const refresh = `ghr_${github.refreshes.size + github.renewed + 1}`;
  github.refreshes.add(refresh);
  return {
    access_token: access,
    expires_in: github.expiresIn,
    refresh_token: refresh,
    refresh_token_expires_in: 15_897_600,
    token_type: 'bearer',
  };
};

/** GitHub as the Worker meets it: the app's own calls, the code swap and the revoke. */
const forWorker = (github: GitHub) => async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = new Request(input, init);
  const { pathname } = new URL(request.url);
  const json = (body: unknown, status = 200) => Response.json(body, { status });
  if (request.url.startsWith('https://github.com/login/oauth/access_token')) {
    const sent = new URLSearchParams(await request.text());
    if (sent.get('grant_type') === 'refresh_token') {
      const used = sent.get('refresh_token') ?? '';
      if (!github.refreshes.delete(used)) {
        github.reused++;
        return json({ error: 'bad_refresh_token' });
      }
      github.renewed++;
      return json(keys(github, 'ghu_owner'));
    }
    const verified =
      base64url(
        createHash('sha256')
          .update(sent.get('code_verifier') ?? '')
          .digest(),
      ) === github.challenge;
    return verified && sent.get('code') === 'c1' ? json(keys(github, 'ghu_owner')) : json({ error: 'bad_verification_code' });
  }
  if (pathname === '/repos/shyden-labs/hands-on/installation') return json({ id: 7 });
  if (pathname === '/app/installations/7/access_tokens') return json({ token: 'ghs_app' }, 201);
  if (pathname === '/repos/shyden-labs/hands-on/pages') return json({ html_url: PAGES });
  if (pathname === `/applications/${CLIENT_ID}/token` && request.method === 'DELETE') {
    github.revoked.push(((await request.json()) as { access_token: string }).access_token);
    return new Response(null, { status: 204 });
  }
  // The rest are the owner's own calls, which the Worker makes with the owner's key.
  if (!github.reachable) throw new TypeError('fetch failed');
  if (request.method === 'GET' && pathname === '/user') {
    github.whoAsks++;
    await github.whoHeld;
  }
  if (!github.accepts) return json({ message: 'Bad credentials' }, 401);
  if (pathname === '/user') return json({ login: github.login, avatar_url: 'https://avatars.test/u/1' });
  // The Worker gives the sign-in only to the copy's owner, asked again on every load.
  if (pathname === '/repos/shyden-labs/hands-on')
    return json({ permissions: { admin: github.login === 'shyden-labs', push: github.login === 'shyden-labs' } });
  if (pathname.startsWith('/repos/shyden-labs/hands-on/contents/')) {
    const name = pathname.split('/').at(-1) ?? '';
    if (request.method === 'GET') {
      await github.filesHeld;
      const held = github.files.get(name);
      return held === undefined ? json({ message: 'Not Found' }, 404) : json({ sha: 'abc', content: held });
    }
    if (github.refuseSaves) return json({ message: 'Bad credentials' }, 401);
    github.files.set(name, ((await request.json()) as { content: string }).content);
    // The owner's last look (seen.json) is saved a few seconds after any change; this journey checks the others.
    if (name !== 'seen.json') github.saved.push(name);
    return json({}, 201);
  }
  return json({ message: 'Not Found' }, 404);
};

/**
 * Sends the browser on to an address. A 302 fulfilled here is followed by the browser but its next request is not
 * routed (measured on CI, run 49123328622), so the redirect is a page that navigates on.
 */
const follow = (route: Route, location: string) =>
  route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(location)})</script>` });

/** The test's own Worker, stopped when the test ends. */
let running: Server | undefined;
test.afterEach(() => {
  running?.closeAllConnections();
  running?.close();
  running = undefined;
});

/** Stands in for GitHub, starts the Worker, and opens the built page at https://pages.test, as GitHub Pages serves a copy. */
async function standIn(player: Page, over: Partial<GitHub> = {}): Promise<GitHub> {
  const github: GitHub = {
    login: 'shyden-labs',
    reachable: true,
    worker: '',
    built: readFileSync(fileURLToPath(player.url()), 'utf8'),
    asked: [],
    accepts: true,
    whoAsks: 0,
    refuseSaves: false,
    challenge: '',
    saved: [],
    files: new Map(),
    revoked: [],
    expiresIn: 28_800,
    refreshes: new Set(),
    renewed: 0,
    reused: 0,
    workerSaw: [],
    cookieOnMe: false,
    pageCalls: 0,
    filesHeld: null,
    whoHeld: null,
    ...over,
  };
  // The Worker's KV store, stood in: one per test, so no copy's page address leaks between tests (shyden-labs/hands-on#230).
  const stored = new Map<string, string>();
  const pageStore = {
    get: (key: string) => Promise.resolve(stored.get(key) ?? null),
    put: (key: string, value: string) => {
      stored.set(key, value);
      return Promise.resolve();
    },
    delete: (key: string) => {
      stored.delete(key);
      return Promise.resolve();
    },
  };
  const COOKIE_KEY = Buffer.alloc(32, 3).toString('base64');
  const settings = { CLIENT_ID, CLIENT_SECRET: 'secret', APP_ID: '1', APP_KEY, COOKIE_KEY, PAGES: pageStore };
  const env = withRenewals(settings, forWorker(github));
  const { url, server } = await realWorker((asked) => {
    const { pathname, searchParams } = new URL(asked.url);
    const checked = searchParams.get('check') === '1' ? ', checked' : '';
    // A browser asks first whether it may call (a CORS preflight); only the calls themselves are counted.
    if (asked.method !== 'OPTIONS') github.workerSaw.push(`${asked.method} ${pathname}${checked}`);
    if (pathname === '/me' && /__Host-hands-on-/.test(asked.headers.get('cookie') ?? '')) github.cookieOnMe = true;
    return handle(asked, env, forWorker(github));
  });
  running = server;
  github.worker = url;
  github.built = github.built.replaceAll(WORKER, url);
  await serve(player, github);
  await player.goto(PAGES);
  return github;
}

/** Serves the built page and stands in for GitHub on one tab; a second tab is served the same way.
 * Routes are set per tab: the test fixture's own page routes would win over the browser context's. */
async function serve(page: Page, github: GitHub): Promise<void> {
  // Where the browser went and what failed, printed with a failing test's output.
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) console.log(`navigated: ${frame.url()}`);
  });
  page.on('requestfailed', (request) => {
    console.log(`failed: ${request.method()} ${request.url()} ${request.failure()?.errorText ?? ''}`);
  });
  page.on('console', (message) => {
    console.log(`console ${message.type()}: ${message.text()}`);
  });
  await page.route(`${PAGES}**`, (route) => route.fulfill({ contentType: 'text/html', body: github.built }));
  await page.route('https://github.com/login/oauth/authorize**', async (route) => {
    const asked = new URL(route.request().url()).searchParams;
    github.asked.push(asked);
    expect.soft(asked.get('client_id')).toBe(CLIENT_ID);
    expect.soft(asked.get('redirect_uri')).toBe(`${github.worker}/callback`);
    expect.soft(asked.get('code_challenge_method')).toBe('S256');
    github.challenge = asked.get('code_challenge') ?? '';
    const back = `${github.worker}/callback?code=c1&state=${encodeURIComponent(asked.get('state') ?? '')}`;
    await follow(route, back);
  });
  // The Worker is a real server, so its calls go out; everything else outside this machine is stood in or refused.
  await page.route(`${github.worker}/**`, (route) => route.continue());
  // The page never calls GitHub itself: the Worker makes every call with the key it keeps (shyden-labs/hands-on#227).
  await page.route('https://api.github.com/**', async (route) => {
    github.pageCalls++;
    await route.abort('blockedbyclient');
  });
  await page.route('https://avatars.test/**', (route) => route.fulfill({ contentType: 'image/png', body: SQUARE }));
}

// A clear button by the player's name, not a text link in the footer (Shyden, 2026-12-14: "don't put the sign-in at
// the bottom of the page in just text. be more user friendly here").
const signIn = (player: Page) => player.locator('header').getByRole('button', { name: 'Sign in with GitHub' });
/**
 * Signs in and waits for the Worker's answer: it is three page loads (GitHub, the Worker, the page again), which a busy
 * runner took 5.2 s over, more than the 5 s a check of the screen waits (run 50468333957).
 */
async function goSignIn(player: Page, button = signIn(player)): Promise<void> {
  const answered = player.waitForResponse((answer) => new URL(answer.url()).pathname === '/token' && answer.request().method() === 'POST');
  await button.click();
  await answered;
}
const signOut = (player: Page) => player.locator('header').getByRole('button', { name: 'Sign out' });
// The edit icon sits on the picture itself (shyden-labs/hands-on#187).
const change = (player: Page) => player.locator('.faceWrap').getByRole('button', { name: 'Change picture' });
const editor = (player: Page) => player.getByRole('dialog', { name: 'Your picture and badge' });
const discard = (player: Page) => player.getByRole('alertdialog', { name: 'Discard changes?' });
/** Picks a picture with the dialog's own upload control, as a person does. */
async function upload(player: Page) {
  const choosing = player.waitForEvent('filechooser');
  await editor(player).getByText('Upload a picture').click();
  await (await choosing).setFiles({ name: 'me.png', mimeType: 'image/png', buffer: SQUARE });
}
const wearButtons = (player: Page) => player.getByRole('button', { name: /^Wear / });

test('only the signed-in owner can edit, and signing out takes the controls away', async ({ player }) => {
  const github = await standIn(player);
  await expect(change(player)).toBeHidden();
  await expect(wearButtons(player)).toHaveCount(0);
  await player.goto(`${PAGES}#edit`);
  await player.reload();
  await expect(change(player), '#edit is retired').toBeHidden();
  await expect(signIn(player)).toBeVisible();
  await expect(player.locator('header')).toContainText('Is this your page?');
  await expect(player.locator('footer').getByText(/Sign in/), 'no longer in the footer').toHaveCount(0);
  expect.soft((await signIn(player).boundingBox())?.height ?? 0, 'big enough to press').toBeGreaterThanOrEqual(44);
  expect.soft(await contrast(signIn(player)), 'the Sign in button').toBeGreaterThanOrEqual(4.5);
  expect.soft(await contrast(signIn(player), true), "the Sign in button's edge").toBeGreaterThanOrEqual(3);

  await goSignIn(player);
  await expect(signOut(player)).toBeVisible();
  // Who the owner is signed in as, with their GitHub picture.
  await expect(player.locator('header')).toContainText('Signed in as shyden-labs');
  await expect(player.locator('#who img')).toHaveAttribute('src', 'https://avatars.test/u/1');
  await expect(change(player), 'the controls appear with no reload').toBeVisible();
  expect(player.url(), 'the address keeps no code or state').toBe(PAGES);
  // The key stays with the Worker, sealed in a cookie no script can read (shyden-labs/hands-on#227).
  const kept = await player.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage), document.cookie]));
  expect(kept, 'no GitHub key in either storage or a readable cookie').not.toContain('ghu_');
  expect(github.cookieOnMe, "the browser kept the Worker's Partitioned cookie and sent it to /me").toBe(true);

  await wearButtons(player).first().click();
  await expect(player.locator('#badgeSaid')).toContainText('Now wearing');
  expect(github.saved, 'wearing needs no picture first').toEqual(['badge.txt']);

  await expect(player.getByRole('button', { name: 'Change picture' }), 'one way in: the icon, no separate button').toHaveCount(1);
  await expect(player.getByText('Upload a picture'), 'the upload waits inside the dialog').toBeHidden();
  await change(player).click();
  await expect(editor(player)).toBeVisible();
  await upload(player);
  await editor(player).getByRole('button', { name: 'Save picture' }).click();
  await expect(editor(player)).toBeHidden();
  await expect(player.locator('#face img'), 'the new picture shows').toHaveAttribute('src', /^data:image\/jpeg/);
  expect(github.saved).toEqual(['badge.txt', 'photo.jpg']);
  await expect(player.locator('#keyBox')).toHaveCount(0);

  for (const colorScheme of ['light', 'dark'] as const)
    await test.step(colorScheme, async () => {
      await player.emulateMedia({ colorScheme });
      expect.soft(await contrast(signOut(player))).toBeGreaterThanOrEqual(4.5);
    });

  await signOut(player).click();
  await expect(signIn(player)).toBeVisible();
  await expect(change(player)).toBeHidden();
  await expect(wearButtons(player)).toHaveCount(0);
  expect(github.revoked).toEqual(['ghu_owner']);
  expect(github.pageCalls, 'the page never called GitHub itself').toBe(0);
});

// The dialog follows WAI-ARIA's Dialog (Modal) pattern, and never closes by accident (shyden-labs/hands-on#187).
// The page's sign-in check (shyden-labs/hands-on#338): what this browser kept and what reached the Worker, read in a
// browser after a quit, where the stores cannot be read from outside.
test('the sign-in check says what the browser kept, signed in and signed out, in light and dark', async ({ player }) => {
  await standIn(player);
  const lines = player.getByRole('region', { name: 'Sign-in check' }).getByRole('listitem');
  await goSignIn(player);
  await expect(signOut(player)).toBeVisible();
  await player.goto(`${PAGES}#sign-in-check`);
  await player.reload();
  await expect(lines).toHaveText([
    /^Signed-in marker in this browser: kept, from \d{4}-\d\d-\d\dT/,
    /^Cookie at the sign-in Worker: kept, its sign-in ends \d{4}-\d\d-\d\dT/,
    'Storage access: granted',
  ]);
  await expect(signOut(player), 'the check leaves the sign-in working').toBeVisible();
  for (const colorScheme of ['light', 'dark'] as const)
    await test.step(colorScheme, async () => {
      await player.emulateMedia({ colorScheme });
      expect.soft(await contrast(lines.first()), `the check's text, ${colorScheme}`).toBeGreaterThanOrEqual(4.5);
    });

  await signOut(player).click();
  await expect(signIn(player)).toBeVisible();
  await player.reload();
  await expect(lines).toHaveText([
    'Signed-in marker in this browser: none',
    'Cookie at the sign-in Worker: none came',
    'Storage access: granted',
  ]);

  await player.goto(PAGES);
  await player.reload();
  await expect(player.getByRole('region', { name: 'Sign-in check' }), 'shown only when asked for').toBeHidden();
});

test('the picture dialog keeps focus inside and closes only on purpose', async ({ player }) => {
  // One journey making every check: 25.3 s in WebKit on GitHub's macOS runner (run 53244245658, 2027-01-02) against the 30 s default, with no
  // step hanging, so it gets Playwright's slow-test time (playwright.dev/docs/api/class-test#test-slow) (shyden-labs/hands-on#354).
  test.slow();
  const github = await standIn(player);
  await goSignIn(player);
  const said = editor(player).locator('#cropSaid');

  await change(player).click();
  await expect(editor(player)).toBeVisible();
  for (let press = 0; press < 15; press++) {
    await expect(editor(player).locator(':focus'), `focus stays inside after ${press} Tabs`).toHaveCount(1);
    await nextControl(player);
  }
  await player.mouse.click(4, 4);
  await expect(editor(player), 'a click outside never closes it').toBeVisible();
  await player.keyboard.press('Escape');
  await expect(editor(player), 'with no changes, Escape closes it at once').toBeHidden();
  await expect(discard(player)).toBeHidden();
  await expect(change(player), 'focus goes back to the icon').toBeFocused();

  await change(player).click();
  await editor(player).getByRole('button', { name: 'Cancel' }).click();
  await expect(editor(player), 'with no changes, Cancel closes it at once').toBeHidden();

  await change(player).click();
  await upload(player);
  await player.keyboard.press('Escape');
  await expect(discard(player), 'Escape asks first when there are changes').toBeVisible();
  await expect(editor(player)).toBeVisible();
  await discard(player).getByRole('button', { name: 'Keep editing' }).click();
  await expect(discard(player)).toBeHidden();
  await expect(editor(player), 'Keep editing keeps the changes open').toBeVisible();
  await editor(player).getByRole('slider', { name: 'Zoom' }).focus();
  await player.keyboard.press('ArrowRight');
  await expect(editor(player).locator('#zoomOut')).not.toHaveText('100%');
  await editor(player).getByRole('button', { name: 'Cancel' }).click();
  await expect(discard(player), 'Cancel asks first when there are changes').toBeVisible();
  await discard(player).getByRole('button', { name: 'Discard' }).click();
  await expect(discard(player)).toBeHidden();
  await expect(editor(player), 'only Discard closes it').toBeHidden();
  expect(github.saved, 'a discarded change is never saved').toEqual([]);

  for (const width of [375, 1440])
    for (const colorScheme of ['light', 'dark'] as const)
      await test.step(`${width} px, ${colorScheme}`, async () => {
        await player.setViewportSize({ width, height: 800 });
        await player.emulateMedia({ colorScheme });
        await expect(change(player)).toBeInViewport();
        expect.soft(await contrast(change(player)), 'the icon').toBeGreaterThanOrEqual(3);
        await change(player).click();
        await upload(player);
        await player.keyboard.press('Escape');
        await expect(discard(player)).toBeInViewport();
        expect.soft(await contrast(discard(player).getByRole('heading', { name: 'Discard changes?' }))).toBeGreaterThanOrEqual(4.5);
        for (const name of ['Keep editing', 'Discard'])
          expect.soft(await contrast(discard(player).getByRole('button', { name })), name).toBeGreaterThanOrEqual(4.5);
        await discard(player).getByRole('button', { name: 'Discard' }).click();
        await expect(editor(player)).toBeHidden();
      });

  github.refuseSaves = true;
  await change(player).click();
  await upload(player);
  await editor(player).getByRole('button', { name: 'Save picture' }).click();
  await expect(said, 'a failed save says why').toContainText('The picture was not saved');
  await expect(editor(player), 'a failed save keeps the dialog and its changes').toBeVisible();
});

// The badge is chosen where the picture is (Shyden, 2026-12-14: "when they click the little edit icon (to change their
// picture) they should also be able to equip any badges they have unlocked here (and also unequip)", shyden-labs/hands-on#224).
test('the edit button also wears a badge or takes it off, each saved on its own', async ({ player }) => {
  // One journey making every check: 25.6 s in WebKit on GitHub's macOS runner (run 53244245658, 2027-01-02) against the 30 s default, with no
  // step hanging, so it gets Playwright's slow-test time (playwright.dev/docs/api/class-test#test-slow) (shyden-labs/hands-on#354).
  test.slow();
  const github = await standIn(player);
  await goSignIn(player);
  await expect(change(player)).toBeVisible();
  const unlocked = await player.locator('#case .emblem.on b').allTextContents();
  const [first = ''] = unlocked;
  expect(await player.locator('#case .emblem:not(.on)').count(), 'some badges are still locked').toBeGreaterThan(0);
  const choices = editor(player).getByRole('group', { name: 'Badge' });
  const choice = (name: string) => choices.getByRole('button', { name, exact: true });
  const worn = player.locator('.faceWrap #worn');
  const said = editor(player).locator('#wearSaid');

  await change(player).click();
  await expect(choices.getByRole('button'), 'No badge, then every unlocked badge and no locked one').toHaveText(['No badge', ...unlocked]);
  // Grouped like the medals, each under a heading, with no heading for a section with nothing unlocked (shyden-labs/hands-on#43).
  const headings = choices.getByRole('heading', { level: 4 });
  await expect(headings.first()).toHaveText('Progress');
  for (const heading of await headings.all())
    await expect(choices.getByRole('group', { name: await heading.innerText() }).getByRole('button')).not.toHaveCount(0);
  for (const colorScheme of ['light', 'dark'] as const) {
    await player.emulateMedia({ colorScheme });
    expect.soft(await contrast(headings.first()), `a section heading in ${colorScheme} mode`).toBeGreaterThanOrEqual(4.5);
  }
  await expect(choice('No badge')).toHaveAttribute('aria-pressed', 'true');
  await choice(first).click();
  await expect(said).toHaveText(`Now wearing ${first}.`);
  await expect(choice(first)).toHaveAttribute('aria-pressed', 'true');
  await expect(choice('No badge')).toHaveAttribute('aria-pressed', 'false');
  expect(github.saved, 'the badge is saved, and no picture').toEqual(['badge.txt']);
  await player.keyboard.press('Escape');
  await expect(editor(player), 'a badge is already saved, so closing asks nothing').toBeHidden();
  await expect(worn).toHaveAttribute('alt', `Wearing the ${first} badge`);

  await player.reload();
  await expect(worn, 'still worn after a reload').toHaveAttribute('alt', `Wearing the ${first} badge`);
  await change(player).click();
  await expect(choice(first)).toHaveAttribute('aria-pressed', 'true');

  for (const width of [375, 1440])
    for (const colorScheme of ['light', 'dark'] as const)
      await test.step(`${width} px, ${colorScheme}`, async () => {
        await player.setViewportSize({ width, height: 800 });
        await player.emulateMedia({ colorScheme });
        for (const name of ['No badge', first]) {
          expect.soft(await contrast(choice(name)), `${name}, its words`).toBeGreaterThanOrEqual(4.5);
          expect.soft(await contrast(choice(name), true), `${name}, its edge`).toBeGreaterThanOrEqual(3);
          expect.soft((await choice(name).boundingBox())?.height ?? 0, `${name}, big enough to press`).toBeGreaterThanOrEqual(44);
        }
        const sideways = await editor(player).evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth);
        expect.soft(sideways, 'nothing runs off the side').toBeLessThanOrEqual(0);
      });

  await choice('No badge').focus();
  await player.keyboard.press('Enter');
  await expect(said).toHaveText('Badge taken off.');
  await expect(choice('No badge'), 'the keyboard stays where it was').toBeFocused();
  await expect(choice('No badge')).toHaveAttribute('aria-pressed', 'true');
  await player.keyboard.press('Escape');
  await player.reload();
  await expect(change(player)).toBeVisible();
  await expect(worn, 'still off after a reload').toBeHidden();

  github.refuseSaves = true;
  await change(player).click();
  await choice(first).click();
  await expect(said, 'a failed save says why').toContainText('That was not saved');
  await expect(choice(first), 'and is not shown as worn').toHaveAttribute('aria-pressed', 'false');
  await expect(worn).toBeHidden();
});

// Another account is told so, without being named (Shyden, 2026-12-14, "Don't name it"), and offered the owner's.
test('another account stays a visitor, and is offered to sign in as the owner', async ({ player }) => {
  const github = await standIn(player, { login: 'someone-else' });
  await goSignIn(player);
  await expect(player.locator('header')).toContainText("That GitHub account isn't shyden-labs's.");
  await expect(player.locator('header')).not.toContainText('someone-else');
  await expect(change(player)).toBeHidden();
  await expect(wearButtons(player)).toHaveCount(0);
  const again = player.locator('header').getByRole('button', { name: 'Sign in as shyden-labs' });
  expect.soft(await contrast(again), 'the Sign in as button').toBeGreaterThanOrEqual(4.5);
  await goSignIn(player, again);
  // GitHub's account chooser, suggesting the owner.
  await expect.poll(() => github.asked.length).toBe(2);
  expect(github.asked[1]?.get('login')).toBe('shyden-labs');
  expect(github.asked[1]?.get('prompt')).toBe('select_account');
  await expect(player.locator('header')).toContainText("That GitHub account isn't shyden-labs's.");
});

// A reload asks GitHub again, never trusting the kept sign-in (Shyden, 2026-12-14: "refresh means refresh").
test('a reload asks GitHub again: still signed in while GitHub takes the token, signed out once it does not', async ({ player }) => {
  const github = await standIn(player);
  await goSignIn(player);
  await expect(signOut(player)).toBeVisible();
  // Requests the test answers itself are not in the page's performance timeline, so GitHub's stand-in counts them.
  const before = github.whoAsks;
  // Each reload shows the kept sign-in, then checks it with GitHub.
  const check = () => player.waitForResponse((answer) => answer.url().endsWith('&check=1'));

  const first = check();
  await player.reload();
  await expect.poll(() => github.whoAsks, 'the reload asked GitHub who is signed in').toBeGreaterThan(before);
  await expect(signOut(player)).toBeVisible();
  await expect(change(player)).toBeVisible();
  // Read before the next reload, so the next wait cannot meet this load's answer.
  await first;

  // Who is signed in shows once /me answers, before the picture, badge and last look have loaded: waiting for them
  // made a signed-in load take 10 s on DEV (shyden-labs/hands-on#230, moved to shyden-labs/hands-on#227).
  let release = () => {};
  github.filesHeld = new Promise((done) => (release = done));
  // This load's own check with GitHub is answered before GitHub starts saying no, so the no meets the next load.
  const checked = check();
  await player.reload();
  await expect(signOut(player), 'signed in shows while the files still load').toBeVisible();
  await checked;
  await expect(player.locator('#whoName')).toHaveText('shyden-labs');
  await expect(signIn(player)).toBeHidden();
  // Every file of this load is read before GitHub starts saying no, so the no meets the next load. Waited for from here,
  // while they are still held: the load before may have had its last one on the way.
  const read = player.waitForResponse((answer) => answer.url().endsWith('name=seen.json'));
  release();
  github.filesHeld = null;
  await expect(change(player)).toBeVisible();
  await read;

  github.accepts = false;
  await player.reload();
  await expect(signIn(player)).toBeVisible();
  await expect(change(player)).toBeHidden();
  await expect(wearButtons(player)).toHaveCount(0);
  await expect(player.locator('#whoIs'), 'no "Signed in as" once GitHub says no').toBeHidden();
  await expect(player.locator('#signSaid')).toHaveText('Your GitHub sign-in has ended. Sign in again to make changes.');
});

// A reload shows the kept sign-in at once, then asks GitHub, and signs out the moment GitHub says no: fast, and a
// refresh still means refresh (Shyden, 2026-12-17, stale-while-revalidate, RFC 5861; shyden-labs/hands-on#230).
test('a reload shows the kept sign-in before GitHub answers, then signs out at once when GitHub says no', async ({ player }) => {
  const github = await standIn(player);
  await goSignIn(player);
  await expect(signOut(player)).toBeVisible();

  let release = () => {};
  github.whoHeld = new Promise((done) => (release = done));
  const before = github.whoAsks;
  // The fonts' stylesheet is held back, as on a slow connection, and the page's own scripts wait for it. Who is signed in
  // is asked all the same: "within a second" is timed from when the page starts loading (Shyden, 2026-12-17, web.dev's
  // RAIL; shyden-labs/hands-on#230).
  let sendFonts = () => {};
  const fontsHeld = new Promise<void>((done) => (sendFonts = done));
  await player.route('https://fonts.googleapis.com/**', async (route) => {
    await fontsHeld;
    await route.fulfill({ contentType: 'text/css', body: '' });
  });
  // The check with GitHub that follows is not counted: WebKit runs the page's module script without waiting for the
  // stylesheet, so it has already sent it by now.
  const asksNow = () => github.workerSaw.filter((seen) => seen === 'GET /me').length;
  const asksBefore = asksNow();
  await player.reload({ waitUntil: 'commit' });
  await expect.poll(asksNow, 'who is signed in is asked while the page is still arriving').toBe(asksBefore + 1);
  sendFonts();
  await expect(signOut(player), 'signed in shows while GitHub has not answered').toBeVisible();
  await expect(player.locator('#whoName')).toHaveText('shyden-labs');
  await expect.poll(() => github.whoAsks, 'the reload still asked GitHub who is signed in').toBeGreaterThan(before);

  github.accepts = false;
  release();
  github.whoHeld = null;
  await expect(signIn(player), 'GitHub said no: signed out without another reload').toBeVisible();
  await expect(change(player)).toBeHidden();
  await expect(wearButtons(player)).toHaveCount(0);
  await expect(player.locator('#signSaid')).toHaveText('Your GitHub sign-in has ended. Sign in again to make changes.');
});

// GitHub still takes the token, but the account no longer owns the copy: a reload must not keep the old controls.
test('a reload signs out an account that no longer owns the copy, though GitHub still takes its token', async ({ player }) => {
  const github = await standIn(player);
  await goSignIn(player);
  await expect(change(player)).toBeVisible();
  github.login = 'someone-else';
  await player.reload();
  await expect(signIn(player)).toBeVisible();
  await expect(change(player)).toBeHidden();
  await expect(wearButtons(player)).toHaveCount(0);
  await expect(player.locator('#whoIs')).toBeHidden();
  await expect(player.locator('#signSaid')).toHaveText('Your GitHub sign-in has ended. Sign in again to make changes.');
});

// One sign-in covers every tab of the browser, and Sign out ends it in every tab (Shyden, 2026-12-14: "i had 2 tabs.
// one that was signed in, one that wasn't. when i refreshed both, they both remained in thier current state").
test('a sign-in covers every tab of the browser, and Sign out ends it in every tab', async ({ player }) => {
  // Two tabs in one journey: 26.0 s in WebKit on GitHub's macOS runner (run 53244245658, 2027-01-02) against the 30 s default, with no
  // step hanging, so it gets Playwright's slow-test time (playwright.dev/docs/api/class-test#test-slow) (shyden-labs/hands-on#354).
  test.slow();
  const github = await standIn(player);
  const other = await player.context().newPage();
  await serve(other, github);
  await other.goto(PAGES);
  await expect(signIn(other)).toBeVisible();
  // The other tab's own reload takes a second, as on a slow connection, so a reload by the test lands while the tab
  // is still reloading itself (shyden-labs/hands-on#271: Edge refused such a reload, "Not attached to an active page").
  await other.route(`${PAGES}**`, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    await route.fallback();
  });

  // The other tab reloads itself when the sign-in changes; it is reloaded again only once that load has finished.
  const signedInThere = other.waitForEvent('load');
  await goSignIn(player);
  await expect(signOut(player)).toBeVisible();
  // The signed-in tab leaves a marker; the other tab reloads on it, asking the Worker who is signed in.
  await signedInThere;
  await expect(signOut(other), 'the other tab is signed in too, with no reload by hand').toBeVisible();
  await other.reload();
  await expect(signOut(other), 'the other tab, refreshed, is signed in too').toBeVisible();
  await expect(change(other)).toBeVisible();
  for (const tab of [player, other]) await expect(tab.locator('header')).toContainText('Signed in as shyden-labs');

  const signedOutThere = other.waitForEvent('load');
  await signOut(player).click();
  await signedOutThere;
  await expect(signIn(other), 'signing out in one tab signs out the other at once').toBeVisible();
  await expect(change(other)).toBeHidden();
  expect(github.workerSaw, 'the Worker was asked to sign out').toContain('POST /revoke');
  expect(github.revoked).toEqual(['ghu_owner']);
  for (const tab of [player, other]) {
    await tab.reload();
    await expect(signIn(tab), 'every tab stays signed out').toBeVisible();
  }
  await other.close();
});

// GitHub's keys last 8 hours and each refresh token works once: two tabs renewing at the same moment would spend one
// token twice and sign one tab out, so the Worker's calls queue on one lock per copy (shyden-labs/hands-on#227).
test('a key near its end is renewed once, and both tabs stay signed in', async ({ player }) => {
  // Every key lasts 30 s, under the Worker's 60 s margin, so every call renews it first.
  const github = await standIn(player, { expiresIn: 30 });
  const other = await player.context().newPage();
  await serve(other, github);
  await other.goto(PAGES);
  // Both tabs are reloaded only once they have read the owner's last file: every call here renews the key, and a reload
  // that cuts off an answer loses the renewed one, which is not what this checks.
  const settled = [player, other].map((tab) => tab.waitForResponse((answer) => answer.url().endsWith('name=seen.json')));
  await goSignIn(player);
  await Promise.all(settled);
  await expect(signOut(other)).toBeVisible();
  const before = github.renewed;
  await Promise.all([player.reload(), other.reload()]);
  for (const tab of [player, other]) {
    await expect(signOut(tab), 'both tabs stay signed in').toBeVisible();
    await expect(change(tab)).toBeVisible();
  }
  expect(github.renewed, 'each reload renewed the key').toBeGreaterThanOrEqual(before + 2);
  expect(github.reused, 'no refresh token was spent twice').toBe(0);
  expect(github.pageCalls).toBe(0);
  await other.close();
});

// Each refresh token works once, so a reload that cuts off the answer carrying a renewed key leaves the browser with a
// spent one; the Worker gives that renewal again for 30 seconds (shyden-labs/hands-on#283).
test('a page load cut off while the key is renewed leaves the owner signed in', async ({ player }) => {
  // Every key lasts 30 s, under the Worker's 60 s margin, so every call renews it first.
  const github = await standIn(player, { expiresIn: 30 });
  const settled = player.waitForResponse((answer) => answer.url().endsWith('name=seen.json'));
  await goSignIn(player);
  await settled;
  const [asks, renewed] = [github.whoAsks, github.renewed];
  let answer = () => {};
  github.whoHeld = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await player.reload();
  await expect.poll(() => github.whoAsks, 'the key is renewed and the answer is on hold').toBe(asks + 1);
  expect(github.renewed).toBeGreaterThan(renewed);
  github.whoHeld = null;
  const next = player.waitForResponse((reply) => new URL(reply.url()).pathname === '/me' && reply.request().method() === 'GET');
  await player.reload();
  answer();
  expect((await next).status(), 'the next load is still signed in').toBe(200);
  await expect(change(player)).toBeVisible();
  await expect(signOut(player)).toBeVisible();
  expect(github.reused, 'no refresh token was spent twice').toBe(0);
});

// GitHub not reached is not GitHub saying no: the sign-in is kept, though no controls show until it is checked.
test('a reload while GitHub cannot be reached keeps the sign-in, showing no controls, and says so', async ({ player }) => {
  const github = await standIn(player);
  await goSignIn(player);
  await expect(signOut(player)).toBeVisible();
  github.reachable = false;
  await player.reload();
  await expect(change(player)).toBeHidden();
  await expect(player.locator('#whoIs')).toBeHidden();
  await expect(player.locator('#signSaid')).toHaveText('GitHub could not be reached to check your sign-in. Refresh to try again.');
  github.reachable = true;
  await player.reload();
  await expect(signOut(player), 'the kept sign-in is good again once GitHub answers').toBeVisible();
  await expect(change(player)).toBeVisible();
});

test('a refused token signs the owner out, saying why', async ({ player }) => {
  await standIn(player, { refuseSaves: true });
  await goSignIn(player);
  await wearButtons(player).first().click();
  await expect(player.locator('#signSaid')).toHaveText('GitHub signed you out. Sign in again to save.');
  await expect(signIn(player)).toBeVisible();
  await expect(change(player)).toBeHidden();
});

// The claude.ai copy is built with no repository and shown in a sandboxed frame, where reading storage throws: the
// page still works there, with no Sign in link (shyden-labs/hands-on#185).
test('a page with no repository works in a sandboxed frame, offering no sign-in', async ({ player }) => {
  // Any uncaught error in the frame is written on its page, where the test reads it.
  const record = `<script>addEventListener('error', (e) => (document.documentElement.dataset.errors = (document.documentElement.dataset.errors ?? '') + e.message + ' | '));</script>`;
  const built = readFileSync(fileURLToPath(player.url()), 'utf8')
    .replaceAll('"repo":"shyden-labs/hands-on"', '"repo":""')
    .replace('<head>', `<head>${record}`);
  expect(built, 'the page was built with its repository').toContain('"repo":""');
  await player.route(`${PAGES}**`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: new URL(route.request().url()).pathname === '/frame' ? `<iframe sandbox="allow-scripts" src="${PAGES}"></iframe>` : built,
    }),
  );
  await player.goto(`${PAGES}frame`);
  const frame = player.frameLocator('iframe');
  await expect(frame.getByRole('heading', { name: 'Badges' })).toBeVisible();
  await expect(frame.getByRole('button', { name: 'Sign in with GitHub' })).toBeHidden();
  await expect(frame.locator('#case')).not.toBeEmpty();
  await expect(frame.locator('html'), 'no script failed in the frame').not.toHaveAttribute('data-errors');
});
