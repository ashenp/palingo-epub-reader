/**
 * Download pages (SPEC 15.4 step 5): some sites answer a book link with a small HTML page whose
 * `<meta http-equiv="refresh">` points to the file. The page is parsed with `DOMParser` only: it is
 * never rendered, and its scripts never run.
 */

/** Read at most this many bytes of an HTML response. */
export const MAX_REFRESH_PAGE_BYTES = 512 * 1024;
/** Follow a refresh only when its delay is this many seconds or less. */
export const MAX_REFRESH_DELAY_S = 5;

const CONTENT = /^\s*(\d+(?:\.\d*)?|\.\d+)\s*(?:[;,]\s*(?:url\s*=\s*)?(.*))?$/is;

/**
 * The URL of the first `meta http-equiv="refresh"` with a delay of 5 s or less, when it resolves to
 * the same origin as the page and has an `http` or `https` scheme. Else null.
 */
export function findRefreshUrl(html: string, pageUrl: URL): URL | null {
  if (pageUrl.protocol !== 'http:' && pageUrl.protocol !== 'https:') return null;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const meta of Array.from(doc.querySelectorAll('meta[http-equiv]'))) {
    if ((meta.getAttribute('http-equiv') ?? '').trim().toLowerCase() !== 'refresh') continue;
    const match = CONTENT.exec(meta.getAttribute('content') ?? '');
    if (!match) return null;
    const delay = Number(match[1]);
    if (!Number.isFinite(delay) || delay > MAX_REFRESH_DELAY_S) return null;
    let target = (match[2] ?? '').trim();
    const quote = target[0];
    if (quote === '"' || quote === "'") {
      const end = target.indexOf(quote, 1);
      target = end > 0 ? target.slice(1, end) : target.slice(1);
    }
    if (!target) return null;
    let url: URL;
    try {
      url = new URL(target, pageUrl);
    } catch {
      return null;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (url.origin !== pageUrl.origin) return null;
    return url;
  }
  return null;
}

/** True when the bytes start like an HTML document (after optional white space and a byte-order mark). */
export function looksLikeHtml(bytes: Uint8Array, contentType: string | null): boolean {
  if (contentType && /\b(?:text\/html|application\/xhtml\+xml)\b/i.test(contentType)) return true;
  let i = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3;
  while (
    i < bytes.length &&
    i < 1024 &&
    (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d)
  ) {
    i += 1;
  }
  return bytes[i] === 0x3c; // "<"
}
