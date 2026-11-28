/**
 * The `BookEngine` interface. All code outside `src/engine/` uses this
 * interface and never imports the vendored engine directly, so that a later
 * engine change touches only this folder.
 */

/** Book metadata that the engine reads from the package document. */
export interface BookMetadata {
  /** The display title. Empty when the book has no title. */
  title: string;
  /** All authors joined with ", ". Empty when the book has no author. */
  author: string;
  /** BCP 47 language tag of the book, or an empty string. */
  language: string;
  publisher: string;
  description: string;
  /** Publication date as written in the book, or an empty string. */
  published: string;
  /** Page progression direction. */
  dir: 'ltr' | 'rtl';
  /** True for a fixed-layout (pre-paginated) book. */
  fixedLayout: boolean;
}

/** One table-of-contents entry. */
export interface TocItem {
  /** Stable ID inside one opened book. */
  id: number;
  label: string;
  /** Engine-internal target. Pass it to `goTo`. */
  href: string;
  children: TocItem[];
}

/** The result of parsing a book without mounting it. */
export interface ParsedBook {
  metadata: BookMetadata;
  toc: TocItem[];
  /** The cover image as stored in the book, or null. */
  cover: Blob | null;
}

/** Why a file could not be opened. */
export type BookErrorCode = 'not-epub' | 'damaged' | 'drm';

export class BookError extends Error {
  readonly code: BookErrorCode;
  constructor(code: BookErrorCode, message?: string, options?: { cause?: unknown }) {
    super(message ?? code, options);
    this.code = code;
    this.name = 'BookError';
  }
}

/** The reading position, sent on each relocate event. */
export interface Location {
  /** EPUB CFI of the start of the visible range. */
  cfi: string;
  /** Progress through the whole book, 0 to 1. */
  fraction: number;
  /**
   * Label of the current table-of-contents entry, with its parent when it has one ("Book Four · XI"),
   * or an empty string. Bookmarks, highlights, and the export store this form.
   */
  sectionLabel: string;
  /** Label of the current entry alone. */
  sectionEntry: string;
  /** Label of the parent entry (one level), or an empty string. */
  sectionParent: string;
  /** ID of the current table-of-contents entry, or null. */
  tocId: number | null;
  /** Index of the current spine section. */
  sectionIndex: number;
  /** 1-based page in the current section (paginated mode), or null. */
  page: number | null;
  /** Number of pages in the current section (paginated mode), or null. */
  pages: number | null;
  /** CFI of the end of the visible range; used to test bookmark visibility. */
  endCfi: string;
  /** The first words on the page (200 characters at most). */
  excerpt: string;
}

/** A rectangle in the coordinates of the host page viewport. */
export interface ScreenRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

/** A text selection in the book. */
export interface BookSelection {
  cfi: string;
  text: string;
  /** Bounding rectangle of the selection in host viewport coordinates. */
  rect: ScreenRect;
}

/** A click on an existing highlight. */
export interface HighlightHit {
  cfi: string;
  rect: ScreenRect;
}

/** A footnote that the engine extracted for a popover. */
export interface FootnoteContent {
  /** A detached element with the rendered footnote; host may append it. */
  element: HTMLElement;
  /** The note target, so the host can offer "go to note". */
  href: string;
  rect: ScreenRect;
}

export type FontChoice = 'publisher' | 'newsreader' | 'literata' | 'inter' | 'serif' | 'sans';
export type MarginChoice = 'narrow' | 'medium' | 'wide';
export type FlowChoice = 'paginated' | 'scrolled';
export type ColumnChoice = 'auto' | '1' | '2';

/** Resolved colours for the book page. */
export interface BookColors {
  background: string;
  text: string;
  link: string;
  selection: string;
  /** True for a dark theme, so images and highlights use the dark rules. */
  dark: boolean;
}

/** Appearance settings that the engine applies without a reload. */
export interface Appearance {
  colors: BookColors;
  font: FontChoice;
  /** CSS font-family stacks for each font choice, resolved by the host. */
  fontStacks: Record<Exclude<FontChoice, 'publisher'>, string>;
  /** @font-face rules with absolute URLs for the bundled fonts. */
  fontFaces: string;
  fontSize: number;
  lineHeight: number;
  margin: MarginChoice;
  justify: boolean;
  hyphenate: boolean;
  flow: FlowChoice;
  columns: ColumnChoice;
  /** Animate the page turn. False when the user prefers reduced motion. */
  animated: boolean;
}

