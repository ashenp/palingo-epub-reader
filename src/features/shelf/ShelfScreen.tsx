import { ArrowDownUp, Search, X } from 'lucide-react';
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../../i18n/provider';
import { filterBooks, lastOpenedBook, sortBooks } from '../../library/books';
import { useLibrary } from '../../library/store';
import { type ShelfSort, useSettingsValue } from '../../settings/hooks';
import { useSettings } from '../../settings/store';
import { PalingoMark } from '../../ui/brand';
import { Menu, MenuContent, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuTrigger } from '../../ui/overlays';
import { Button, cx, IconButton } from '../../ui/primitives';
import { LinksDialog } from '../open/LinksDialog';
import { OpenLinkDialog } from '../open/OpenLinkDialog';
import { AddBooksControl } from './AddBooks';
import { BookGrid } from './BookGrid';
import { ContinueReading } from './ContinueReading';
import { DropZone } from './DropZone';
import { EmptyState } from './EmptyState';
import { ImportList } from './ImportList';
import { ShelfDialogs } from './ShelfDialogs';

const SORTS: ShelfSort[] = ['lastOpened', 'added', 'title', 'author'];
const SORT_LABEL = {
  lastOpened: 'shelf.sort.lastOpened',
  added: 'shelf.sort.added',
  title: 'shelf.sort.title',
  author: 'shelf.sort.author',
} as const;

/** The hidden file input that the "Add books" buttons open. */
export function useFilePicker() {
  const inputRef = useRef<HTMLInputElement>(null);
  const importFiles = useLibrary((state) => state.importFiles);
  const input = (
    <input
      ref={inputRef}
      type="file"
      accept=".epub,application/epub+zip"
      multiple
      hidden
      data-testid="file-input"
      onChange={(event: ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(event.target.files ?? []);
        event.target.value = '';
        if (files.length) void importFiles(files);
      }}
    />
  );
  return { input, open: () => inputRef.current?.click() };
}

export function ShelfScreen() {
  const { t, intl } = useT();
  const books = useLibrary((state) => state.books);
  const sort = useSettingsValue('shelfSort');
  const update = useSettings((state) => state.update);
  const [query, setQuery] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const picker = useFilePicker();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    document.title = t('app.name');
  }, [t]);

  // User Timing mark for the performance budget (SPEC 9): the first frame with the shelf.
  useEffect(() => {
    requestAnimationFrame(() => performance.mark('shelf-visible'));
  }, []);

  const visible = useMemo(
    () => sortBooks(filterBooks(books, query, intl.locale), sort, intl.locale),
    [books, query, sort, intl.locale],
  );
  const current = useMemo(() => lastOpenedBook(books), [books]);
  const empty = books.length === 0;

  return (
    <div className="min-h-full bg-page">
      {picker.input}
      <header
        className={cx(
          'sticky top-0 z-20 border-b bg-page transition-[border-color] transition-quick',
          scrolled ? 'border-line' : 'border-transparent',
        )}
      >
        <div className="mx-auto flex h-16 max-w-[1120px] items-center gap-3 px-8 max-sm:gap-1 max-sm:px-4">
          <a href="#/" className="flex shrink-0 items-center gap-2.5 rounded-sm" aria-label={t('app.name')}>
            <PalingoMark size={28} />
            <span className="font-display text-[20px] leading-7 font-medium tracking-[-0.01em] text-ink max-sm:hidden">
              {t('app.name')}
            </span>
          </a>
          {!empty ? (
            <div className="ml-auto flex min-w-0 items-center gap-2 max-sm:gap-1">
              <label className="relative flex min-w-0 items-center">
                <span className="sr-only">{t('shelf.filter.label')}</span>
                <Search
                  size={16}
                  strokeWidth={1.5}
                  aria-hidden
                  className="pointer-events-none absolute left-2.5 text-muted"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape' && query) {
                      event.stopPropagation();
                      setQuery('');
                    }
                  }}
                  placeholder={t('shelf.filter.placeholder')}
                  className="h-8 w-[240px] min-w-0 rounded-sm border border-line bg-paper pr-8 pl-8 text-menu text-ink placeholder:text-muted transition-[border-color] transition-quick hover:border-line-strong focus-visible:border-accent max-lg:w-[200px] max-sm:h-10 max-sm:w-full [&::-webkit-search-cancel-button]:hidden"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label={t('shelf.filter.clear')}
                    onClick={() => setQuery('')}
                    className="absolute right-0 flex size-8 items-center justify-center rounded-xs text-muted hover:bg-wash hover:text-ink max-sm:size-10"
                  >
                    <X size={14} strokeWidth={1.5} aria-hidden />
                  </button>
                ) : null}
              </label>
              <Menu>
                <MenuTrigger asChild>
                  <Button
                    variant="quiet"
                    icon={ArrowDownUp}
                    aria-label={t('shelf.sort.label')}
                    className="max-md:hidden"
                  >
                    {t(SORT_LABEL[sort])}
                  </Button>
                </MenuTrigger>
                <MenuContent>
                  <MenuLabel>{t('shelf.sort.label')}</MenuLabel>
                  <MenuRadioGroup value={sort} onValueChange={(value) => update({ shelfSort: value as ShelfSort })}>
                    {SORTS.map((key) => (
                      <MenuRadioItem key={key} value={key}>
                        {t(SORT_LABEL[key])}
                      </MenuRadioItem>
                    ))}
                  </MenuRadioGroup>
                </MenuContent>
              </Menu>
              <Menu>
                <MenuTrigger asChild>
                  <IconButton icon={ArrowDownUp} label={t('shelf.sort.label')} className="md:hidden" />
                </MenuTrigger>
                <MenuContent>
                  <MenuLabel>{t('shelf.sort.label')}</MenuLabel>
                  <MenuRadioGroup value={sort} onValueChange={(value) => update({ shelfSort: value as ShelfSort })}>
                    {SORTS.map((key) => (
                      <MenuRadioItem key={key} value={key}>
                        {t(SORT_LABEL[key])}
                      </MenuRadioItem>
                    ))}
                  </MenuRadioGroup>
                </MenuContent>
              </Menu>
              <AddBooksControl onChooseFiles={picker.open} />
            </div>
          ) : null}
        </div>
      </header>

      <main className="mx-auto max-w-[1120px] px-8 pb-24 max-sm:px-4">
        {empty ? (
          <EmptyState onAdd={picker.open} />
        ) : (
          <>
            {current && !query ? <ContinueReading book={current} /> : null}
            <section aria-labelledby="shelf-heading" className={cx(current && !query ? 'pt-14' : 'pt-10')}>
              <div className="flex items-baseline justify-between gap-4 border-b border-line pb-3">
                <h1
                  id="shelf-heading"
                  className="font-display text-shelf-title font-medium tracking-[-0.015em] text-ink"
                >
                  {t('shelf.heading')}
                </h1>
                <p className="text-meta text-muted tabular">{t('shelf.count', { count: books.length })}</p>
              </div>
              {visible.length ? (
                <BookGrid books={visible} />
              ) : (
                <p className="py-16 text-center text-muted">{t('shelf.noMatches', { query: query.trim() })}</p>
              )}
            </section>
          </>
        )}
      </main>
      <DropZone />
      <ImportList />
      <ShelfDialogs />
      <OpenLinkDialog />
      <LinksDialog />
    </div>
  );
}
