import { create } from 'zustand';
import type {
  BookEngine,
  BookMetadata,
  BookSelection,
  FootnoteContent,
  HighlightHit,
  Location,
  TocItem,
} from '../../engine/types';
import type { AnnotationRecord, BookRecord } from '../../library/db';

export type PanelMode = 'contents' | 'search' | null;
export type PanelTab = 'contents' | 'bookmarks' | 'highlights';

interface ReaderState {
  engine: BookEngine | null;
  book: BookRecord | null;
  metadata: BookMetadata | null;
  toc: TocItem[];
  location: Location | null;
  /** Scrubber tick marks (book fractions). */
  ticks: number[];
  /** Bars visible (top and bottom). */
  barsVisible: boolean;
  panel: PanelMode;
  panelTab: PanelTab;
  appearanceOpen: boolean;
  shortcutsOpen: boolean;
  exportOpen: boolean;
  detailsOpen: boolean;
  /** Count of open menus, so the bars stay visible while one is open. */
  openMenus: number;
  footnote: FootnoteContent | null;
  selection: BookSelection | null;
  highlightHit: HighlightHit | null;
  /** The CFI whose note editor is open, or null. */
  noteEditor: { cfi: string; rect: HighlightHit['rect'] } | null;
  canGoBack: boolean;
  /** Bookmarks and highlights of the open book. */
  annotations: AnnotationRecord[];
  /** Text for the polite live region. */
  announcement: string;
  /** The open layer came from a shortcut key; on close, focus returns to the book, not a bar button. */
  openedByKey: boolean;
  set: (patch: Partial<ReaderState>) => void;
  reset: () => void;
}

const initial = {
  engine: null,
  book: null,
  metadata: null,
  toc: [],
  location: null,
  ticks: [],
  barsVisible: true,
  panel: null,
  panelTab: 'contents',
  appearanceOpen: false,
  shortcutsOpen: false,
  exportOpen: false,
  detailsOpen: false,
  openMenus: 0,
  footnote: null,
  selection: null,
  highlightHit: null,
  noteEditor: null,
  canGoBack: false,
  annotations: [],
  announcement: '',
  openedByKey: false,
} satisfies Omit<ReaderState, 'set' | 'reset'>;

export const useReader = create<ReaderState>((set) => ({
  ...initial,
  set: (patch) => set(patch),
  reset: () => set({ ...initial }),
}));

/** True while a layer that keeps the bars visible is open. */
export function layerOpen(state: ReaderState): boolean {
  return Boolean(
    state.panel ||
      state.appearanceOpen ||
      state.shortcutsOpen ||
      state.exportOpen ||
      state.detailsOpen ||
      state.openMenus > 0 ||
      state.footnote ||
      state.selection ||
      state.highlightHit ||
      state.noteEditor,
  );
}
