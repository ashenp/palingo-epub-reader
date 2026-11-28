import { ArrowRight } from 'lucide-react';
import { useT } from '../../i18n/provider';
import { isFinished } from '../../library/books';
import type { BookRecord } from '../../library/db';
import { bookPath, openBook } from '../../router';
import { BookCover } from '../../ui/cover';

/** The book opened last, with its progress (SPEC 6.4). The whole block is one link. */
export function ContinueReading({ book }: { book: BookRecord }) {
  const { t, percent } = useT();
  const fraction = book.progress?.fraction ?? 0;
  const finished = isFinished(book.progress);
  const author = book.author || t('common.unknownAuthor');
  return (
    <section aria-label={t('shelf.continue.label')} className="pt-10">
      <a
        href={bookPath(book.id)}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
          event.preventDefault();
          openBook(book.id);
        }}
        className="group -m-4 flex items-center gap-10 rounded-md p-4 transition-colors transition-quick hover:bg-wash/60 max-sm:gap-5"
        data-testid="continue-reading"
      >
        <BookCover
          bookId={book.id}
          cover={book.cover}
          title={book.title || t('common.untitled')}
          author={author}
          lang={book.language}
          className="w-[148px] shrink-0 shadow-2 transition-[transform,box-shadow] transition-quick group-hover:-translate-y-0.5 group-hover:shadow-3 max-sm:w-[104px]"
        />
        <div className="flex min-w-0 max-w-[520px] flex-1 flex-col">
          <p className="text-meta font-semibold text-accent-text small-caps">{t('shelf.continue.label')}</p>
          <h2
            lang={book.language || undefined}
            className="mt-2 line-clamp-3 font-display text-continue-title font-medium tracking-[-0.015em] text-ink max-sm:text-[22px] max-sm:leading-7"
          >
            {book.title || t('common.untitled')}
          </h2>
          <p lang={book.language || undefined} className="mt-1.5 truncate text-menu text-muted">
            {author}
          </p>
          <div className="mt-6 flex items-center gap-3">
            <div className="h-0.5 w-full max-w-[240px] overflow-hidden rounded-full bg-line" aria-hidden>
              <div className="h-full origin-left rounded-full bg-accent" style={{ transform: `scaleX(${fraction})` }} />
            </div>
            <span className="shrink-0 text-meta text-muted tabular">
              {finished
                ? t('common.finished')
                : book.progress
                  ? t('common.percentRead', { percent: percent(fraction) })
                  : t('common.notStarted')}
            </span>
          </div>
          <span
            data-testid="continue-action"
            className="mt-5 inline-flex h-8 w-fit items-center gap-2 rounded-sm px-3 -ml-3 font-medium text-ink text-menu transition-colors transition-quick group-hover:bg-wash max-sm:h-10"
          >
            {finished ? t('shelf.continue.open') : t('shelf.continue.action')}
            <ArrowRight
              size={16}
              strokeWidth={1.5}
              aria-hidden
              className="transition-transform transition-quick group-hover:translate-x-0.5"
            />
          </span>
        </div>
      </a>
    </section>
  );
}
