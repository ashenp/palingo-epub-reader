import { describe, expect, it } from 'vitest';
import { type DownloadFailure, downloadBook } from './download';
import { canRetry, INITIAL_OPEN_STATE, isFinal, type OpenState, openReducer } from './open-state';
import {
  checkBookUrl,
  chooseFileName,
  fileNameFromDisposition,
  isBookPath,
  MAX_URL_LENGTH,
  openRoute,
  originPattern,
  urlFromOpenRoute,
} from './url';

describe('book URL validation', () => {
  it('accepts http, https, and file links', () => {
    for (const url of ['http://a.org/b.epub', 'https://a.org/x?id=1', 'file:///home/reader/book.epub']) {
      expect(checkBookUrl(url).ok, url).toBe(true);
    }
  });

  it('refuses other schemes, empty, invalid, credentials, and long links', () => {
    const cases: [string, string][] = [
      ['', 'empty'],
      ['not a url', 'invalid'],
      ['javascript:alert(1)', 'scheme'],
      ['data:application/epub+zip;base64,AA', 'scheme'],
      ['blob:https://a.org/1', 'scheme'],
      ['about:blank', 'scheme'],
      ['chrome://settings', 'scheme'],
      ['chrome-extension://abc/reader.html', 'scheme'],
      ['moz-extension://abc/reader.html', 'scheme'],
      ['ftp://a.org/b.epub', 'scheme'],
      ['https://user:pass@a.org/b.epub', 'invalid'],
      [`https://a.org/${'x'.repeat(MAX_URL_LENGTH)}`, 'too-long'],
    ];
    for (const [url, error] of cases) expect(checkBookUrl(url), url).toEqual({ ok: false, error });
  });

  it('matches book suffixes, with a query string', () => {
    for (const url of [
      'https://a.org/b.epub',
      'https://a.org/b.EPUB?x=1',
      'https://a.org/b.epub3',
      'https://a.org/b.epub.images',
      'https://a.org/b.epub3.images',
      'https://a.org/b.epub.noimages',
      'https://a.org/my%20book.epub',
    ]) {
      expect(isBookPath(url), url).toBe(true);
    }
    for (const url of ['https://a.org/b.pdf', 'https://a.org/epub', 'https://a.org/b.epub/', 'bad']) {
      expect(isBookPath(url), url).toBe(false);
    }
  });

  it('builds the site-access pattern for all ports', () => {
    expect(originPattern(new URL('http://127.0.0.1:8080/a.epub'))).toBe('http://127.0.0.1/*');
    expect(originPattern(new URL('https://books.example.org/a'))).toBe('https://books.example.org/*');
  });
});

describe('file names', () => {
  it('reads Content-Disposition, with RFC 5987 names first', () => {
    expect(fileNameFromDisposition('attachment; filename="Le Livre.epub"')).toBe('Le Livre.epub');
    expect(fileNameFromDisposition("attachment; filename*=UTF-8''%E8%8D%89%E6%9E%95.epub")).toBe('草枕.epub');
    expect(fileNameFromDisposition('attachment; filename=plain.epub')).toBe('plain.epub');
    expect(fileNameFromDisposition('attachment; filename="../a/b.epub"')).toBe('..ab.epub');
    expect(fileNameFromDisposition('inline')).toBeNull();
    expect(fileNameFromDisposition(null)).toBeNull();
  });

  it('falls back to the last path segment, then book.epub', () => {
    expect(chooseFileName(new URL('https://a.org/x/My%20Book.epub?x'), null)).toBe('My Book.epub');
    expect(chooseFileName(new URL('https://a.org/'), null)).toBe('book.epub');
    expect(chooseFileName(new URL('https://a.org/dl'), 'attachment; filename="r.epub"')).toBe('r.epub');
  });
});

describe('open route', () => {
  it('reads an encoded or a raw URL', () => {
    const url = 'https://a.org/b.epub?x=1&y=2';
    expect(urlFromOpenRoute(openRoute(url))).toBe(url);
    // A redirect rule writes the URL unencoded.
    expect(urlFromOpenRoute(`#/open?url=${url}`)).toBe(url);
    expect(urlFromOpenRoute('#/open?other=1')).toBeNull();
    expect(urlFromOpenRoute('#/book/abc')).toBeNull();
  });
});

function response(body: Uint8Array[] | null, init: ResponseInit & { headers?: Record<string, string> } = {}) {
  const stream =
    body === null
      ? null
      : new ReadableStream<Uint8Array>({
          start(controller) {
            for (const chunk of body) controller.enqueue(chunk);
            controller.close();
          },
        });
  return new Response(stream, { status: 200, ...init });
}

const url = new URL('https://a.org/files/book.epub');

