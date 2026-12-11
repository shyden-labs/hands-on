import { describe, expect, it } from 'vitest';
import { pageStore } from '../../../game/store.ts';

/** Stands in for GitHub: gives each reply in turn, and keeps what was asked. */
function github(...replies: [status: number, body?: unknown][]) {
  const asked: { url: string; method: string; body: unknown; key: string | null }[] = [];
  const ask = (url: string, { method = 'GET', body, headers }: { method?: string; body?: string; headers: Record<string, string> }) => {
    asked.push({ url, method, body: body && JSON.parse(body), key: headers['Authorization'] ?? null });
    const [status, reply = {}] = replies.shift() ?? [500];
    return Promise.resolve({ ok: status < 300, status, json: () => Promise.resolve(reply) });
  };
  return { asked, store: pageStore({ repo: 'me/hands-on', key: 'k1', ask }) };
}
const FILE = 'https://api.github.com/repos/me/hands-on/contents/photo.jpg';

describe('saving from the page', () => {
  it('reads a file from the results branch with the key', async () => {
    const { asked, store } = github([200, { sha: 's1', content: 'YW\nJj\n' }]);
    expect(await store.read('photo.jpg')).toBe('YWJj');
    expect(asked).toEqual([{ url: `${FILE}?ref=results`, method: 'GET', body: undefined, key: 'Bearer k1' }]);
  });
  it('reads a file that is not there as nothing', async () => {
    expect(await github([404]).store.read('photo.jpg')).toBeUndefined();
  });
  it('replaces the file that is there', async () => {
    const { asked, store } = github([200, { sha: 's1', content: '' }], [200]);
    await store.save('photo.jpg', 'YWJj');
    expect(asked[1]).toEqual({
      url: FILE,
      method: 'PUT',
      key: 'Bearer k1',
      body: { message: 'Save photo.jpg from the page', content: 'YWJj', branch: 'results', sha: 's1' },
    });
  });
  it('adds a file that is not there', async () => {
    const { asked, store } = github([404], [201]);
    await store.save('photo.jpg', 'YWJj');
    expect(asked[1]?.body).not.toHaveProperty('sha');
  });
  it('saves one file at a time, as GitHub refuses two at once', async () => {
    const { asked, store } = github([404], [201], [404], [201]);
    await Promise.all([store.save('photo.jpg', 'YQ=='), store.save('badge.txt', 'Yg==')]);
    expect(asked.map(({ method, url }) => `${method} ${String(url.split(/[/?]/).at(method === 'GET' ? -2 : -1))}`)).toEqual([
      'GET photo.jpg',
      'PUT photo.jpg',
      'GET badge.txt',
      'PUT badge.txt',
    ]);
  });
  it('still saves after a save that failed', async () => {
    const { store } = github([500], [404], [201]);
    await expect(store.save('photo.jpg', 'YQ==')).rejects.toThrow('GitHub answered 500');
    await expect(store.save('photo.jpg', 'YQ==')).resolves.toBeUndefined();
  });
  it.each([401, 403])('says the key was not accepted when GitHub answers %i', async (status) => {
    await expect(github([status]).store.read('photo.jpg')).rejects.toThrow('GitHub did not accept the key');
  });
  it('says the key was not accepted when it may read but not write', async () => {
    await expect(github([404], [403]).store.save('photo.jpg', 'YQ==')).rejects.toThrow('GitHub did not accept the key');
  });
  it('says nothing is published yet when there is no results branch', async () => {
    await expect(github([404], [404]).store.save('photo.jpg', 'YQ==')).rejects.toThrow('nothing has been published yet');
  });
});
