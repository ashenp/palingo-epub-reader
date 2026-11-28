import { findRefreshUrl, looksLikeHtml, MAX_REFRESH_PAGE_BYTES } from './refresh';
import { chooseFileName, MAX_BOOK_BYTES, STALL_TIMEOUT_MS } from './url';

export type DownloadError =
  | { kind: 'needs-access' }
  | { kind: 'needs-file-access' }
  | { kind: 'file-unsupported' }
  | { kind: 'too-large'; limit: number }
  | { kind: 'network'; status?: number; stalled?: boolean }
  | { kind: 'cancelled' };

export class DownloadFailure extends Error {
  readonly error: DownloadError;
  constructor(error: DownloadError) {
    super(error.kind);
    this.error = error;
    this.name = 'DownloadFailure';
  }
}

export interface Progress {
  loaded: number;
  /** Total bytes from `Content-Length`, or null. */
  total: number | null;
}

export interface DownloadOptions {
  signal: AbortSignal;
  /** True when the extension has site access for the URL's origin. */
  hasSiteAccess: boolean;
  /** Send cookies. Default: only with site access. The arrival decision sets it (SPEC 15.7). */
  credentials?: 'include' | 'omit';
  onProgress?: (progress: Progress) => void;
  fetchImpl?: typeof fetch;
  maxBytes?: number;
  stallMs?: number;
}

/**
 * Download a book link (SPEC 15.4). Cookies go with the request only when the extension has site
 * access (a CORS response with `Access-Control-Allow-Origin: *` refuses credentials). No referrer.
 * The caller checks file access before a `file:` URL.
 *
 * A download page: when the response is HTML (not a ZIP) with a `meta` refresh of 5 s or less to a
 * URL on the same origin, download that URL once, with the same credentials mode and limits.
 */
export async function downloadBook(url: URL, options: DownloadOptions): Promise<File> {
  const first = await downloadOnce(url, options);
  const head = first.bytes.subarray(0, MAX_REFRESH_PAGE_BYTES);
  if (isZip(head) || !looksLikeHtml(head, first.contentType)) return first.file;
  const next = findRefreshUrl(new TextDecoder().decode(head), first.finalUrl);
  // Every other HTML response goes on to the import, which reports "not an EPUB".
  if (!next) return first.file;
  return (await downloadOnce(next, options)).file;
}

function isZip(bytes: Uint8Array): boolean {
  return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

interface Downloaded {
  file: File;
  /** The first bytes of the response (up to the HTML page limit). */
  bytes: Uint8Array;
  contentType: string | null;
  finalUrl: URL;
}

async function downloadOnce(url: URL, options: DownloadOptions): Promise<Downloaded> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const maxBytes = options.maxBytes ?? MAX_BOOK_BYTES;
  const stallMs = options.stallMs ?? STALL_TIMEOUT_MS;
  const controller = new AbortController();
  let reason: DownloadError | null = null;
  const stop = (error: DownloadError) => {
    reason ??= error;
    controller.abort();
  };
  const onAbort = () => stop({ kind: 'cancelled' });
  if (options.signal.aborted) throw new DownloadFailure({ kind: 'cancelled' });
  options.signal.addEventListener('abort', onAbort);
  let stallTimer = 0;
  const armStall = () => {
    clearTimeout(stallTimer);
    stallTimer = setTimeout(() => stop({ kind: 'network', stalled: true }), stallMs) as unknown as number;
  };

  try {
    armStall();
    let response: Response;
    try {
      response = await fetchImpl(url.href, {
        credentials:
          url.protocol === 'file:' ? 'omit' : (options.credentials ?? (options.hasSiteAccess ? 'include' : 'omit')),
        referrerPolicy: 'no-referrer',
        redirect: 'follow',
        cache: 'no-store',
        signal: controller.signal,
      });
    } catch {
      if (reason) throw new DownloadFailure(reason);
      // A refused cross-origin request and a network failure look the same to the page.
      if (url.protocol !== 'file:' && !options.hasSiteAccess) throw new DownloadFailure({ kind: 'needs-access' });
      throw new DownloadFailure({ kind: 'network' });
    }
    // A file: response has status 0 in some browsers; treat it as a success when it has a body.
    if (!response.ok && !(url.protocol === 'file:' && response.status === 0)) {
      throw new DownloadFailure({ kind: 'network', status: response.status });
    }
    const lengthHeader = response.headers.get('Content-Length');
    const total = lengthHeader && /^\d+$/.test(lengthHeader) ? Number(lengthHeader) : null;
    if (total !== null && total > maxBytes) throw new DownloadFailure({ kind: 'too-large', limit: maxBytes });

    const chunks: Uint8Array[] = [];
    let loaded = 0;
    options.onProgress?.({ loaded, total });
    const reader = response.body?.getReader();
    if (reader) {
      for (;;) {
        let step: ReadableStreamReadResult<Uint8Array>;
        try {
          step = await reader.read();
        } catch {
          throw new DownloadFailure(reason ?? { kind: 'network' });
        }
        if (step.done) break;
        armStall();
        loaded += step.value.byteLength;
        if (loaded > maxBytes) {
          stop({ kind: 'too-large', limit: maxBytes });
          throw new DownloadFailure({ kind: 'too-large', limit: maxBytes });
        }
        chunks.push(step.value);
        options.onProgress?.({ loaded, total });
      }
    } else {
      const buffer = new Uint8Array(await response.arrayBuffer());
      if (buffer.byteLength > maxBytes) throw new DownloadFailure({ kind: 'too-large', limit: maxBytes });
      chunks.push(buffer);
      loaded = buffer.byteLength;
    }
    if (reason) throw new DownloadFailure(reason);
    const finalUrl = response.url ? (safeUrl(response.url) ?? url) : url;
    const name = chooseFileName(finalUrl, response.headers.get('Content-Disposition'));
    return {
      file: new File(chunks as BlobPart[], name, { type: 'application/epub+zip' }),
      bytes: firstBytes(chunks, MAX_REFRESH_PAGE_BYTES),
      contentType: response.headers.get('Content-Type'),
      finalUrl,
    };
  } finally {
    clearTimeout(stallTimer);
    options.signal.removeEventListener('abort', onAbort);
  }
}

function firstBytes(chunks: Uint8Array[], limit: number): Uint8Array {
  const size = Math.min(
    limit,
    chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0),
  );
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    if (at >= size) break;
    const part = chunk.subarray(0, size - at);
    out.set(part, at);
    at += part.byteLength;
  }
  return out;
}

function safeUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}
