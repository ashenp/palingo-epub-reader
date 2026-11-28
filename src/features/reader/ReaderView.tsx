import { useCallback, useEffect, useRef, useState } from 'react';
import { MARGINS, resolveColumnCount } from '../../engine/book-style';
import { createBookEngine } from '../../engine/foliate-engine';
import type { BookEngine, Location } from '../../engine/types';
import { useT } from '../../i18n/provider';
import { saveProgress } from '../../library/books';
import type { BookRecord } from '../../library/db';
import { useLibrary } from '../../library/store';
import { useOpenPalingo } from '../../palingo/dialog';
import { isWelcomePalingoLink } from '../../palingo/link';
import { useResolvedTheme } from '../../settings/hooks';
import { useSettings } from '../../settings/store';
import { AnnotationPopovers } from './AnnotationPopovers';
import { loadAnnotations } from './annotations-actions';
import { buildAppearance } from './appearance';
import { BookmarkRibbon } from './BookmarkRibbon';
import { BottomBar } from './BottomBar';
import { FootnotePopover } from './FootnotePopover';
import { LinkBack } from './LinkBack';
import { ReaderPanel } from './Panel';
import { ReaderDialogs } from './ReaderDialogs';
import { ReaderMessage } from './ReaderScreen';
import { layerOpen, useReader } from './reader-store';
import { TopBar } from './TopBar';
import { useBars } from './use-bars';
import { useReaderKeys } from './use-keys';

const SAVE_DELAY = 500;

/** Open the book in the engine and keep the reading position saved. */
function useBookEngine(
  book: BookRecord,
  file: Blob,
  host: React.RefObject<HTMLDivElement | null>,
  announceChapter: (chapter: string) => string,
) {
  const [failed, setFailed] = useState(false);
  const announceRef = useRef(announceChapter);
  announceRef.current = announceChapter;
  const pending = useRef<Location | null>(null);
  const timer = useRef(0);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const location = pending.current;
    pending.current = null;
    if (!location) return;
    const saved = await saveProgress(book.id, {
      cfi: location.cfi,
      fraction: location.fraction,
      sectionLabel: location.sectionLabel,
    });
    if (saved) useLibrary.getState().upsert(saved);
  }, [book.id]);

  useEffect(() => {
    const store = useReader.getState();
    store.reset();
    const engine: BookEngine = createBookEngine();
    store.set({ engine, book });
    let alive = true;
    const offs: (() => void)[] = [];

    offs.push(
      engine.on('relocate', (location) => {
        const previous = useReader.getState().location;
        const patch: Partial<ReturnType<typeof useReader.getState>> = { location };
        if (location.sectionLabel && location.sectionLabel !== previous?.sectionLabel && previous) {
          patch.announcement = announceRef.current(location.sectionLabel);
        }
        useReader.getState().set(patch);
        pending.current = location;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => void flush(), SAVE_DELAY);
      }),
      engine.on('internal-link', () => useReader.getState().set({ canGoBack: engine.canGoBack })),
      engine.on('footnote', (footnote) => useReader.getState().set({ footnote })),
      engine.on('selection', (selection) =>
        // A cleared selection (for example the click that opens a highlight) keeps the highlight popover.
        useReader.getState().set(selection ? { selection, highlightHit: null } : { selection: null }),
      ),
      engine.on('highlight-click', (hit) => useReader.getState().set({ highlightHit: hit, selection: null })),
    );

    void (async () => {
      try {
        const parsed = await engine.open(file);
        if (!alive || !host.current) return;
        useReader.getState().set({ metadata: parsed.metadata, toc: parsed.toc });
        engine.mount(host.current);
        const { settings } = useSettings.getState();
        const theme = document.documentElement.dataset.theme;
        engine.setAppearance(buildAppearance(settings, (theme as never) ?? 'paper'));
        await engine.display(book.progress?.cfi ?? null);
        if (!alive) return;
        // User Timing mark for the performance budget (SPEC 9): the first frame with the first page.
        requestAnimationFrame(() => performance.mark('reader-first-page'));
        useReader.getState().set({ ticks: engine.tickFractions() });
        await loadAnnotations(book.id);
      } catch (error) {
        if (alive) {
          console.warn('The book cannot be opened', error);
          setFailed(true);
        }
      }
    })();

    const onPageHide = () => void flush();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      alive = false;
      window.removeEventListener('pagehide', onPageHide);
      void flush();
      for (const off of offs) off();
      engine.destroy();
      useReader.getState().reset();
    };
  }, [book, file, flush, host]);

  return failed;
}

