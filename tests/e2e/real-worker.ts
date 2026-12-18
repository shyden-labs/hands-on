// The sign-in Worker's own code behind a real HTTPS server, on another site than the page, so the browser itself decides
// what happens to its cookie. An answer stood in with route.fulfill proved nothing about it: Linux WebKit kept a cookie
// from one that it refuses from any real server, and since Playwright 1.66.1 it refuses both (measured 2026-12-19,
// shyden-labs/hands-on#227).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { createServer, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let certificate: { key: Buffer; cert: Buffer } | undefined;
/** A certificate for localhost, made once per test process and never kept: the checks run with ignoreHTTPSErrors. */
function localhost() {
  if (certificate) return certificate;
  const at = mkdtempSync(join(tmpdir(), 'hands-on-worker-'));
  const [key, cert] = [join(at, 'key.pem'), join(at, 'cert.pem')];
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '2',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=DNS:localhost',
    ].concat('-keyout', key, '-out', cert),
    { stdio: 'ignore' },
  );
  return (certificate = { key: readFileSync(key), cert: readFileSync(cert) });
}

async function bodyOf(asked: IncomingMessage): Promise<Uint8Array<ArrayBuffer> | null> {
  const parts: Buffer[] = [];
  for await (const part of asked) parts.push(part as Buffer);
  return parts.length ? new Uint8Array(Buffer.concat(parts)) : null;
}

/** Answers with `answer` at https://localhost on a free port, until closed. */
export async function realWorker(answer: (request: Request) => Promise<Response>): Promise<{ url: string; server: Server }> {
  const server = createServer(localhost(), (asked, reply) => {
    void (async () => {
      const url = `https://${asked.headers.host ?? ''}${asked.url ?? ''}`;
      try {
        const method = asked.method ?? 'GET';
        const body = await bodyOf(asked);
        const headers = Object.entries(asked.headers).flatMap(([name, value]): [string, string][] =>
          typeof value === 'string' ? [[name, value]] : [],
        );
        const given = await answer(new Request(url, { method, headers, body }));
        const location = given.headers.get('location');
        console.log(`worker: ${method} ${url} -> ${given.status} ${location ?? ''}`);
        if (given.status === 302 && location) {
          // Playwright does not route the request a redirect leads to, and the page's address exists only as a route, so
          // the redirect is a page that navigates on. The Worker's own 302 is pinned by tests/unit/sign-in-worker.test.ts.
          reply.writeHead(200, { 'content-type': 'text/html' }).end(`<script>location.replace(${JSON.stringify(location)})</script>`);
          return;
        }
        for (const [name, value] of given.headers) if (name !== 'set-cookie') reply.setHeader(name, value);
        const cookies = given.headers.getSetCookie();
        if (cookies.length) reply.setHeader('set-cookie', cookies);
        reply.writeHead(given.status).end(Buffer.from(await given.arrayBuffer()));
      } catch (error) {
        // A failure here is named in the test's output, never a hung request.
        console.log(`worker: ${asked.method ?? ''} ${url} threw ${(error as Error).stack ?? String(error)}`);
        reply.writeHead(500).end(String(error));
      }
    })();
  });
  await new Promise<void>((ready) => server.listen(0, 'localhost', ready));
  return { url: `https://localhost:${(server.address() as AddressInfo).port}`, server };
}
