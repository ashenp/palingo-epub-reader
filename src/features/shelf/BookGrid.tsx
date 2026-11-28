import { BookOpen, FileDown, Info, Languages, MoreHorizontal, Trash2 } from 'lucide-react';
import { memo } from 'react';
import { useT } from '../../i18n/provider';
import { isFinished } from '../../library/books';
import type { BookRecord } from '../../library/db';
import { useOpenPalingo } from '../../palingo/dialog';
import { bookPath, openBook } from '../../router';
import { BookCover } from '../../ui/cover';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../../ui/overlays';
import { cx } from '../../ui/primitives';
import { useShelfUi } from './shelf-ui';

export function BookGrid({ books }: { books: BookRecord[] }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-x-7 gap-y-10 pt-8 max-sm:grid-cols-[repeat(auto-fill,minmax(128px,1fr))] max-sm:gap-x-4">
      {books.map((book) => (
        <BookCard key={book.id} book={book} />
      ))}
    </ul>
  );
}

const BookCard = memo(function BookCard({ book }: { book: BookRecord }) {
  const { t, percent } = useT();
  const show = useShelfUi((state) => state.show);
  const openPalingo = useOpenPalingo();
  const title = book.title || t('common.untitled');
  const author = book.author || t('common.unknownAuthor');
  return (
    <li className="group relative flex min-w-0 flex-col" data-testid="book-card" data-book-id={book.id}>
      <a
        href={bookPath(book.id)}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
          event.preventDefault();
          openBook(book.id);
        }}
        className="flex flex-col rounded-xs outline-offset-4"
      >
        <BookCover
          bookId={book.id}
          cover={book.cover}
          title={title}
          author={author}
          lang={book.language}
          className="shadow-2 transition-[transform,box-shadow] transition-quick group-hover:-translate-y-0.5 group-hover:shadow-3 group-focus-within:-translate-y-0.5 group-focus-within:shadow-3"
        />
        <h3
          lang={book.language || undefined}
          className="mt-3 line-clamp-2 font-display text-book-title font-medium text-ink max-sm:pr-8"
          title={title}
        >
          {title}
        </h3>
        <p lang={book.language || undefined} className="mt-0.5 truncate text-meta text-muted max-sm:pr-8">
          {author}
        </p>
        <p className="mt-1 text-meta text-muted tabular">
          {isFinished(book.progress)
            ? t('common.finished')
            : book.progress
              ? percent(book.progress.fraction)
              : t('common.notStarted')}
        </p>
      </a>
      <Menu modal={false}>
        <MenuTrigger asChild>
          <button
            type="button"
            aria-label={t('shelf.item.menu', { title })}
            className={cx(
              'absolute top-2 right-2 flex size-8 items-center justify-center rounded-full bg-paper/92 text-ink shadow-2 backdrop-blur-sm',
              'opacity-0 transition-opacity transition-quick hover:bg-paper focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100',
              'data-[state=open]:opacity-100 [@media(hover:none)]:opacity-100',
              // Below 640 px the button sits next to the title, so it never covers the cover text.
              'max-sm:top-[calc(100%-3.5rem)] max-sm:-right-2 max-sm:size-10 max-sm:bg-transparent max-sm:opacity-100 max-sm:shadow-none max-sm:backdrop-blur-none',
            )}
          >
            <MoreHorizontal size={18} strokeWidth={1.5} aria-hidden />
          </button>
        </MenuTrigger>
        <MenuContent align="end">
          <MenuItem icon={BookOpen} onSelect={() => openBook(book.id)}>
            {t('shelf.item.open')}
          </MenuItem>
          <MenuItem icon={Languages} onSelect={() => openPalingo('shelf-menu')}>
            {t('shelf.item.translate')}
          </MenuItem>
          <MenuItem icon={Info} onSelect={() => show({ kind: 'details', bookId: book.id })}>
            {t('shelf.item.details')}
          </MenuItem>
          <MenuItem icon={FileDown} onSelect={() => show({ kind: 'export', bookId: book.id })}>
            {t('shelf.item.export')}
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={Trash2} onSelect={() => show({ kind: 'remove', bookId: book.id })}>
            {t('shelf.item.remove')}
          </MenuItem>
        </MenuContent>
      </Menu>
    </li>
  );
});