/** One search match. */
export interface SearchMatch {
  cfi: string;
  excerpt: { pre: string; match: string; post: string };
}

/** Search output: one group per chapter, or progress. */
export type SearchEvent =
  | { type: 'group'; sectionLabel: string; matches: SearchMatch[] }
  | { type: 'progress'; fraction: number };

export type HighlightColor = 'gold' | 'rose' | 'sage' | 'sky';

/** A highlight that the engine draws. */
export interface DrawnHighlight {
  cfi: string;
  color: HighlightColor;
}

export interface BookEngineEvents {
  relocate: Location;
  /** A non-empty selection was made or changed; null when it was cleared. */
  selection: BookSelection | null;
  /** A click on an existing highlight. */
  'highlight-click': HighlightHit;
  /** A footnote link was clicked. */
  footnote: FootnoteContent;
  /** An external link was clicked. The host decides whether to open it. */
  'external-link': { href: string };
  /** An internal link moved the position; the host can offer "Back". */
  'internal-link': { canGoBack: boolean };
  /** A click in the page that is not on a link, highlight, or selection. */
  'page-click': { x: number; zone: 'left' | 'middle' | 'right' };
  /** A key press inside the book frame, forwarded to the host. */
  keydown: KeyboardEvent;
  /** Wheel input inside the book frame (paginated mode). */
  wheel: { deltaX: number; deltaY: number };
  /** Scroll direction inside the book frame (scrolled mode). */
  scroll: { direction: 'up' | 'down' };
  /** The pointer moved over the book frame. */
  'pointer-move': undefined;
}

export type BookEngineListener<K extends keyof BookEngineEvents> = (detail: BookEngineEvents[K]) => void;

/**
 * The book engine. One instance renders one book.
 *
 * Call order: `open` → `mount` → `display` → navigation and other calls →
 * `destroy`.
 */
export interface BookEngine {
  /** Open a book file. Throws `BookError` for a file that cannot be read. */
  open(file: Blob): Promise<ParsedBook>;
  /** Attach the renderer to a host element. */
  mount(host: HTMLElement): void;
  /** Show the book at a saved CFI, or at the start of the text. */
  display(cfi?: string | null): Promise<void>;
  /** Go to a CFI or a table-of-contents href. */
  goTo(target: string): Promise<void>;
  /** Go to a fraction of the whole book, 0 to 1. */
  goToFraction(fraction: number): Promise<void>;
  /** The next page, in reading order. */
  next(): Promise<void>;
  /** The previous page, in reading order. */
  prev(): Promise<void>;
  /** The page on the left side (respects right-to-left books). */
  goLeft(): Promise<void>;
  /** The page on the right side (respects right-to-left books). */
  goRight(): Promise<void>;
  /** Go back after an internal link. */
  back(): void;
  readonly canGoBack: boolean;
  /** Fractions for the scrubber tick marks: at most `MAX_TICKS` (section or top-level entry starts). */
  tickFractions(): number[];
  /** Contents label, with one level of parent, of the section that contains a book fraction. */
  labelAtFraction(fraction: number): import('./metadata').SectionPath;
  /** Apply appearance settings. Keeps the position. */
  setAppearance(appearance: Appearance): void;
  /** Search the whole book. Stops when the signal aborts. */
  search(query: string, signal: AbortSignal): AsyncIterable<SearchEvent>;
  /** Remove search marks. */
  clearSearch(): void;
  /** Draw or redraw a highlight. */
  addHighlight(highlight: DrawnHighlight): Promise<void>;
  /** Remove a highlight. */
  removeHighlight(cfi: string): Promise<void>;
  /** Clear the selection in the book. */
  clearSelection(): void;
  /** The text area of the page in host viewport coordinates, or null. */
  pageRect(): ScreenRect | null;
  /** Table-of-contents label for a CFI. */
  labelForCfi(cfi: string): Promise<string>;
  /** Compare two CFIs in book order: negative, zero, or positive. */
  compare(a: string, b: string): number;
  /** Subscribe to an event. Returns an unsubscribe function. */
  on<K extends keyof BookEngineEvents>(event: K, listener: BookEngineListener<K>): () => void;
  /** Release the book and remove the renderer. */
  destroy(): void;
}
