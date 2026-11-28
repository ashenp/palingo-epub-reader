import { describe, expect, it } from 'vitest';
import { buildRules, FIRST_RULE_ID } from './rules';

const base = {
  sites: [] as string[],
  allSitesGranted: false,
  readerUrl: 'chrome-extension://abc/reader.html',
  includeFile: false,
};

/** The patterns are RE2; the subset used here behaves the same in JavaScript. */
const matches = (pattern: string, url: string) => new RegExp(pattern, 'i').test(url);

describe('automatic-opening rules', () => {
  it('writes no rule when automatic opening is off, or all sites lack access', () => {
    expect(buildRules({ ...base, mode: 'off', sites: ['https://a.org/*'] })).toEqual([]);
    expect(buildRules({ ...base, mode: 'all' })).toEqual([]);
  });

  it('writes one rule per allowed site, limited to that host and to main-frame navigations', () => {
    const rules = buildRules({ ...base, mode: 'sites', sites: ['https://books.a.org/*', 'http://127.0.0.1/*'] });
    expect(rules.map((rule) => rule.id)).toEqual([FIRST_RULE_ID, FIRST_RULE_ID + 1]);
    const [first, second] = rules;
    expect(first?.condition).toMatchObject({ resourceTypes: ['main_frame'], requestDomains: ['books.a.org'] });
    expect(first?.action.redirect.regexSubstitution).toBe('chrome-extension://abc/reader.html#/open?url=\\0');
    const pattern = first?.condition.regexFilter ?? '';
    expect(matches(pattern, 'https://books.a.org/x/y.epub')).toBe(true);
    expect(matches(pattern, 'https://books.a.org/y.EPUB3?token=1')).toBe(true);
    expect(matches(pattern, 'https://books.a.org/y.epub.noimages')).toBe(true);
    expect(matches(pattern, 'https://books.a.org/y.pdf')).toBe(false);
    expect(matches(pattern, 'https://books.a.org/y.epub/next')).toBe(false);
    expect(matches(pattern, 'http://books.a.org/y.epub')).toBe(false);
    expect(matches(pattern, 'https://evil.org/?u=https://books.a.org/y.epub')).toBe(false);
    expect(matches(second?.condition.regexFilter ?? '', 'http://127.0.0.1:8080/b.epub')).toBe(true);
  });

  it('writes one rule for all sites, and a file rule only when asked', () => {
    const rules = buildRules({ ...base, mode: 'all', allSitesGranted: true });
    expect(rules).toHaveLength(1);
    expect(rules[0]?.condition.requestDomains).toBeUndefined();
    expect(matches(rules[0]?.condition.regexFilter ?? '', 'https://x.org/a.epub')).toBe(true);
    const withFile = buildRules({ ...base, mode: 'all', allSitesGranted: true, includeFile: true });
    expect(withFile).toHaveLength(2);
    expect(matches(withFile[1]?.condition.regexFilter ?? '', 'file:///home/reader/a.epub')).toBe(true);
  });

  it('skips a malformed site', () => {
    expect(buildRules({ ...base, mode: 'sites', sites: ['https://*/*', 'file:///*'] })).toEqual([]);
  });
});
