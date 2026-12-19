// The sign-in Worker's cookie (shyden-labs/hands-on#227; spec docs/superpowers/specs/2026-12-14-sign-in-cookie-design.md).
// The owner's GitHub keys, sealed with AES-256-GCM so only the Worker can read them, with the copy's owner/repo as the
// additional data so a cookie sealed for one copy opens for no other. One cookie per copy: two copies of one owner share a
// site, so they share the browser's partition, and must never mix.

/** The owner's GitHub keys; the expiries are epoch milliseconds. */
export interface Keys {
  access: string;
  accessExpires: number;
  refresh: string;
  refreshExpires: number;
}

const IV_BYTES = 12;
const encoder = new TextEncoder();

/** The bytes of a binary string, as atob gives one: every character is one byte. */
const bytesOf = (binary: string): Uint8Array<ArrayBuffer> => Uint8Array.from(binary, (char) => char.charCodeAt(0));

const toBase64url = (bytes: Uint8Array) =>
  btoa(String.fromCodePoint(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
function fromBase64url(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  return bytesOf(binary);
}

/** A key's SHA-256, in hex: what storage is named by, so it never holds the key. */
export async function hashOf(key: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(key)));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The Worker secret COOKIE_KEY: 32 random bytes, base64. */
const keyFrom = (secret: string) => crypto.subtle.importKey('raw', bytesOf(atob(secret)), 'AES-GCM', false, ['encrypt', 'decrypt']);

/** The cookie's name for a copy: `__Host-` keeps it to the Worker's own host, over HTTPS, at the root path. */
export const cookieName = (repo: string) => `__Host-hands-on-${toBase64url(encoder.encode(repo))}`;

export async function seal(keys: Keys, repo: string, secret: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(repo) },
    await keyFrom(secret),
    encoder.encode(JSON.stringify(keys)),
  );
  const joined = new Uint8Array(IV_BYTES + sealed.byteLength);
  joined.set(iv);
  joined.set(new Uint8Array(sealed), IV_BYTES);
  return toBase64url(joined);
}

/** The keys inside a cookie, or null for anything that is not a cookie this Worker sealed for this copy. */
export async function open(value: string, repo: string, secret: string): Promise<Keys | null> {
  try {
    const joined = fromBase64url(value);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: joined.slice(0, IV_BYTES), additionalData: encoder.encode(repo) },
      await keyFrom(secret),
      joined.slice(IV_BYTES),
    );
    return JSON.parse(new TextDecoder().decode(plain)) as Keys;
  } catch {
    // Changed, moved, sealed with another secret, or not a cookie at all: signed out.
    return null;
  }
}

/** Partitioned (CHIPS): the page and the Worker are different sites, so the cookie lives in the page's partition. */
const ATTRIBUTES = 'Secure; HttpOnly; SameSite=None; Partitioned; Path=/';

export const setCookie = (repo: string, value: string, maxAge: number) => `${cookieName(repo)}=${value}; ${ATTRIBUTES}; Max-Age=${maxAge}`;

export const clearCookie = (repo: string) => `${cookieName(repo)}=; ${ATTRIBUTES}; Max-Age=0`;

export function readCookie(request: Request, repo: string): string | null {
  const name = `${cookieName(repo)}=`;
  const found = (request.headers.get('cookie') ?? '').split('; ').find((part) => part.startsWith(name));
  return found ? found.slice(name.length) : null;
}
