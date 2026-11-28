import { describe, expect, it } from 'vitest';
import { type ArrivalInput, decideArrival, wantsSignedInRetry } from './arrival';
import { consumeToken, issueToken, TOKEN_LIFETIME_MS, type TokenArea } from './open-token';
import { openRoute, parseOpenRoute } from './url';

const web = new URL('https://books.example.org/a/b.epub');
const page = new URL('https://books.example.org/a/page');
const file = new URL('file:///home/reader/b.epub');
const listed = ['https://books.example.org/*'];

const base: ArrivalInput = {
  trusted: false,
  url: web,
  mode: 'off',
  sites: [],
  siteAccess: false,
  fileAccess: false,
};
const decide = (patch: Partial<ArrivalInput>) => decideArrival({ ...base, ...patch });
const confirm = { action: 'confirm' };
const include = { action: 'download', credentials: 'include', signedInRetry: false };
const omit = { action: 'download', credentials: 'omit', signedInRetry: false };
const omitWithRetry = { action: 'download', credentials: 'omit', signedInRetry: true };

describe('arrival decision (SPEC 15.7)', () => {
  it('downloads a trusted arrival, with cookies only with site access', () => {
    expect(decide({ trusted: true })).toEqual(omit);
    expect(decide({ trusted: true, siteAccess: true })).toEqual(include);
    // A trusted arrival needs no book path and no automatic mode.
    expect(decide({ trusted: true, url: page, siteAccess: true })).toEqual(include);
    expect(decide({ trusted: true, url: file })).toEqual(omit);
    expect(decide({ trusted: true, url: file, siteAccess: true })).toEqual(omit);
  });

  it('downloads an untrusted link to a listed site with access, with cookies, only when automatic opening is on', () => {
    for (const mode of ['sites', 'all'] as const) {
      expect(decide({ mode, sites: listed, siteAccess: true }), mode).toEqual(include);
    }
    // "Off" means that no untrusted arrival downloads.
    expect(decide({ mode: 'off', sites: listed, siteAccess: true })).toEqual(confirm);
    expect(decide({ mode: 'off', url: file, fileAccess: true, sites: ['file:///*'] })).toEqual(confirm);
  });

  it('downloads an untrusted link without cookies in mode "all", with the signed-in offer', () => {
    expect(decide({ mode: 'all', siteAccess: true })).toEqual(omitWithRetry);
  });

  it('confirms every other untrusted web arrival', () => {
    const cases: Partial<ArrivalInput>[] = [
      {},
      { siteAccess: true },
      { mode: 'sites', siteAccess: true },
      { mode: 'sites', sites: ['https://other.example.org/*'], siteAccess: true },
      { mode: 'sites', sites: listed },
      { mode: 'all' },
      { mode: 'all', url: page, siteAccess: true },
      { mode: 'sites', sites: listed, url: page, siteAccess: true },
      { mode: 'all', fileAccess: true },
    ];
    for (const patch of cases) expect(decide(patch), JSON.stringify(patch)).toEqual(confirm);
  });

  it('reads an untrusted file link only in mode "all" with file access and a book path', () => {
    expect(decide({ url: file, mode: 'all', fileAccess: true })).toEqual(omit);
    const cases: Partial<ArrivalInput>[] = [
      { url: file },
      { url: file, fileAccess: true },
      { url: file, mode: 'sites', fileAccess: true, sites: ['file:///*'] },
      { url: file, mode: 'all' },
      { url: new URL('file:///home/reader/b.pdf'), mode: 'all', fileAccess: true },
    ];
    for (const patch of cases) expect(decide(patch), JSON.stringify(patch)).toEqual(confirm);
  });

  it('offers "Try again signed in" after 401, 403, and "not an EPUB" only', () => {
    expect(wantsSignedInRetry({ status: 'network', httpStatus: 401 })).toBe(true);
    expect(wantsSignedInRetry({ status: 'network', httpStatus: 403 })).toBe(true);
    expect(wantsSignedInRetry({ status: 'not-epub' })).toBe(true);
    expect(wantsSignedInRetry({ status: 'network', httpStatus: 404 })).toBe(false);
    expect(wantsSignedInRetry({ status: 'network' })).toBe(false);
    expect(wantsSignedInRetry({ status: 'drm' })).toBe(false);
  });
});

function memoryArea(): TokenArea & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = {};
  return {
    data,
    get: async (key) => (key in data ? { [key]: data[key] } : {}),
    set: async (items) => {
      Object.assign(data, items);
    },
    remove: async (key) => {
      delete data[key];
    },
  };
}

describe('one-time open token', () => {
  const link = 'https://books.example.org/a/b.epub';

  it('works once only', async () => {
    const area = memoryArea();
    const token = await issueToken(area, link, 1000);
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    expect(await consumeToken(area, token, link, 1001)).toBe(true);
    expect(await consumeToken(area, token, link, 1002)).toBe(false);
    expect(Object.keys(area.data)).toEqual([]);
  });

  it('expires after its life and is deleted', async () => {
    const area = memoryArea();
    const token = await issueToken(area, link, 1000);
    expect(await consumeToken(area, token, link, 1000 + TOKEN_LIFETIME_MS + 1)).toBe(false);
    expect(Object.keys(area.data)).toEqual([]);
    const second = await issueToken(area, link, 1000);
    expect(await consumeToken(area, second, link, 1000 + TOKEN_LIFETIME_MS)).toBe(true);
  });

  it('refuses another URL and a malformed token, and deletes a used token', async () => {
    const area = memoryArea();
    const token = await issueToken(area, link, 1000);
    expect(await consumeToken(area, token, 'https://evil.example/b.epub', 1001)).toBe(false);
    expect(await consumeToken(area, token, link, 1002)).toBe(false);
    expect(await consumeToken(area, 'open-token:x', link, 1002)).toBe(false);
    expect(await consumeToken(area, '', link, 1002)).toBe(false);
  });
});

describe('open route with a token', () => {
  it('reads a leading token and the encoded URL', () => {
    const url = 'https://a.org/b.epub?x=1&t=evil';
    expect(parseOpenRoute(openRoute(url, 'abc'))).toEqual({ url, token: 'abc' });
    expect(parseOpenRoute(openRoute(url))).toEqual({ url, token: null });
  });

  it('takes only a leading t= as a token, not one inside a raw URL', () => {
    const raw = 'https://a.org/b.epub?t=1&u=2';
    expect(parseOpenRoute(`#/open?url=${raw}`)).toEqual({ url: raw, token: null });
    expect(parseOpenRoute(`#/open?url=https://a.org/b.epub&t=${'a'.repeat(32)}`)).toEqual({
      url: `https://a.org/b.epub&t=${'a'.repeat(32)}`,
      token: null,
    });
    expect(parseOpenRoute('#/open?x=1&t=abc&url=https://a.org/b.epub')).toBeNull();
    expect(parseOpenRoute('#/open?t=abc')).toBeNull();
  });
});
