import { describe, expect, it } from 'vitest';
import { type DownloadFailure, downloadBook } from './download';
import { findRefreshUrl, looksLikeHtml } from './refresh';

const page = new URL('https://books.example.org/ebooks/a/downloads/a.epub');
const meta = (content: string) =>
  `<!doctype html><html><head><meta http-equiv="refresh" content="${content}"/></head><body>Your download starts</body></html>`;

describe('download page refresh', () => {
  it('resolves a relative URL', () => {
    expect(findRefreshUrl(meta('0; url=/ebooks/a/downloads/a.epub?source=download'), page)?.href).toBe(
      'https://books.example.org/ebooks/a/downloads/a.epub?source=download',
    );
    expect(findRefreshUrl(meta('0;url=a.epub?x=1'), page)?.href).toBe(
      'https://books.example.org/ebooks/a/downloads/a.epub?x=1',
    );
  });

  it('accepts an absolute URL on the same origin', () => {
    expect(findRefreshUrl(meta('2; URL=https://books.example.org/f.epub'), page)?.href).toBe(
      'https://books.example.org/f.epub',
    );
  });

  it('reads quoted and unquoted url= forms', () => {
    expect(findRefreshUrl(meta("0; url='/q1.epub'"), page)?.pathname).toBe('/q1.epub');
    expect(findRefreshUrl(`<meta http-equiv="Refresh" content='0; url="/q2.epub"'>`, page)?.pathname).toBe('/q2.epub');
    expect(findRefreshUrl(meta('0; /bare.epub'), page)?.pathname).toBe('/bare.epub');
    expect(findRefreshUrl(meta('5, url=/comma.epub'), page)?.pathname).toBe('/comma.epub');
  });

  it('refuses another origin, another scheme, and a delay over 5 s', () => {
    expect(findRefreshUrl(meta('0; url=https://evil.example/a.epub'), page)).toBeNull();
    expect(findRefreshUrl(meta('0; url=http://books.example.org/a.epub'), page)).toBeNull();
    expect(findRefreshUrl(meta('0; url=//cdn.example.org/a.epub'), page)).toBeNull();
    expect(findRefreshUrl(meta('0; url=javascript:alert(1)'), page)).toBeNull();
    expect(findRefreshUrl(meta('0; url=data:application/epub+zip,AA'), page)).toBeNull();
    expect(findRefreshUrl(meta('6; url=/late.epub'), page)).toBeNull();
    expect(findRefreshUrl(meta('5.5; url=/late.epub'), page)).toBeNull();
    expect(findRefreshUrl(meta('0; url=/a.epub'), new URL('file:///a.html'))).toBeNull();
  });

  it('returns null with no refresh meta, a refresh with no URL, or a bad content value', () => {
    expect(findRefreshUrl('<!doctype html><title>Sign in</title><form><input name="u"></form>', page)).toBeNull();
    expect(findRefreshUrl(meta('0'), page)).toBeNull();
    expect(findRefreshUrl(meta('soon; url=/a.epub'), page)).toBeNull();
    expect(findRefreshUrl('<meta http-equiv="content-type" content="0; url=/a.epub">', page)).toBeNull();
  });

  it('detects HTML by type or by its first byte', () => {
    const bytes = (text: string) => new TextEncoder().encode(text);
    expect(looksLikeHtml(bytes('x'), 'text/html; charset=utf-8')).toBe(true);
    expect(looksLikeHtml(bytes('﻿ \n<!doctype html>'), null)).toBe(true);
    expect(looksLikeHtml(new Uint8Array([0x50, 0x4b, 3, 4]), 'application/octet-stream')).toBe(false);
  });
});

describe('download that follows a download page', () => {
  const zip = new Uint8Array([0x50, 0x4b, 3, 4, 1, 2]);
  const url = new URL('https://books.example.org/downloads/a.epub');

  function server(pages: Record<string, () => Response>) {
    const seen: { url: string; credentials?: RequestCredentials }[] = [];
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const href = String(input);
      seen.push({ url: href, credentials: init?.credentials });
      const make = pages[href];
      return make ? make() : new Response('missing', { status: 404 });
    }) as typeof fetch;
    return { seen, fetchImpl };
  }
  const html = (body: string) => () => new Response(body, { headers: { 'Content-Type': 'text/html' } });
  const book = () => () => new Response(zip, { headers: { 'Content-Disposition': 'attachment; filename="a.epub"' } });

  it('downloads the refresh target once, with the same credentials mode', async () => {
    const { seen, fetchImpl } = server({
      [url.href]: html(meta('0; url=/downloads/a.epub?source=download')),
      'https://books.example.org/downloads/a.epub?source=download': book(),
    });
    const file = await downloadBook(url, {
      signal: new AbortController().signal,
      hasSiteAccess: true,
      credentials: 'omit',
      fetchImpl,
    });
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(zip);
    expect(file.name).toBe('a.epub');
    expect(seen).toEqual([
      { url: url.href, credentials: 'omit' },
      { url: 'https://books.example.org/downloads/a.epub?source=download', credentials: 'omit' },
    ]);
  });

  it('follows one step only, and refuses another origin', async () => {
    const loop = server({
      [url.href]: html(meta('0; url=/two.epub')),
      'https://books.example.org/two.epub': html(meta('0; url=/three.epub')),
    });
    const file = await downloadBook(url, {
      signal: new AbortController().signal,
      hasSiteAccess: true,
      fetchImpl: loop.fetchImpl,
    });
    expect(loop.seen.map((r) => r.url)).toEqual([url.href, 'https://books.example.org/two.epub']);
    // The second page is not a ZIP: the import reports "not an EPUB".
    expect(new TextDecoder().decode(new Uint8Array(await file.arrayBuffer()))).toContain('three.epub');

    const other = server({ [url.href]: html(meta('0; url=https://other.example.org/a.epub')) });
    await downloadBook(url, { signal: new AbortController().signal, hasSiteAccess: true, fetchImpl: other.fetchImpl });
    expect(other.seen).toHaveLength(1);
  });

  it('reports the HTTP status of the second request', async () => {
    const { fetchImpl } = server({ [url.href]: html(meta('0; url=/gone.epub')) });
    try {
      await downloadBook(url, { signal: new AbortController().signal, hasSiteAccess: true, fetchImpl });
      throw new Error('no failure');
    } catch (error) {
      expect((error as DownloadFailure).error).toEqual({ kind: 'network', status: 404 });
    }
  });
});
