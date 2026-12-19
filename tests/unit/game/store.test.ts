import { describe, expect, it } from 'vitest';
import { pageStore } from '../../../game/store.ts';

// The page's own files, read and saved through the sign-in Worker with the copy's cookie (shyden-labs/hands-on#227; plan
// docs/superpowers/plans/2026-12-14-sign-in-cookie.md, Task 4): the page holds no key.
const WORKER = 'https://sign-in.test';
const FILE = `${WORKER}/file?repo=me/hands-on&name=photo.jpg`;

/** Stands in for the Worker: gives each reply in turn, and keeps what was asked. */
function signIn(...replies: [status: number, body?: unknown][]) {
  const asked: { url: string; method: string; body: unknown }[] = [];
  const ask = (url: RequestInfo | URL, init?: RequestInit) => {
    asked.push({
      url: url instanceof Request ? url.url : url.toString(),
      method: init?.method ?? 'GET',
      body: init?.body && JSON.parse(init.body as string),
    });
    const [status, reply] = replies.shift() ?? [500];
    return Promise.resolve(reply === undefined ? new Response(null, { status }) : Response.json(reply, { status }));
  };
  return { asked, store: pageStore({ worker: WORKER, repo: 'me/hands-on', ask }) };
}

describe('saving from the page', () => {
  it('reads a file through /file', async () => {
    const { asked, store } = signIn([200, { content: 'YWJj' }]);
    expect(await store.read('photo.jpg')).toBe('YWJj');
    expect(asked).toEqual([{ url: FILE, method: 'GET', body: undefined }]);
  });
  it('reads a file that is not there as nothing', async () => {
    expect(await signIn([404]).store.read('photo.jpg')).toBeUndefined();
  });
  it('the store saves through /file', async () => {
    const { asked, store } = signIn([204]);
    await store.save('photo.jpg', 'YWJj');
    expect(asked).toEqual([{ url: FILE, method: 'PUT', body: { content: 'YWJj' } }]);
  });
  it('saves one file at a time, as GitHub refuses two at once', async () => {
    const asked: string[] = [];
    let finish: (reply: Response) => void = () => undefined;
    const ask = (url: RequestInfo | URL) => {
      asked.push((url instanceof Request ? url.url : url.toString()).split('name=')[1] ?? '');
      return asked.length === 1 ? new Promise<Response>((done) => (finish = done)) : Promise.resolve(new Response(null, { status: 204 }));
    };
    const store = pageStore({ worker: WORKER, repo: 'me/hands-on', ask });
    const first = store.save('photo.jpg', 'YQ==');
    const second = store.save('badge.txt', 'Yg==');
    await new Promise((settle) => setTimeout(settle, 0));
    expect(asked, 'the second save waits for the first').toEqual(['photo.jpg']);
    finish(new Response(null, { status: 204 }));
    await Promise.all([first, second]);
    expect(asked).toEqual(['photo.jpg', 'badge.txt']);
  });
  it('still saves after a save that failed', async () => {
    const { store } = signIn([500], [204]);
    await expect(store.save('photo.jpg', 'YQ==')).rejects.toThrow('GitHub answered 500');
    await expect(store.save('photo.jpg', 'YQ==')).resolves.toBeUndefined();
  });
  it.each([
    ['reading', (s: ReturnType<typeof pageStore>) => s.read('photo.jpg')],
    ['saving', (s: ReturnType<typeof pageStore>) => s.save('photo.jpg', 'YQ==')],
  ])('says the sign-in was refused when signed out while %s', async (_case, use) => {
    await expect(use(signIn([401, { error: 'signed_out' }]).store)).rejects.toMatchObject({ refused: true });
  });
  it('says GitHub could not be reached when the Worker cannot reach it', async () => {
    await expect(signIn([502, { error: 'unreachable' }]).store.read('photo.jpg')).rejects.toThrow('GitHub could not be reached');
  });
  it('says nothing is published yet when there is no results branch', async () => {
    await expect(signIn([404, { error: 'nothing has been published yet.' }]).store.save('photo.jpg', 'YQ==')).rejects.toThrow(
      'nothing has been published yet',
    );
  });
});
