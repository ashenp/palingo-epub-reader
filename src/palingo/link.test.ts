import { describe, expect, it } from 'vitest';
import { isWelcomePalingoLink, palingoUrl } from './link';

describe('Palingo link', () => {
  it('builds the exact URL for each place', () => {
    const base =
      'https://app.palingo.pro/ebook/?utm_source=palingo-epub-reader&utm_medium=extension&utm_campaign=translate-book&utm_content=';
    expect(palingoUrl('reader-toolbar')).toBe(`${base}reader-toolbar`);
    expect(palingoUrl('shelf-menu')).toBe(`${base}shelf-menu`);
    expect(palingoUrl('welcome-book')).toBe(`${base}welcome-book`);
  });

  it('recognizes the welcome-book link', () => {
    expect(isWelcomePalingoLink(palingoUrl('welcome-book'))).toBe(true);
    expect(isWelcomePalingoLink('https://app.palingo.pro/ebook/')).toBe(true);
    expect(isWelcomePalingoLink('https://example.org/ebook/')).toBe(false);
    expect(isWelcomePalingoLink('not a url')).toBe(false);
  });
});
