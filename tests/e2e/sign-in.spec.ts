// Sign in with GitHub on a copy's page (shyden-labs/hands-on#185; plan docs/superpowers/plans/2026-12-13-sign-in-with-github.md,
// Task 5). The real Worker (workers/sign-in/sign-in.ts) answers on https://sign-in.test, in this process; GitHub is
// stood in, in the browser and for the Worker. The page is served from https://pages.test, as GitHub Pages serves a
// copy, so CORS sees a real origin.
import { createHash, generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page, Route } from '@playwright/test';
import { handle, type Env } from '../../workers/sign-in/sign-in.ts';
import { contrast, expect, test } from './player.ts';

const PAGES = 'https://pages.test/';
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
  /** The built page, served to every tab. */
  built: string;
  refuseSaves: boolean;
  challenge: string;
  saved: string[];
  /** What each saved file holds, in base64, as GitHub gives it back after a reload. */
  files: Map<string, string>;
  revoked: string[];
}

/** GitHub as the Worker meets it: the app's own calls, the code swap and the revoke. */
const forWorker = (github: GitHub) => async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = new Request(input, init);
  const { pathname } = new URL(request.url);
  const json = (body: unknown, status = 200) => Response.json(body, { status });
  if (request.url.startsWith('https://github.com/login/oauth/access_token')) {
    const sent = new URLSearchParams(await request.text());
    const verified =
      base64url(
        createHash('sha256')
          .update(sent.get('code_verifier') ?? '')
          .digest(),
      ) === github.challenge;
    return verified && sent.get('code') === 'c1' ? json({ access_token: 'ghu_owner' }) : json({ error: 'bad_verification_code' });
  }
  if (pathname === '/repos/shyden-labs/hands-on/installation') return json({ id: 7 });
  if (pathname === '/app/installations/7/access_tokens') return json({ token: 'ghs_app' }, 201);
  if (pathname === '/repos/shyden-labs/hands-on/pages') return json({ html_url: PAGES });
  // The Worker gives the token only to someone who can write to the copy.
  if (pathname === '/repos/shyden-labs/hands-on')
    return json({ permissions: { admin: github.login === 'shyden-labs', push: github.login === 'shyden-labs' } });
  if (pathname === `/applications/${CLIENT_ID}/token` && request.method === 'DELETE') {
    github.revoked.push(((await request.json()) as { access_token: string }).access_token);
    return new Response(null, { status: 204 });
  }
  return json({ message: 'Not Found' }, 404);
};

/**
 * Sends the browser on to an address. A 302 fulfilled here is followed by the browser but its next request is not
 * routed (measured on CI, run 49123328622: ERR_NAME_NOT_RESOLVED for sign-in.test), so the redirect is a page that
 * navigates on; the Worker's own 302 and its Location are pinned by tests/unit/sign-in-worker.test.ts.
 */