describe('download', () => {
  it('downloads a book with the file name from the response, no referrer, and cookies only with site access', async () => {
    const seen: RequestInit[] = [];
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      seen.push(init ?? {});
      return response([new Uint8Array([0x50, 0x4b, 3, 4])], {
        headers: { 'Content-Disposition': 'attachment; filename="x.epub"', 'Content-Length': '4' },
      });
    }) as typeof fetch;
    const progress: number[] = [];
    const file = await downloadBook(url, {
      signal: new AbortController().signal,
      hasSiteAccess: false,
      fetchImpl,
      onProgress: (p) => progress.push(p.loaded),
    });
    expect(file.name).toBe('x.epub');
    expect(file.size).toBe(4);
    expect(progress).toEqual([0, 4]);
    expect(seen[0]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'follow' });
    await downloadBook(url, { signal: new AbortController().signal, hasSiteAccess: true, fetchImpl });
    expect(seen[1]?.credentials).toBe('include');
  });

  const fail = async (options: Partial<Parameters<typeof downloadBook>[1]>) => {
    try {
      await downloadBook(url, { signal: new AbortController().signal, hasSiteAccess: false, ...options });
    } catch (error) {
      return (error as DownloadFailure).error;
    }
    throw new Error('no failure');
  };

  it('reports "needs access" for a refused request without site access, else a network error', async () => {
    const refused = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;
    expect(await fail({ fetchImpl: refused })).toEqual({ kind: 'needs-access' });
    expect(await fail({ fetchImpl: refused, hasSiteAccess: true })).toEqual({ kind: 'network' });
  });

  it('reports the HTTP status', async () => {
    const notFound = (async () => response(null, { status: 404 })) as typeof fetch;
    expect(await fail({ fetchImpl: notFound })).toEqual({ kind: 'network', status: 404 });
  });

  it('stops above the size limit, by Content-Length and by counted bytes', async () => {
    const big = (async () => response([new Uint8Array(4)], { headers: { 'Content-Length': '999' } })) as typeof fetch;
    expect(await fail({ fetchImpl: big, maxBytes: 10 })).toEqual({ kind: 'too-large', limit: 10 });
    const noLength = (async () => response([new Uint8Array(6), new Uint8Array(6)])) as typeof fetch;
    expect(await fail({ fetchImpl: noLength, maxBytes: 10 })).toEqual({ kind: 'too-large', limit: 10 });
  });

  it('stops a stalled download after the time limit', async () => {
    const stalled = (async (_input: RequestInfo | URL, init?: RequestInit) =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(2));
            init?.signal?.addEventListener('abort', () => controller.error(new DOMException('aborted', 'AbortError')));
          },
        }),
      )) as typeof fetch;
    expect(await fail({ fetchImpl: stalled, stallMs: 30 })).toEqual({ kind: 'network', stalled: true });
  });

  it('reports cancel', async () => {
    const controller = new AbortController();
    const slow = (async (_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      })) as typeof fetch;
    const pending = downloadBook(url, { signal: controller.signal, hasSiteAccess: false, fetchImpl: slow });
    controller.abort();
    await expect(pending).rejects.toMatchObject({ error: { kind: 'cancelled' } });
  });
});

describe('open state machine', () => {
  it('goes from downloading to importing to done', () => {
    let state: OpenState = openReducer(INITIAL_OPEN_STATE, { type: 'start' });
    state = openReducer(state, { type: 'progress', loaded: 5, total: 10 });
    expect(state).toEqual({ status: 'downloading', loaded: 5, total: 10 });
    state = openReducer(state, { type: 'downloaded' });
    expect(state).toEqual({ status: 'importing' });
    expect(isFinal(state)).toBe(false);
    state = openReducer(state, { type: 'imported', bookId: 'b' });
    expect(state).toEqual({ status: 'done', bookId: 'b' });
  });

  it('maps download and import failures to states', () => {
    const downloading = openReducer(INITIAL_OPEN_STATE, { type: 'start' });
    const failed = (error: Parameters<typeof openReducer>[1] & { type: 'failed' }) => openReducer(downloading, error);
    expect(failed({ type: 'failed', error: { kind: 'needs-access' } })).toEqual({ status: 'needs-access' });
    expect(failed({ type: 'failed', error: { kind: 'too-large', limit: 1 } })).toEqual({
      status: 'too-large',
      limit: 1,
    });
    expect(failed({ type: 'failed', error: { kind: 'network', status: 500 } })).toEqual({
      status: 'network',
      httpStatus: 500,
      stalled: undefined,
    });
    expect(failed({ type: 'failed', error: { kind: 'cancelled' } })).toEqual({ status: 'cancelled' });
    const importing: OpenState = { status: 'importing' };
    expect(openReducer(importing, { type: 'import-failed', code: 'not-epub' })).toEqual({ status: 'not-epub' });
    expect(openReducer(importing, { type: 'import-failed', code: 'drm' })).toEqual({ status: 'drm' });
  });

  it('ignores late events and offers Try again for network and access states only', () => {
    const cancelled: OpenState = { status: 'cancelled' };
    expect(openReducer(cancelled, { type: 'progress', loaded: 1, total: null })).toBe(cancelled);
    expect(openReducer(cancelled, { type: 'start' })).toEqual({ status: 'downloading', loaded: 0, total: null });
    expect(openReducer(INITIAL_OPEN_STATE, { type: 'confirm' })).toEqual({ status: 'confirm' });
    expect(openReducer(cancelled, { type: 'confirm' })).toBe(cancelled);
    expect(canRetry({ status: 'needs-access' })).toBe(true);
    expect(canRetry({ status: 'network' })).toBe(true);
    expect(canRetry({ status: 'not-epub' })).toBe(false);
    expect(canRetry({ status: 'too-large', limit: 1 })).toBe(false);
  });
});