/** A click on the page: close open layers, or turn the page (outer 20%), or toggle the bars. */
function handlePageClick(engine: BookEngine, zone: 'left' | 'middle' | 'right', bars: { toggle: () => void }): void {
  const state = useReader.getState();
  if (layerOpen(state)) {
    state.set({
      appearanceOpen: false,
      footnote: null,
      highlightHit: null,
      selection: null,
      noteEditor: null,
      panel: null,
    });
    return;
  }
  if (zone === 'left') void engine.goLeft();
  else if (zone === 'right') void engine.goRight();
  else bars.toggle();
}

export function ReaderView({ book, file }: { book: BookRecord; file: Blob }) {
  const { t } = useT();
  const host = useRef<HTMLDivElement>(null);
  const announceChapter = useCallback((chapter: string) => t('reader.announce.chapter', { chapter }), [t]);
  const failed = useBookEngine(book, file, host, announceChapter);
  const engine = useReader((state) => state.engine);
  const metadata = useReader((state) => state.metadata);
  const announcement = useReader((state) => state.announcement);
  const settings = useSettings((state) => state.settings);
  const theme = useResolvedTheme();
  const bars = useBars();
  const openPalingo = useOpenPalingo();
  const [size, setSize] = useState({ width: window.innerWidth, height: window.innerHeight });

  useEffect(() => {
    document.title = book.title || t('common.untitled');
  }, [book.title, t]);

  // Apply appearance changes without a reload. The engine keeps the position.
  useEffect(() => {
    engine?.setAppearance(buildAppearance(settings, theme));
  }, [engine, settings, theme]);

  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Engine input that the host handles: page clicks, wheel, links, bars.
  useEffect(() => {
    if (!engine) return;
    let wheelLock = false;
    let wheelSum = 0;
    let wheelReset = 0;
    const offs = [
      engine.on('page-click', ({ zone }) => handlePageClick(engine, zone, bars)),
      engine.on('wheel', ({ deltaX, deltaY }) => {
        const delta = Math.abs(deltaX) > Math.abs(deltaY) ? deltaX : deltaY;
        if (wheelLock) return;
        wheelSum += delta;
        window.clearTimeout(wheelReset);
        wheelReset = window.setTimeout(() => {
          wheelSum = 0;
        }, 200);
        if (Math.abs(wheelSum) < 40) return;
        const forward = wheelSum > 0;
        wheelSum = 0;
        wheelLock = true;
        void (forward ? engine.next() : engine.prev()).finally(() => {
          window.setTimeout(() => {
            wheelLock = false;
          }, 280);
        });
      }),
      engine.on('external-link', ({ href }) => {
        if (isWelcomePalingoLink(href)) {
          openPalingo('welcome-book');
          return;
        }
        if (!/^(https?:|mailto:)/i.test(href)) return;
        window.open(href, '_blank', 'noopener,noreferrer');
      }),
      engine.on('pointer-move', () => bars.poke()),
      engine.on('scroll', ({ direction }) => (direction === 'down' ? bars.hide() : bars.poke())),
    ];
    return () => {
      for (const off of offs) off();
      window.clearTimeout(wheelReset);
    };
  }, [engine, bars, openPalingo]);

  useReaderKeys(bars);

  if (failed) return <ReaderMessage kind="error" />;

  const twoPage =
    settings.flow === 'paginated' &&
    !metadata?.fixedLayout &&
    resolveColumnCount(settings.columns, size.width, size.height) === 2;

  return (
    <div
      className="relative h-full overflow-hidden bg-paper"
      onPointerMove={(event) => {
        if (event.pointerType === 'mouse') bars.poke();
      }}
      data-testid="reader"
    >
      {/* Clicks in the page margins land here; clicks in the text land in the book frame. */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: page turns also have keyboard shortcuts. */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the page surface is not a control. */}
      <div
        ref={host}
        className="absolute inset-0"
        data-testid="book-host"
        onClick={(event) => {
          if (!engine || event.button !== 0) return;
          const ratio = event.clientX / window.innerWidth;
          handlePageClick(engine, ratio < 0.2 ? 'left' : ratio > 0.8 ? 'right' : 'middle', bars);
        }}
      />
      {twoPage ? (
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 w-px -translate-x-1/2 bg-line"
          style={{ top: MARGINS[settings.margin].block, bottom: MARGINS[settings.margin].block }}
          data-testid="gutter"
        />
      ) : null}
      <BookmarkRibbon label={t('reader.bookmarked')} />
      <TopBar visible={bars.visible} />
      <BottomBar visible={bars.visible} />
      <LinkBack />
      <ReaderPanel />
      <FootnotePopover />
      <AnnotationPopovers />
      <ReaderDialogs />
      <div role="status" aria-live="polite" aria-label={t('app.liveRegion')} className="sr-only">
        {announcement}
      </div>
    </div>
  );
}