const follow = (route: Route, location: string) =>
  route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(location)})</script>` });

/** Stands in for GitHub and the Worker, and opens the built page at https://pages.test, as GitHub Pages serves a copy. */
async function standIn(player: Page, over: Partial<GitHub> = {}): Promise<GitHub> {
  const github: GitHub = {
    login: 'shyden-labs',
    reachable: true,
    built: readFileSync(fileURLToPath(player.url()), 'utf8'),
    asked: [],
    accepts: true,
    whoAsks: 0,
    refuseSaves: false,
    challenge: '',
    saved: [],
    files: new Map(),
    revoked: [],
    ...over,
  };
  await serve(player, github);
  await player.goto(PAGES);
  return github;
}

/** Serves the built page and stands in for GitHub and the Worker on one tab; a second tab is served the same way.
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
    expect.soft(asked.get('redirect_uri')).toBe(`${WORKER}/callback`);
    expect.soft(asked.get('code_challenge_method')).toBe('S256');
    github.challenge = asked.get('code_challenge') ?? '';
    const back = `${WORKER}/callback?code=c1&state=${encodeURIComponent(asked.get('state') ?? '')}`;
    await follow(route, back);
  });
  await page.route(`${WORKER}/**`, async (route: Route) => {
    const asked = route.request();
    try {
      const request = new Request(asked.url(), {
        method: asked.method(),
        headers: await asked.allHeaders(),
        body: asked.postData() ?? null,
      });
      const env: Env = { CLIENT_ID, CLIENT_SECRET: 'secret', APP_ID: '1', APP_KEY };
      const answer = await handle(request, env, forWorker(github));
      console.log(`worker: ${asked.method()} ${asked.url()} -> ${answer.status} ${answer.headers.get('location') ?? ''}`);
      const location = answer.headers.get('location');
      if (answer.status === 302 && location) await follow(route, location);
      else
        await route.fulfill({
          status: answer.status,
          headers: Object.fromEntries(answer.headers),
          body: Buffer.from(await answer.arrayBuffer()),
        });
    } catch (error) {
      // A failure here is named in the test's output, never a hung request.
      console.log(`worker: ${asked.method()} ${asked.url()} threw ${(error as Error).stack ?? String(error)}`);
      await route.fulfill({ status: 500, body: String(error) });
    }
  });
  // GitHub's API, as the page meets it. Real GitHub answers a page's cross-origin call with CORS headers, so this does.
  await page.route('https://api.github.com/**', async (route) => {
    const asked = route.request();
    const { pathname } = new URL(asked.url());
    const reply = (status: number, json: unknown) =>
      route.fulfill({
        status,
        json,
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization, Content-Type, Accept' },
      });
    if (!github.reachable) return route.abort('internetdisconnected');
    if (asked.method() === 'OPTIONS') return reply(204, {});
    // Who the owner is signed in as, which the page shows (Shyden, 2026-12-14).
    if (asked.method() === 'GET' && pathname === '/user') github.whoAsks++;
    if (asked.method() === 'GET' && !github.accepts) return reply(401, { message: 'Bad credentials' });
    if (asked.method() === 'GET' && pathname === '/user')
      return reply(200, { login: github.login, avatar_url: 'https://avatars.test/u/1' });
    // Whether the account owns the copy: asked again on every load.
    if (asked.method() === 'GET' && pathname === '/repos/shyden-labs/hands-on')
      return reply(200, { permissions: { admin: github.login === 'shyden-labs', push: github.login === 'shyden-labs' } });
    const name = pathname.split('/').at(-1) ?? '';
    const held = github.files.get(name);
    if (asked.method() === 'GET' && held !== undefined) return reply(200, { sha: 'abc', content: held });
    if (asked.method() === 'PUT') {
      if (github.refuseSaves) return reply(401, { message: 'Bad credentials' });
      github.files.set(name, (asked.postDataJSON() as { content: string }).content);
      // The owner's last look (seen.json) is saved a few seconds after any change; this journey checks the others.
      if (name !== 'seen.json') github.saved.push(name);
      return reply(201, {});
    }
    return reply(404, { message: 'Not Found' });
  });
  await page.route('https://avatars.test/**', (route) => route.fulfill({ contentType: 'image/png', body: SQUARE }));
}

// A clear button by the player's name, not a text link in the footer (Shyden, 2026-12-14: "don't put the sign-in at
// the bottom of the page in just text. be more user friendly here").
const signIn = (player: Page) => player.locator('header').getByRole('button', { name: 'Sign in with GitHub' });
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

  await signIn(player).click();
  await expect(signOut(player)).toBeVisible();
  // Who the owner is signed in as, with their GitHub picture.
  await expect(player.locator('header')).toContainText('Signed in as shyden-labs');
  await expect(player.locator('#who img')).toHaveAttribute('src', 'https://avatars.test/u/1');
  await expect(change(player), 'the controls appear with no reload').toBeVisible();
  expect(player.url(), 'the address keeps no code or state').toBe(PAGES);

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
});

// The dialog follows WAI-ARIA's Dialog (Modal) pattern, and never closes by accident (shyden-labs/hands-on#187).
test('the picture dialog keeps focus inside and closes only on purpose', async ({ player }) => {
  const github = await standIn(player);
  await signIn(player).click();
  const said = editor(player).locator('#cropSaid');

  await change(player).click();
  await expect(editor(player)).toBeVisible();
  for (let press = 0; press < 15; press++) {
    await expect(editor(player).locator(':focus'), `focus stays inside after ${press} Tabs`).toHaveCount(1);
    await player.keyboard.press('Tab');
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
  const github = await standIn(player);
  await signIn(player).click();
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
  await signIn(player).click();
  await expect(player.locator('header')).toContainText("That GitHub account isn't shyden-labs's.");
  await expect(player.locator('header')).not.toContainText('someone-else');
  await expect(change(player)).toBeHidden();
  await expect(wearButtons(player)).toHaveCount(0);
  const again = player.locator('header').getByRole('button', { name: 'Sign in as shyden-labs' });
  expect.soft(await contrast(again), 'the Sign in as button').toBeGreaterThanOrEqual(4.5);
  await again.click();
  // GitHub's account chooser, suggesting the owner.
  await expect.poll(() => github.asked.length).toBe(2);
  expect(github.asked[1]?.get('login')).toBe('shyden-labs');
  expect(github.asked[1]?.get('prompt')).toBe('select_account');
  await expect(player.locator('header')).toContainText("That GitHub account isn't shyden-labs's.");
});

// A reload asks GitHub again, never trusting the kept sign-in (Shyden, 2026-12-14: "refresh means refresh").
test('a reload asks GitHub again: still signed in while GitHub takes the token, signed out once it does not', async ({ player }) => {
  const github = await standIn(player);
  await signIn(player).click();
  await expect(signOut(player)).toBeVisible();
  // Requests the test answers itself are not in the page's performance timeline, so GitHub's stand-in counts them.
  const before = github.whoAsks;

  await player.reload();
  await expect.poll(() => github.whoAsks, 'the reload asked GitHub who is signed in').toBeGreaterThan(before);
  await expect(signOut(player)).toBeVisible();
  await expect(change(player)).toBeVisible();

  github.accepts = false;
  await player.reload();
  await expect(signIn(player)).toBeVisible();
  await expect(change(player)).toBeHidden();
  await expect(wearButtons(player)).toHaveCount(0);
  await expect(player.locator('#whoIs'), 'no "Signed in as" once GitHub says no').toBeHidden();
  await expect(player.locator('#signSaid')).toHaveText('Your GitHub sign-in has ended. Sign in again to make changes.');
});

// GitHub still takes the token, but the account no longer owns the copy: a reload must not keep the old controls.
test('a reload signs out an account that no longer owns the copy, though GitHub still takes its token', async ({ player }) => {
  const github = await standIn(player);
  await signIn(player).click();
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
  await signIn(player).click();
  await expect(signOut(player)).toBeVisible();
  await signedInThere;
  await expect(signOut(other), 'signing in in one tab signs in the other at once').toBeVisible();
  await other.reload();
  await expect(signOut(other), 'the other tab, refreshed, is signed in too').toBeVisible();
  await expect(change(other)).toBeVisible();

  const signedOutThere = other.waitForEvent('load');
  await signOut(player).click();
  await signedOutThere;
  await expect(signIn(other), 'signing out in one tab signs out the other at once').toBeVisible();
  await expect(change(other)).toBeHidden();
  await other.reload();
  await expect(signIn(other)).toBeVisible();
  await other.close();
});

// GitHub not reached is not GitHub saying no: the sign-in is kept, though no controls show until it is checked.
test('a reload while GitHub cannot be reached keeps the sign-in, showing no controls, and says so', async ({ player }) => {
  const github = await standIn(player);
  await signIn(player).click();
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
  await signIn(player).click();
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
    .replace('"repo":"shyden-labs/hands-on"', '"repo":""')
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
