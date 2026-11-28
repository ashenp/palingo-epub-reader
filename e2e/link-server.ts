import { readFileSync } from 'node:fs';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fixture } from './paths';

/**
 * A local book server for the link tests. It binds to 127.0.0.1 only and serves the generated fixtures.
 * Routes:
 *   /cors/<name>        with Access-Control-Allow-Origin: *
 *   /plain/<name>       no CORS headers, Content-Disposition: attachment
 *   /page               an HTML page with links to the books
 *   /signin.epub        an HTML sign-in page (not an EPUB)
 *   /missing.epub       404
 *   /huge.epub          Content-Length above 300 MB
 *   /stall.epub         sends 4 bytes, then nothing
 *   /slow.epub          sends 4 bytes every 200 ms (for cancel)
 *   /auth/<name>        no CORS headers; 401 unless the request has the cookie `session=1`
 *   /go?to=<url>        an HTML page with one link (#go) to the given URL (a "page" origin)
 *   /ping               204 (a target for `<a ping>`)
 *   /dl/<name>          a download page (Standard Ebooks form): HTML with a meta refresh to
 *                       /cors/<name>?source=download
 */
export interface LinkRequest {
  path: string;
  /** The Cookie header, or null when the request had none. */
  cookie: string | null;
}

export interface LinkServer {
  origin: string;
  /** Paths of requests the server received. */
  hits: string[];
  /** Each request with its Cookie header. */
  requests: LinkRequest[];
  /** True when a /slow.epub client closed the connection. */
  slowClosed: () => boolean;
  close: () => Promise<void>;
}

export async function startLinkServer(): Promise<LinkServer> {
  const hits: string[] = [];
  const requests: LinkRequest[] = [];
  let slowClosed = false;
  const open: ServerResponse[] = [];
  const server: Server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    hits.push(url.pathname);
    requests.push({ path: url.pathname, cookie: req.headers.cookie ?? null });
    const [, kind, name] = url.pathname.split('/');
    if (kind === 'dl' && name?.endsWith('.epub')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end(
        `<!DOCTYPE html><html><head><meta http-equiv="refresh" content="0; url=/cors/${name}?source=download"/><title>Your download has started</title></head><body><p>Your download has started.</p></body></html>`,
      );
      return;
    }
    if (kind === 'auth' && name?.endsWith('.epub')) {
      if (!/(?:^|;\s*)session=1(?:;|$)/.test(req.headers.cookie ?? '')) {
        res.writeHead(401, { 'Content-Type': 'text/plain' }).end('sign in first');
        return;
      }
      const body = readFileSync(fixture(name));
      res.writeHead(200, {
        'Content-Type': 'application/epub+zip',
        'Content-Length': String(body.length),
        'Content-Disposition': `attachment; filename="${name}"`,
      });
      res.end(body);
      return;
    }
    if ((kind === 'cors' || kind === 'plain') && name?.endsWith('.epub')) {
      let body: Buffer;
      try {
        body = readFileSync(fixture(name));
      } catch {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/epub+zip',
        'Content-Length': String(body.length),
        ...(kind === 'cors'
          ? { 'Access-Control-Allow-Origin': '*' }
          : { 'Content-Disposition': `attachment; filename="${name}"` }),
      });
      res.end(body);
      return;
    }
    switch (url.pathname) {
      case '/ping':
        res.writeHead(204).end();
        return;
      case '/go': {
        const to = (url.searchParams.get('to') ?? '')
          .replace(/&/g, '&amp;')
          .replace(/"/g, '&quot;')
          .replace(/</g, '&lt;');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><title>Page</title><a id="go" href="${to}">Go</a>`);
        return;
      }
      case '/favicon.ico':
        res.writeHead(204).end();
        return;
      case '/page':
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><title>Books</title><a id="plain" href="/plain/plain.epub">Plain</a>');
        return;
      case '/signin.epub':
        res.writeHead(200, { 'Content-Type': 'text/html', 'Access-Control-Allow-Origin': '*' });
        res.end('<!doctype html><title>Sign in</title><form><input name="user"></form>');
        return;
      case '/missing.epub':
        res.writeHead(404, { 'Access-Control-Allow-Origin': '*' });
        res.end('not found');
        return;
      case '/huge.epub':
        res.writeHead(200, { 'Content-Length': String(400 * 1024 * 1024), 'Access-Control-Allow-Origin': '*' });
        res.write(Buffer.alloc(4));
        open.push(res);
        return;
      case '/stall.epub':
        res.writeHead(200, { 'Access-Control-Allow-Origin': '*' });
        res.write(Buffer.from([0x50, 0x4b, 3, 4]));
        open.push(res);
        return;
      case '/slow.epub': {
        res.writeHead(200, { 'Access-Control-Allow-Origin': '*' });
        const timer = setInterval(() => res.write(Buffer.alloc(4)), 200);
        res.on('close', () => {
          clearInterval(timer);
          slowClosed = true;
        });
        open.push(res);
        return;
      }
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    origin: `http://127.0.0.1:${port}`,
    hits,
    requests,
    slowClosed: () => slowClosed,
    close: () =>
      new Promise((resolve) => {
        for (const res of open) res.destroy();
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
