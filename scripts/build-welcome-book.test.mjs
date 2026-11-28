import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { palingoUrl } from '../src/palingo/link';
import { buildWelcomeBook, inline, LOCALE_TAGS, parseSource, WELCOME_PALINGO_URL } from './build-welcome-book.mjs';

const source = (locale) => readFileSync(join(process.cwd(), 'content/welcome-book', `${locale}.txt`), 'utf8');

/** Read the local file headers in order (fflate's unzip does not keep order or method). */
function zipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = [];
  let at = 0;
  while (at + 30 <= bytes.length && view.getUint32(at, true) === 0x04034b50) {
    const method = view.getUint16(at + 8, true);
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const extraLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + nameLength));
    entries.push({ name, method });
    at += 30 + nameLength + extraLength + size;
  }
  return entries;
}

describe('welcome-book builder', () => {
  it('uses the same Palingo URL as the link builder', () => {
    expect(WELCOME_PALINGO_URL).toBe(palingoUrl('welcome-book'));
  });

  for (const locale of Object.keys(LOCALE_TAGS)) {
    it(`builds a valid EPUB 3 container for ${locale}`, () => {
      const bytes = buildWelcomeBook(locale, source(locale));
      const entries = zipEntries(bytes);
      expect(entries[0]).toEqual({ name: 'mimetype', method: 0 });
      const files = unzipSync(bytes);
      expect(new TextDecoder().decode(files.mimetype)).toBe('application/epub+zip');
      const container = new TextDecoder().decode(files['META-INF/container.xml']);
      expect(container).toContain('full-path="OEBPS/package.opf"');
      const opf = new TextDecoder().decode(files['OEBPS/package.opf']);
      expect(opf).toContain('version="3.0"');
      expect(opf).toContain(`<dc:language>${LOCALE_TAGS[locale]}</dc:language>`);
      expect(opf).toContain('properties="nav"');
      expect(opf).toContain('properties="cover-image"');
      const nav = new TextDecoder().decode(files['OEBPS/nav.xhtml']);
      expect(nav).toContain('epub:type="toc"');
      expect((nav.match(/<li>/g) ?? []).length).toBe(4);
      const all = ['reading', 'search', 'highlights', 'translate']
        .map((id) => new TextDecoder().decode(files[`OEBPS/${id}.xhtml`]))
        .join('\n');
      expect((all.match(/epub:type="noteref"/g) ?? []).length).toBe(1);
      expect((all.match(/epub:type="footnote"/g) ?? []).length).toBe(1);
      expect(all).toContain('href="search.xhtml"');
      expect(all).toContain(WELCOME_PALINGO_URL.replaceAll('&', '&amp;'));
      for (const id of ['reading', 'search', 'highlights', 'translate']) {
        const doc = new DOMParser().parseFromString(
          new TextDecoder().decode(files[`OEBPS/${id}.xhtml`]),
          'application/xhtml+xml',
        );
        expect(doc.querySelector('parsererror')).toBeNull();
      }
    });
  }

  it('rejects a source without the four chapters or the footnote', () => {
    expect(() => parseSource('title: T\ncover: C\nauthor: A\ncontents: C\n\n# reading | R\n\nText.\n')).toThrow();
  });

  it('escapes text and turns markup into links', () => {
    expect(inline('A < B [see](#search) [^1]')).toBe(
      'A &lt; B <a href="search.xhtml">see</a> <sup><a epub:type="noteref" role="doc-noteref" href="#fn1" id="fnref1">1</a></sup>',
    );
  });
});
