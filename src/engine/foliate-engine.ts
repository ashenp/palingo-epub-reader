import * as CFI from '@foliate/epubcfi.js';
import type { FoliateBook, FoliateRelocateDetail, View } from '@foliate/view.js';
import { bookCss, fixedLayoutCss, rendererAttributes } from './book-style';
import { assertZip, detectDrm } from './container';
import {
  chooseTicks,
  flattenToc,
  joinSectionPath,
  normalizeMetadata,
  normalizeToc,
  type SectionPath,
  tocParents,
} from './metadata';
import { cloneNoteContent, isScriptType, sanitizeMarkup, stripRemoteCss } from './sanitize';
import {
  type Appearance,
  type BookEngine,
  type BookEngineEvents,
  type BookEngineListener,
  BookError,
  type DrawnHighlight,
  type HighlightColor,
  type Location,
  type ParsedBook,
  type ScreenRect,
  type SearchEvent,
  type TocItem,
} from './types';

const MARKUP_TYPES = new Set(['application/xhtml+xml', 'text/html', 'image/svg+xml']);
const OPS_NS = 'http://www.idpf.org/2007/ops';

/** Highlight fills (SPEC section 6.2). */
export const HIGHLIGHT_FILLS: Record<HighlightColor, string> = {
  gold: '#F2D58A',
  rose: '#F4B8B0',
  sage: '#BFD9B4',
  sky: '#B5D3EE',
};

interface ZipLoader {
  loadText(name: string): Promise<string | null>;
  loadBlob(name: string, type?: string): Promise<Blob | null>;
  getSize(name: string): number;
  has(name: string): boolean;
}

