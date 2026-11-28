// Types for the parts of the vendored foliate-js that the adapter uses.
// The `@foliate/*` alias points to `vendor/foliate-js/*` (see wxt.config.ts).
// Only `src/engine/` may import these modules.

declare module '@foliate/view.js' {
  export interface FoliateTocItem {
    id?: number;
    label: string;
    href: string;
    subitems?: FoliateTocItem[] | null;
  }

  export interface FoliateSection {
    id: string;
    cfi: string;
    size: number;
    linear?: string;
    load(): Promise<string> | string;
    unload?(): void;
    createDocument(): Promise<Document>;
    resolveHref?(href: string): string;
  }

  export interface FoliateResolved {
    index: number;
    anchor: (doc: Document) => Element | Range | number | null;
  }

  export interface FoliateBook {
    sections: FoliateSection[];
    toc?: FoliateTocItem[];
    dir?: string;
    metadata?: Record<string, unknown>;
    rendition?: { layout?: string; spread?: string; orientation?: string };
    transformTarget?: EventTarget;
    resolveHref(href: string): FoliateResolved | null;
    isExternal(href: string): boolean;
    getCover(): Promise<Blob | null>;
    destroy(): void;
  }

  export interface FoliateRenderer extends HTMLElement {
    setStyles(styles: string | [string, string]): void;
    getContents(): { index: number; doc: Document; overlayer?: unknown }[];
    readonly page: number;
    readonly pages: number;
    readonly scrolled: boolean;
    readonly start: number;
    readonly end: number;
    readonly size: number;
    readonly viewSize: number;
    next(distance?: number): Promise<void>;
    prev(distance?: number): Promise<void>;
    destroy(): void;
  }

  export interface FoliateRelocateDetail {
    fraction: number;
    section?: { current: number; total: number };
    tocItem?: FoliateTocItem | null;
    cfi: string;
    range: Range;
  }

  export interface FoliateHistory extends EventTarget {
    readonly canGoBack: boolean;
    back(): void;
  }

  export class View extends HTMLElement {
    book: FoliateBook;
    renderer: FoliateRenderer;
    isFixedLayout: boolean;
    history: FoliateHistory;
    open(book: FoliateBook): Promise<void>;
    close(): void;
    init(options: { lastLocation?: string | null; showTextStart?: boolean }): Promise<void>;
    goTo(target: string | number): Promise<FoliateResolved | undefined>;
    goToFraction(fraction: number): Promise<void>;
    prev(distance?: number): Promise<void>;
    next(distance?: number): Promise<void>;
    goLeft(): Promise<void>;
    goRight(): Promise<void>;
    getCFI(index: number, range?: Range): string;
    resolveNavigation(target: string | number): FoliateResolved | undefined;
    getSectionFractions(): number[];
    getTOCItemOf(target: string): Promise<FoliateTocItem | null | undefined>;
    addAnnotation(annotation: { value: string; [key: string]: unknown }): Promise<unknown>;
    deleteAnnotation(annotation: { value: string }): Promise<unknown>;
    search(options: {
      query: string;
      matchCase?: boolean;
      matchDiacritics?: boolean;
      matchWholeWords?: boolean;
      draw?: unknown;
      drawOptions?: unknown;
    }): AsyncGenerator<
      | 'done'
      | { progress: number }
      | { label: string; subitems: { cfi: string; excerpt: { pre: string; match: string; post: string } }[] }
    >;
    clearSearch(): void;
    deselect(): void;
  }
}

declare module '@foliate/epub.js' {
  import type { FoliateBook } from '@foliate/view.js';

  export interface ZipLoader {
    loadText(name: string): Promise<string | null> | string | null;
    loadBlob(name: string, type?: string): Promise<Blob | null> | Blob | null;
    getSize(name: string): number;
    sha1?: (text: string) => Promise<Uint8Array>;
  }

  export class EPUB {
    constructor(loader: ZipLoader);
    init(): Promise<FoliateBook>;
  }
}

declare module '@foliate/epubcfi.js' {
  export function compare(a: string, b: string): number;
  export function collapse(cfi: string, toEnd?: boolean): string;
  export function joinIndir(...parts: string[]): string;
  export function fromRange(range: Range): string;
  export const isCFI: RegExp;
}

declare module '@foliate/overlayer.js' {
  export const Overlayer: {
    highlight(rects: DOMRectList, options?: { color?: string }): SVGElement;
    outline(rects: DOMRectList, options?: { color?: string; width?: number; radius?: number }): SVGElement;
  };
}

declare module '@foliate/vendor/zip.js' {
  export function configure(options: { useWebWorkers?: boolean }): void;
  export class BlobReader {
    constructor(blob: Blob);
  }
  export class TextWriter {
    private readonly brand: 'text';
  }
  export class BlobWriter {
    private readonly brand: 'blob';
    constructor(type?: string);
  }
  export interface ZipEntry {
    filename: string;
    directory: boolean;
    uncompressedSize: number;
    encrypted?: boolean;
    getData(writer: TextWriter): Promise<string>;
    getData(writer: BlobWriter): Promise<Blob>;
  }
  export class ZipReader {
    constructor(reader: BlobReader);
    getEntries(): Promise<ZipEntry[]>;
    close(): Promise<void>;
  }
}
