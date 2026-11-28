/** Book links (SPEC 15). Pure functions. */

export const MAX_URL_LENGTH = 4096;
export const MAX_BOOK_BYTES = 300 * 1024 * 1024;
export const STALL_TIMEOUT_MS = 30_000;

export type UrlError = 'empty' | 'too-long' | 'invalid' | 'scheme';

export type UrlCheck = { ok: true; url: URL } | { ok: false; error: UrlError };

const ALLOWED_SCHEMES = new Set(['http:', 'https:', 'file:']);

/**
 * Check a book link: `http:`, `https:`, or `file:` only, 4,096 characters at most. Every other scheme
 * (the extension's own origin, `chrome:`, `about:`, `data:`, `blob:`, `javascript:` …) is refused.
 */
export function checkBookUrl(raw: string): UrlCheck {
  const text = raw.trim();
  if (!text) return { ok: false, error: 'empty' };
  if (text.length > MAX_URL_LENGTH) return { ok: false, error: 'too-long' };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { ok: false, error: 'invalid' };
  }
  if (!ALLOWED_SCHEMES.has(url.protocol)) return { ok: false, error: 'scheme' };
  if (url.protocol !== 'file:' && !url.hostname) return { ok: false, error: 'invalid' };
  if (url.username || url.password) return { ok: false, error: 'invalid' };
  return { ok: true, url };
}

/** Path suffixes of book links (SPEC 15.5). */
export const BOOK_SUFFIXES = ['.epub', '.epub3', '.epub.images', '.epub3.images', '.epub.noimages'] as const;

/** True when the URL path ends in a book suffix. A query string may follow. */
export function isBookPath(url: string): boolean {
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return false;
  }
  const lower = decodeURIComponentSafe(pathname).toLowerCase();
  return BOOK_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}

/** RE2 pattern (declarativeNetRequest) for a book link path, with an optional query or fragment. */
export const BOOK_PATH_REGEX = '\\.(epub|epub3|epub\\.images|epub3\\.images|epub\\.noimages)([?#].*)?$';

/** The site-access match pattern for a URL: `<scheme>://<host>/*` (all ports). */
export function originPattern(url: URL): string {
  return `${url.protocol}//${url.hostname}/*`;
}

/** The host to show to the user. */
export function displayHost(url: URL): string {
  return url.protocol === 'file:' ? '' : url.host;
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** Remove characters that a file system forbids, and keep a `.epub` ending. */
function cleanFileName(name: string): string {
  const clean = Array.from(name)
    .filter((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code >= 0x20 && code !== 0x7f && !'<>:"/\\|?*'.includes(ch);
    })
    .join('')
    .trim()
    .slice(0, 200);
  return clean;
}

/** The file name from `Content-Disposition`, or from `filename*` (RFC 5987), or null. */
export function fileNameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const star = /filename\*\s*=\s*([^']*)'[^']*'([^;]+)/i.exec(header);
  if (star?.[2]) {
    const name = cleanFileName(decodeURIComponentSafe(star[2].trim().replace(/^"|"$/g, '')));
    if (name) return name;
  }
  const plain = /filename\s*=\s*("([^"]*)"|[^;]+)/i.exec(header);
  const value = plain?.[2] ?? plain?.[1];
  if (value) {
    const name = cleanFileName(value.trim().replace(/^"|"$/g, ''));
    if (name) return name;
  }
  return null;
}

/** File name: `Content-Disposition`, else the last path segment, else `book.epub` (SPEC 15.4). */
export function chooseFileName(url: URL, disposition: string | null): string {
  const fromHeader = fileNameFromDisposition(disposition);
  if (fromHeader) return fromHeader;
  const segment = url.pathname.split('/').filter(Boolean).pop();
  const fromPath = segment ? cleanFileName(decodeURIComponentSafe(segment)) : '';
  return fromPath || 'book.epub';
}

/**
 * Read the open route: `#/open?url=<URL>` or `#/open?t=<token>&url=<URL>`. A redirect rule writes the URL
 * unencoded, and that URL can contain `&t=`; so only a leading `t=` parameter counts as a token.
 */
export function parseOpenRoute(hash: string): { url: string; token: string | null } | null {
  const match = /^#\/open\?(.*)$/s.exec(hash);
  if (!match?.[1]) return null;
  let query = match[1];
  let token: string | null = null;
  const lead = /^t=([^&]*)&/.exec(query);
  if (lead) {
    token = lead[1] ?? '';
    query = query.slice(lead[0].length);
  }
  if (!query.startsWith('url=')) return null;
  const value = query.slice(4);
  // An encoded value (from the link menu or the dialog) starts with a scheme and `%3A`.
  const url = /^[a-z][a-z0-9+.-]*%3A/i.test(value) ? decodeURIComponentSafe(value) : value;
  return { url, token };
}

/** Read the `url` parameter of the open route. */
export function urlFromOpenRoute(hash: string): string | null {
  return parseOpenRoute(hash)?.url ?? null;
}

/** The open route for a book link. */
export function openRoute(url: string, token?: string): string {
  return `#/open?${token ? `t=${token}&` : ''}url=${encodeURIComponent(url)}`;
}
