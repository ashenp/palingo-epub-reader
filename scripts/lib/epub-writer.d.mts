/** Types for the EPUB writer (scripts/lib/epub-writer.mjs), for the TypeScript tests that import it. */
export interface EpubChapter {
  id: string;
  title: string;
  body: string;
  head?: string;
  inToc?: boolean;
  linear?: boolean;
  properties?: string;
}

export interface EpubBook {
  identifier: string;
  title: string;
  author?: string;
  language: string;
  dir?: 'ltr' | 'rtl';
  css?: string;
  /** Ready-made `<li>` markup for the contents list (nested lists allowed). */
  navItems?: string;
  cover?: { href: string; mediaType: string; data: Uint8Array };
  chapters: EpubChapter[];
  resources?: { id: string; href: string; mediaType: string; data: Uint8Array | string; properties?: string }[];
}

export function xmlEscape(value: string): string;
export function buildEpub(book: EpubBook): Uint8Array;
