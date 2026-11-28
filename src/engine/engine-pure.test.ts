import { describe, expect, it } from 'vitest';
import { bookCss, lineLengthPx, rendererAttributes, resolveColumnCount } from './book-style';
import { detectDrm, hasZipSignature } from './container';
import {
  flattenToc,
  formatContributors,
  joinSectionPath,
  normalizeMetadata,
  normalizeToc,
  pickLanguageMap,
  tocParents,
} from './metadata';
import { cloneNoteContent, isRemoteUrl, sanitizeMarkup, stripRemoteCss } from './sanitize';
import type { Appearance } from './types';

const appearance: Appearance = {
  colors: { background: '#FFFEFA', text: '#1C2433', link: '#12305A', selection: '#F2D58A88', dark: false },
  font: 'newsreader',
  fontStacks: { newsreader: '"Newsreader Variable", serif', literata: 'L', inter: 'I', serif: 'S', sans: 'X' },
  fontFaces: '@font-face{font-family:"Newsreader Variable"}',
  fontSize: 18,
  lineHeight: 1.6,
  margin: 'medium',
  justify: false,
  hyphenate: true,
  flow: 'paginated',
  columns: 'auto',
  animated: true,
};

describe('metadata', () => {
  it('picks a language map value', () => {
    expect(pickLanguageMap('  Title ')).toBe('Title');
    expect(pickLanguageMap({ ja: '草枕', en: 'Kusamakura' }, 'en')).toBe('Kusamakura');
    expect(pickLanguageMap({ ja: '草枕', en: 'Kusamakura' }, 'fr')).toBe('草枕');
    expect(pickLanguageMap(undefined)).toBe('');
  });
  it('joins contributors and removes duplicates', () => {
    expect(formatContributors([{ name: 'A' }, 'B', { name: { en: 'A' } }])).toBe('A, B');
    expect(formatContributors(null)).toBe('');
  });
  it('normalizes the package metadata', () => {
    const meta = normalizeMetadata(
      { title: 'T', author: [{ name: 'X' }], language: ['ar'], description: '<p>One &amp; two</p>' },
      { dir: 'rtl', layout: 'pre-paginated' },
    );
    expect(meta).toMatchObject({
      title: 'T',
      author: 'X',
      language: 'ar',
      description: 'One & two',
      dir: 'rtl',
      fixedLayout: true,
    });
  });
  it('normalizes and flattens the table of contents', () => {
    const toc = normalizeToc([
      { id: 0, label: ' One ', href: 'a.xhtml', subitems: [{ id: 1, label: 'Two', href: 'a.xhtml#b' }] },
      { label: 'Three', href: 'c.xhtml' },
    ]);
    expect(flattenToc(toc).map((item) => [item.id, item.label])).toEqual([
      [0, 'One'],
      [1, 'Two'],
      [2, 'Three'],
    ]);
  });
});

describe('nested labels', () => {
  const toc = normalizeToc([
    {
      id: 0,
      label: 'Alice’s Adventures in Wonderland',
      href: 'a.xhtml',
      subitems: [{ id: 1, label: 'I: Down the Rabbit-Hole', href: 'b.xhtml' }],
    },
    { id: 2, label: 'Book Four', href: 'c.xhtml', subitems: [{ id: 3, label: 'XI', href: 'd.xhtml' }] },
  ]);

  it('maps a nested entry to its parent', () => {
    expect([...tocParents(toc)]).toEqual([
      [1, 'Alice’s Adventures in Wonderland'],
      [3, 'Book Four'],
    ]);
    expect(joinSectionPath({ parent: 'Book Four', label: 'XI' })).toBe('Book Four · XI');
    expect(joinSectionPath({ parent: '', label: 'XI' })).toBe('XI');
  });

  it('leaves out a parent that equals the book title, after trimming and case folding', () => {
    expect([...tocParents(toc, '  alice’s adventures  IN wonderland ')]).toEqual([[3, 'Book Four']]);
    expect([...tocParents(toc, 'Alice’s Adventures in Wonderland')]).toEqual([[3, 'Book Four']]);
    expect([...tocParents(toc, 'Through the Looking-Glass')]).toHaveLength(2);
  });
});

describe('container checks', () => {
  it('detects the ZIP signature', () => {
    expect(hasZipSignature(new Uint8Array([0x50, 0x4b, 3, 4]))).toBe(true);
    expect(hasZipSignature(new Uint8Array([0x25, 0x50, 0x44, 0x46]))).toBe(false);
  });
  it('treats font obfuscation as not DRM and other encryption as DRM', () => {
    const font = '<EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/>';
    const adept = '<EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/>';
    expect(detectDrm(null, false)).toBe(false);
    expect(detectDrm(font, false)).toBe(false);
    expect(detectDrm(font + adept, false)).toBe(true);
    expect(detectDrm(null, true)).toBe(true);
  });
});