async function makeZipLoader(file: Blob): Promise<ZipLoader> {
  const { configure, ZipReader, BlobReader, TextWriter, BlobWriter } = await import('@foliate/vendor/zip.js');
  configure({ useWebWorkers: false });
  const reader = new ZipReader(new BlobReader(file));
  let entries: Awaited<ReturnType<typeof reader.getEntries>>;
  try {
    entries = await reader.getEntries();
  } catch (error) {
    throw new BookError('damaged', 'Cannot read the ZIP directory', { cause: error });
  }
  const map = new Map(entries.map((entry) => [entry.filename, entry]));
  return {
    has: (name) => map.has(name),
    loadText: async (name) => {
      const entry = map.get(name);
      return entry ? entry.getData(new TextWriter()) : null;
    },
    loadBlob: async (name, type) => {
      const entry = map.get(name);
      return entry ? entry.getData(new BlobWriter(type)) : null;
    },
    getSize: (name) => map.get(name)?.uncompressedSize ?? 0,
  };
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function toScreenRect(rect: DOMRect | DOMRectReadOnly, frame: DOMRect | null): ScreenRect {
  const dx = frame?.left ?? 0;
  const dy = frame?.top ?? 0;
  return {
    left: rect.left + dx,
    top: rect.top + dy,
    right: rect.right + dx,
    bottom: rect.bottom + dy,
    width: rect.width,
    height: rect.height,
  };
}

function frameRectOf(doc: Document): DOMRect | null {
  const frame = doc.defaultView?.frameElement;
  return frame ? frame.getBoundingClientRect() : null;
}

function isFootnoteLink(a: Element): boolean {
  const types = new Set((a.getAttributeNS(OPS_NS, 'type') ?? '').split(/\s+/));
  const roles = new Set((a.getAttribute('role') ?? '').split(/\s+/));
  if (['noteref', 'biblioref', 'glossref'].some((t) => types.has(t))) return true;
  if (['doc-noteref', 'doc-biblioref', 'doc-glossref'].some((r) => roles.has(r))) return true;
  if (types.has('backlink') || roles.has('doc-backlink')) return false;
  const view = a.ownerDocument.defaultView;
  const isSuper = (el: Element | null): boolean => {
    if (!el) return false;
    if (el.localName === 'sup') return true;
    const align = view?.getComputedStyle(el).verticalAlign ?? '';
    return align === 'super' || align === 'top' || align === 'text-top';
  };
  return isSuper(a) || (a.children.length === 1 && isSuper(a.children[0] ?? null)) || isSuper(a.parentElement);
}

const INLINE = 'a, span, sup, sub, em, strong, i, b, small, big';

function extractNote(target: Element): Element {
  let el: Element = target;
  while (el.matches(INLINE) && el.parentElement && el.parentElement.localName !== 'body') {
    el = el.parentElement;
  }
  if (el.matches(INLINE)) {
    const sibling = target.nextElementSibling;
    if (sibling) return sibling;
  }
  return el;
}

function drawHighlight(dark: boolean) {
  return (rects: DOMRectList, options?: { color?: string }) => {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('fill', options?.color ?? HIGHLIGHT_FILLS.gold);
    g.style.mixBlendMode = dark ? 'screen' : 'multiply';
    g.style.opacity = dark ? '0.35' : '1';
    for (const { left, top, height, width } of Array.from(rects)) {
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      el.setAttribute('x', String(left));
      el.setAttribute('y', String(top));
      el.setAttribute('height', String(height));
      el.setAttribute('width', String(width));
      g.append(el);
    }
    return g;
  };
}

function drawSearchMark(color: string) {
  return (rects: DOMRectList) => {
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('fill', 'none');
    g.setAttribute('stroke', color);
    g.setAttribute('stroke-width', '2');
    for (const { left, top, height, width } of Array.from(rects)) {
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      el.setAttribute('x', String(left - 2));
      el.setAttribute('y', String(top - 1));
      el.setAttribute('height', String(height + 2));
      el.setAttribute('width', String(width + 4));
      el.setAttribute('rx', '3');
      g.append(el);
    }
    return g;
  };
}

/** The foliate-js adapter. The only code that imports `vendor/foliate-js`. */
export class FoliateEngine implements BookEngine {
  #book: FoliateBook | null = null;
  #view: View | null = null;
  #host: HTMLElement | null = null;
  #toc: TocItem[] = [];
  #flatToc: TocItem[] = [];
  /** Nested entry ID → parent label (one level). */
  #parents = new Map<number, string>();
  #appearance: Appearance | null = null;
  #listeners = new Map<keyof BookEngineEvents, Set<(detail: never) => void>>();
  #highlights = new Map<string, DrawnHighlight>();
  #highlightIndex = new Map<string, number>();
  #resizeObserver: ResizeObserver | null = null;
  #lastSize = { width: 0, height: 0 };
  #lastScrollTop = 0;
  #selectionTimer = 0;
  #pendingPageClick = 0;
  #searchColor = '#9A7030';
  #destroyed = false;
  #wheelLocked = false;
  #attributesPending = false;

  on<K extends keyof BookEngineEvents>(event: K, listener: BookEngineListener<K>): () => void {
    let set = this.#listeners.get(event);
    if (!set) {
      set = new Set();
      this.#listeners.set(event, set);
    }
    set.add(listener as (detail: never) => void);
    return () => set.delete(listener as (detail: never) => void);
  }

  #emit<K extends keyof BookEngineEvents>(event: K, detail: BookEngineEvents[K]): void {
    for (const listener of this.#listeners.get(event) ?? []) {
      (listener as BookEngineListener<K>)(detail);
    }
  }

  async open(file: Blob): Promise<ParsedBook> {
    await assertZip(file);
    const loader = await makeZipLoader(file);
    const encryption = await loader.loadText('META-INF/encryption.xml').catch(() => null);
    if (detectDrm(encryption, loader.has('META-INF/rights.xml'))) throw new BookError('drm');
    if (!loader.has('META-INF/container.xml')) throw new BookError('damaged', 'No container file');
    const { EPUB } = await import('@foliate/epub.js');
    let book: FoliateBook;
    try {
      book = await new EPUB(loader).init();
    } catch (error) {
      throw new BookError('damaged', 'Cannot read the package', { cause: error });
    }
    if (!book.sections?.length) throw new BookError('damaged', 'The book has no sections');
    this.#installContentFilter(book);
    this.#book = book;
    this.#toc = normalizeToc(book.toc as never);
    this.#flatToc = flattenToc(this.#toc);
    const metadata = normalizeMetadata(book.metadata, {
      dir: book.dir,
      layout: book.rendition?.layout,
    });
    // A parent that repeats the book title is left out of the labels.
    this.#parents = tocParents(this.#toc, metadata.title);
    let cover: Blob | null = null;
    try {
      cover = await book.getCover();
    } catch {
      cover = null;
    }
    return { metadata, toc: this.#toc, cover };
  }

  /** Block scripts and remote references before the engine makes blob URLs. */
  #installContentFilter(book: FoliateBook): void {
    const target = book.transformTarget;
    if (!target) return;
    target.addEventListener('load', (event) => {
      const detail = (event as CustomEvent<{ isScript: boolean; type: string; allow: boolean }>).detail;
      if (detail.isScript || isScriptType(detail.type ?? '')) detail.allow = false;
    });
    target.addEventListener('data', (event) => {
      const detail = (event as CustomEvent<{ data: unknown; type: string }>).detail;
      const type = detail.type;
      if (MARKUP_TYPES.has(type)) {
        detail.data = Promise.resolve(detail.data).then((data) =>
          typeof data === 'string' ? sanitizeMarkup(data, type) : data,
        );
      } else if (type === 'text/css') {
        detail.data = Promise.resolve(detail.data).then((data) =>
          typeof data === 'string' ? stripRemoteCss(data) : data,
        );
      }
    });
  }

  mount(host: HTMLElement): void {
    this.#host = host;
  }

  async display(cfi?: string | null): Promise<void> {
    const book = this.#book;
    const host = this.#host;
    if (!book || !host) throw new Error('open() and mount() must run before display()');
    await import('@foliate/view.js');
    const view = document.createElement('foliate-view') as View;
    view.style.display = 'block';
    view.style.width = '100%';
    view.style.height = '100%';
    host.append(view);
    this.#view = view;
    this.#bindView(view);
    await view.open(book);
    if (this.#destroyed) return;
    view.renderer.addEventListener('scroll', () => this.#onScroll());
    this.#applyAppearance();
    this.#resizeObserver = new ResizeObserver(() => this.#onResize());
    this.#resizeObserver.observe(host);
    // The renderer's resize observer fires once after it is attached. Let it
    // fire before the first section loads: the upstream paginator cannot
    // render a frame that is still loading.
    await nextFrame();
    await nextFrame();
    let start = cfi ?? null;
    if (start && !view.resolveNavigation(start)) start = null;
    await view.init({ lastLocation: start, showTextStart: !start });
  }

  #bindView(view: View): void {
    view.addEventListener('relocate', (event) =>
      this.#onRelocate((event as CustomEvent<FoliateRelocateDetail>).detail),
    );
    view.addEventListener('load', (event) => {
      const { doc, index } = (event as CustomEvent<{ doc: Document; index: number }>).detail;
      this.#onLoad(doc, index);
    });
    view.addEventListener('external-link', (event) => {
      event.preventDefault();
      const { href_ } = (event as CustomEvent<{ href_: string }>).detail;
      this.#emit('external-link', { href: href_ });
    });
    view.addEventListener('link', (event) => {
      const custom = event as CustomEvent<{ a: Element; href: string }>;
      const { a, href } = custom.detail;
      if (isFootnoteLink(a)) {
        event.preventDefault();
        void this.#showFootnote(a, href);
        return;
      }
      // Follow the link here, then tell the host that Back is possible.
      event.preventDefault();
      void view.goTo(href).then(() => this.#emit('internal-link', { canGoBack: view.history.canGoBack }));
    });
    view.addEventListener('draw-annotation', (event) => {
      const { draw, annotation } = (
        event as CustomEvent<{
          draw: (fn: unknown, options: unknown) => void;
          annotation: { value: string; color?: HighlightColor };
        }>
      ).detail;
      const color = HIGHLIGHT_FILLS[annotation.color ?? 'gold'];
      draw(drawHighlight(this.#appearance?.colors.dark ?? false), { color });
    });
    view.addEventListener('show-annotation', (event) => {
      const { value, range } = (event as CustomEvent<{ value: string; range: Range }>).detail;
      window.clearTimeout(this.#pendingPageClick);
      const doc = range.startContainer.ownerDocument;
      const rect = toScreenRect(range.getBoundingClientRect(), doc ? frameRectOf(doc) : null);
      this.#emit('highlight-click', { cfi: value, rect });
    });
    view.addEventListener('create-overlay', (event) => {
      const { index } = (event as CustomEvent<{ index: number }>).detail;
      for (const highlight of this.#highlights.values()) {
        if (this.#indexOf(highlight.cfi) === index) {
          void view.addAnnotation({ value: highlight.cfi, color: highlight.color });
        }
      }
    });
  }

  #indexOf(cfi: string): number {
    const cached = this.#highlightIndex.get(cfi);
    if (cached !== undefined) return cached;
    const index = this.#view?.resolveNavigation(cfi)?.index ?? -1;
    this.#highlightIndex.set(cfi, index);
    return index;
  }

  #onRelocate(detail: FoliateRelocateDetail): void {
    const view = this.#view;
    if (!view) return;
    const renderer = view.renderer;
    const index = detail.section?.current ?? 0;
    let endCfi = detail.cfi;
    try {
      const end = detail.range.cloneRange();
      end.collapse(false);
      endCfi = view.getCFI(index, end);
    } catch {
      endCfi = detail.cfi;
    }
    let page: number | null = null;
    let pages: number | null = null;
    if (!view.isFixedLayout && !renderer.scrolled && renderer.pages > 2) {
      pages = renderer.pages - 2;
      page = Math.min(pages, Math.max(1, renderer.page));
    }
    let excerpt = '';
    try {
      excerpt = detail.range.toString().replace(/\s+/g, ' ').trim().slice(0, 200);
    } catch {
      excerpt = '';
    }
    const location: Location = {
      cfi: detail.cfi,
      endCfi,
      excerpt,
      fraction: Number.isFinite(detail.fraction) ? Math.min(1, Math.max(0, detail.fraction)) : 0,
      ...this.#pathOf(detail.tocItem),
      tocId: typeof detail.tocItem?.id === 'number' ? detail.tocItem.id : null,
      sectionIndex: index,
      page,
      pages,
    };
    this.#emit('relocate', location);
  }

  #onScroll(): void {
    const renderer = this.#view?.renderer;
    if (!renderer?.scrolled) return;
    const top = renderer.start;
    if (Math.abs(top - this.#lastScrollTop) < 4) return;
    const direction = top > this.#lastScrollTop ? 'down' : 'up';
    this.#lastScrollTop = top;
    this.#emit('scroll', { direction });
  }

  /** In scrolled mode, a wheel at the end of a chapter continues into the next one. */
  #onScrolledWheel(deltaY: number): void {
    const renderer = this.#view?.renderer;
    if (!renderer?.scrolled || this.#wheelLocked) return;
    const atEnd = renderer.viewSize - renderer.end <= 2;
    const atStart = renderer.start <= 0;
    if ((deltaY > 0 && atEnd) || (deltaY < 0 && atStart)) {
      this.#wheelLocked = true;
      const turn = deltaY > 0 ? this.next() : this.prev();
      void turn.finally(() => {
        window.setTimeout(() => {
          this.#wheelLocked = false;
        }, 400);
      });
    }
  }

  #onLoad(doc: Document, index: number): void {
    if (this.#attributesPending) this.#applyAttributes();
    doc.addEventListener('selectionchange', () => {
      window.clearTimeout(this.#selectionTimer);
      this.#selectionTimer = window.setTimeout(() => this.#reportSelection(doc, index), 250);
    });
    doc.addEventListener('pointerdown', () => {
      window.clearTimeout(this.#selectionTimer);
    });
    doc.addEventListener('keydown', (event) => {
      this.#emit('keydown', event);
    });
    let lastMove = 0;
    doc.addEventListener('mousemove', (event) => {
      if (event.timeStamp - lastMove < 100) return;
      lastMove = event.timeStamp;
      this.#emit('pointer-move', undefined);
    });
    doc.addEventListener('click', (event) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if ((event.target as Element | null)?.closest?.('a[href]')) return;
      const selection = doc.getSelection();
      if (selection && !selection.isCollapsed) return;
      const frame = frameRectOf(doc);
      const host = this.#host?.getBoundingClientRect();
      if (!host) return;
      const x = event.clientX + (frame?.left ?? 0) - host.left;
      const ratio = x / host.width;
      const zone = ratio < 0.2 ? 'left' : ratio > 0.8 ? 'right' : 'middle';
      window.clearTimeout(this.#pendingPageClick);
      // A click on a highlight cancels this in the same task.
      this.#pendingPageClick = window.setTimeout(() => this.#emit('page-click', { x, zone }), 0);
    });
    doc.addEventListener(
      'wheel',
      (event) => {
        if (this.#view?.renderer.scrolled) {
          this.#onScrolledWheel(event.deltaY);
          return;
        }
        this.#emit('wheel', { deltaX: event.deltaX, deltaY: event.deltaY });
      },
      { passive: true },
    );
  }

  #reportSelection(doc: Document, index: number): void {
    const selection = doc.getSelection();
    if (!selection || selection.isCollapsed || !selection.rangeCount) {
      this.#emit('selection', null);
      return;
    }
    const range = selection.getRangeAt(0);
    const text = selection.toString().trim();
    if (!text || !this.#view) {
      this.#emit('selection', null);
      return;
    }
    const cfi = this.#view.getCFI(index, range);
    const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 && r.height > 0);
    const frame = frameRectOf(doc);
    const first = rects[0] ?? range.getBoundingClientRect();
    const last = rects[rects.length - 1] ?? first;
    const bounds = range.getBoundingClientRect();
    const rect = toScreenRect(
      new DOMRect(bounds.left, first.top, bounds.width, Math.max(1, last.bottom - first.top)),
      frame,
    );
    this.#emit('selection', { cfi, text, rect });
  }

  async #showFootnote(a: Element, href: string): Promise<void> {
    const book = this.#book;
    if (!book) return;
    const resolved = book.resolveHref(href);
    if (!resolved || resolved.index < 0) {
      await this.goTo(href);
      return;
    }
    const section = book.sections[resolved.index];
    if (!section) return;
    const doc = await section.createDocument();
    const anchor = resolved.anchor(doc);
    const target =
      anchor && typeof anchor === 'object'
        ? 'startContainer' in anchor
          ? anchor.startContainer.parentElement
          : anchor
        : null;
    if (!target) {
      await this.goTo(href);
      return;
    }
    const note = extractNote(target);
    const element = cloneNoteContent(note, document);
    const frame = frameRectOf(a.ownerDocument);
    const rect = toScreenRect(a.getBoundingClientRect(), frame);
    this.#emit('footnote', { element, href, rect });
  }

  #onResize(): void {
    const host = this.#host;
    if (!host) return;
    const { width, height } = host.getBoundingClientRect();
    if (Math.abs(width - this.#lastSize.width) < 1 && Math.abs(height - this.#lastSize.height) < 1) return;
    this.#lastSize = { width, height };
    this.#applyAttributes();
  }

  /** True when the current section frame has loaded. */
  #frameReady(): boolean {
    const contents = this.#view?.renderer?.getContents?.() ?? [];
    if (!contents.length) return true;
    const doc = contents[0]?.doc;
    return Boolean(doc?.body && doc.URL.startsWith('blob:'));
  }

  #applyAttributes(): void {
    const view = this.#view;
    const appearance = this.#appearance;
    const host = this.#host;
    if (!view?.renderer || !appearance || !host || view.isFixedLayout) return;
    if (!this.#frameReady()) {
      // Apply on the next section load event instead (see #onLoad).
      this.#attributesPending = true;
      return;
    }
    this.#attributesPending = false;
    const { width, height } = host.getBoundingClientRect();
    const attributes = rendererAttributes(appearance, width, height);
    for (const [name, value] of Object.entries(attributes)) {
      if (view.renderer.getAttribute(name) !== value) view.renderer.setAttribute(name, value);
    }
    if (appearance.animated) view.renderer.setAttribute('animated', '');
    else view.renderer.removeAttribute('animated');
  }

  #applyAppearance(): void {
    const view = this.#view;
    const appearance = this.#appearance;
    if (!view?.renderer || !appearance) return;
    this.#searchColor = appearance.colors.dark ? '#D2AD68' : '#9A7030';
    view.style.setProperty('background', appearance.colors.background);
    if (view.isFixedLayout) {
      view.renderer.setStyles(fixedLayoutCss(appearance));
      return;
    }
    this.#applyAttributes();
    view.renderer.setStyles(bookCss(appearance));
  }

  setAppearance(appearance: Appearance): void {
    const darkChanged = this.#appearance?.colors.dark !== appearance.colors.dark;
    this.#appearance = appearance;
    this.#applyAppearance();
    if (darkChanged && this.#view) {
      for (const highlight of this.#highlights.values()) {
        void this.#view.addAnnotation({ value: highlight.cfi, color: highlight.color });
      }
    }
  }

  async goTo(target: string): Promise<void> {
    await this.#view?.goTo(target);
  }

  async goToFraction(fraction: number): Promise<void> {
    await this.#view?.goToFraction(Math.min(1, Math.max(0, fraction)));
  }

  async next(): Promise<void> {
    await this.#view?.next();
  }

  async prev(): Promise<void> {
    await this.#view?.prev();
  }

  async goLeft(): Promise<void> {
    await this.#view?.goLeft();
  }

  async goRight(): Promise<void> {
    await this.#view?.goRight();
  }

  back(): void {
    this.#view?.history.back();
  }

  get canGoBack(): boolean {
    return this.#view?.history.canGoBack ?? false;
  }

  /** The label fields of a location for a contents entry, with one level of parent. */
  #pathOf(item: { id?: unknown; label?: unknown } | null | undefined): {
    sectionLabel: string;
    sectionEntry: string;
    sectionParent: string;
  } {
    const label = typeof item?.label === 'string' ? item.label.replace(/\s+/g, ' ').trim() : '';
    const parent = typeof item?.id === 'number' ? (this.#parents.get(item.id) ?? '') : '';
    return { sectionLabel: joinSectionPath({ parent, label }), sectionEntry: label, sectionParent: parent };
  }

  tickFractions(): number[] {
    const view = this.#view;
    const book = this.#book;
    if (!view || !book) return [];
    const fractions = view.getSectionFractions();
    const order = new Map(book.sections.map((section, i) => [section.id, i]));
    const top = this.#toc
      .map((item) => order.get(item.href.split('#')[0] ?? ''))
      .filter((index): index is number => index !== undefined);
    return chooseTicks(fractions, top);
  }

  labelAtFraction(fraction: number): SectionPath {
    const none = { parent: '', label: '' };
    const view = this.#view;
    if (!view) return none;
    const fractions = view.getSectionFractions();
    let index = 0;
    for (let i = 0; i < fractions.length; i++) {
      if ((fractions[i] ?? 0) <= fraction) index = i;
    }
    const book = this.#book;
    const sectionId = book?.sections[index]?.id;
    if (!sectionId) return none;
    // The last table-of-contents entry that points into this section or earlier.
    let found: TocItem | null = null;
    const order = new Map(book.sections.map((section, i) => [section.id, i]));
    for (const item of this.#flatToc) {
      const id = item.href.split('#')[0] ?? '';
      const at = order.get(id);
      if (at !== undefined && at <= index) found = item;
    }
    return found ? { parent: this.#parents.get(found.id) ?? '', label: found.label } : none;
  }

  async *search(query: string, signal: AbortSignal): AsyncIterable<SearchEvent> {
    const view = this.#view;
    if (!view || !query.trim()) return;
    const iterator = view.search({ query, draw: drawSearchMark(this.#searchColor) });
    let lastYield = performance.now();
    try {
      for await (const result of iterator) {
        if (signal.aborted) break;
        if (result === 'done') break;
        if ('progress' in result) {
          yield { type: 'progress', fraction: result.progress };
        } else if ('subitems' in result) {
          // The contents label with its parent ("Book Four · XI"), as in the bars.
          const first = result.subitems[0]?.cfi;
          const label = first ? await this.labelForCfi(first) : '';
          yield { type: 'group', sectionLabel: label || result.label, matches: result.subitems };
        }
        // Give the page a frame now and then, so input stays responsive.
        if (performance.now() - lastYield > 12) {
          await new Promise((resolve) => setTimeout(resolve, 0));
          lastYield = performance.now();
        }
      }
    } finally {
      await iterator.return?.(undefined);
    }
  }

  clearSearch(): void {
    this.#view?.clearSearch();
  }

  async addHighlight(highlight: DrawnHighlight): Promise<void> {
    this.#highlights.set(highlight.cfi, highlight);
    await this.#view?.addAnnotation({ value: highlight.cfi, color: highlight.color });
  }

  async removeHighlight(cfi: string): Promise<void> {
    this.#highlights.delete(cfi);
    await this.#view?.deleteAnnotation({ value: cfi });
  }

  clearSelection(): void {
    this.#view?.deselect();
  }

  async labelForCfi(cfi: string): Promise<string> {
    try {
      const item = await this.#view?.getTOCItemOf(cfi);
      return this.#pathOf(item).sectionLabel;
    } catch {
      return '';
    }
  }

  compare(a: string, b: string): number {
    try {
      return CFI.compare(a, b);
    } catch {
      return a.localeCompare(b);
    }
  }

  pageRect(): ScreenRect | null {
    const doc = this.#view?.renderer?.getContents?.()[0]?.doc;
    // The frame sits in the renderer's view element, inside its page container.
    const container = doc?.defaultView?.frameElement?.parentElement?.parentElement;
    if (!container) return null;
    return toScreenRect(container.getBoundingClientRect(), null);
  }

  destroy(): void {
    this.#destroyed = true;
    window.clearTimeout(this.#selectionTimer);
    window.clearTimeout(this.#pendingPageClick);
    this.#resizeObserver?.disconnect();
    try {
      this.#view?.close();
    } catch {
      // The view may not be open yet.
    }
    this.#view?.remove();
    this.#book?.destroy();
    this.#view = null;
    this.#book = null;
    this.#listeners.clear();
  }
}

/** Create a book engine. */
export function createBookEngine(): BookEngine {
  return new FoliateEngine();
}

/** Read metadata and cover of a book without rendering it. */
export async function parseBook(file: Blob): Promise<ParsedBook> {
  const engine = new FoliateEngine();
  try {
    return await engine.open(file);
  } finally {
    engine.destroy();
  }
}