describe('book style', () => {
  it('resolves columns', () => {
    expect(resolveColumnCount('auto', 1440, 900)).toBe(2);
    expect(resolveColumnCount('auto', 900, 700)).toBe(1);
    expect(resolveColumnCount('2', 390, 844)).toBe(1);
    expect(resolveColumnCount('1', 1440, 900)).toBe(1);
  });
  it('makes renderer attributes', () => {
    const attrs = rendererAttributes(appearance, 1440, 900);
    expect(attrs).toMatchObject({ flow: 'paginated', 'max-column-count': '2', margin: '72px', gap: '6%' });
    expect(attrs['max-inline-size']).toBe(`${lineLengthPx(18)}px`);
    expect(rendererAttributes({ ...appearance, flow: 'scrolled' }, 1440, 900)['max-column-count']).toBe('1');
  });
  it('limits hyphenation to long words only when hyphenation is on', () => {
    expect(bookCss(appearance)).toContain('hyphens: auto !important; hyphenate-limit-chars: 9 4 4 !important;');
    const off = bookCss({ ...appearance, hyphenate: false });
    expect(off).toContain('hyphens: manual !important;');
    expect(off).not.toContain('hyphenate-limit-chars');
  });

  it('writes the font, size, and dark rules', () => {
    const css = bookCss(appearance);
    expect(css).toContain('font-size: 18px');
    expect(css).toContain('"Newsreader Variable"');
    expect(css).not.toContain('text-align: justify');
    const dark = bookCss({
      ...appearance,
      font: 'publisher',
      justify: true,
      colors: { ...appearance.colors, dark: true },
    });
    expect(dark).not.toContain('font-family: "Newsreader');
    expect(dark).toContain('text-align: justify');
    expect(dark).toContain('color-scheme: dark');
  });
});

describe('sanitize', () => {
  it('detects remote URLs', () => {
    expect(isRemoteUrl('https://x.org/a.png')).toBe(true);
    expect(isRemoteUrl('//x.org/a.png')).toBe(true);
    expect(isRemoteUrl('images/a.png')).toBe(false);
    expect(isRemoteUrl('blob:chrome-extension://x/1')).toBe(false);
  });
  it('strips remote CSS references', () => {
    const css = stripRemoteCss(
      '@import url("https://a.org/x.css");\nb{background:url(https://a.org/i.png)} c{background:url(local.png)}',
    );
    expect(css).not.toContain('a.org');
    expect(css).toContain('url(local.png)');
  });
  it('removes scripts, handlers, and remote sources from XHTML', () => {
    const xhtml = `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><script src="a.js"></script><link rel="stylesheet" href="https://x.org/a.css"/></head><body><p onclick="x()">Hi</p><img src="https://x.org/i.png"/><img src="local.png"/><a href="https://x.org">link</a><script>x()</script></body></html>`;
    const out = sanitizeMarkup(xhtml, 'application/xhtml+xml');
    expect(out).not.toContain('<script');
    expect(out).not.toContain('onclick');
    expect(out).not.toContain('x.org/i.png');
    expect(out).not.toContain('x.org/a.css');
    expect(out).toContain('local.png');
    expect(out).toContain('href="https://x.org"');
  });
  it('removes ping and attributionsrc from every element', () => {
    const xhtml = `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><body><a href="https://x.org/a" ping="https://x.org/ping">a</a><area href="b.html" ping="https://x.org/p2"/><a href="c.html" attributionsrc="https://x.org/r">c</a><img src="i.png" attributionsrc=""/></body></html>`;
    const out = sanitizeMarkup(xhtml, 'application/xhtml+xml');
    expect(out).not.toContain('ping');
    expect(out).not.toContain('attributionsrc');
    expect(out).toContain('href="https://x.org/a"');
    expect(out).toContain('src="i.png"');
  });
  it('leaves backlinks out of a copied note', () => {
    const xml = `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><ol>
<li id="n1" epub:type="endnote"><p>Denísov. <a href="ch1.xhtml#r1" epub:type="backlink" role="doc-backlink">↩︎</a></p></li>
<li id="n2"><p>Role only. <a href="ch1.xhtml#r2" role="doc-backlink">back</a></p></li>
<li id="n3"><p>Arrow only. <a href="ch1.xhtml#r3">↩</a></p></li>
<li id="n4"><p>A <a href="other.xhtml">real link</a> stays.</p></li>
</ol></body></html>`;
    const doc = new DOMParser().parseFromString(xml, 'application/xhtml+xml');
    const copy = (id: string) => cloneNoteContent(doc.getElementById(id) as Element, document).innerHTML;
    expect(copy('n1')).toBe('<p>Denísov.</p>');
    expect(copy('n2')).toBe('<p>Role only.</p>');
    expect(copy('n3')).toBe('<p>Arrow only.</p>');
    expect(copy('n4')).toBe('<p>A real link stays.</p>');
  });
  it('copies a note as clean text', () => {
    const source = new DOMParser().parseFromString(
      '<aside><p>A <em onclick="x()">note</em><img src="x.png"/><script>bad()</script>.</p></aside>',
      'text/html',
    ).body.firstElementChild as Element;
    const out = cloneNoteContent(source, document);
    expect(out.innerHTML).toBe('<p>A <em>note</em>.</p>');
  });
});
