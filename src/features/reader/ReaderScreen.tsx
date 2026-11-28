import { ArrowLeft, BookX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useT } from '../../i18n/provider';
import { getBook, getBookFile, markOpened } from '../../library/books';
import type { BookRecord } from '../../library/db';
import { useLibrary } from '../../library/store';
import { goToShelf } from '../../router';
import { Button } from '../../ui/primitives';
import { ReaderView } from './ReaderView';

type LoadState = { status: 'loading' } | { status: 'not-found' } | { status: 'ready'; book: BookRecord; file: Blob };

/** The reader route: load the book record and file, then show the reader. */
export default function ReaderScreen({ bookId }: { bookId: string }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [book, file] = await Promise.all([getBook(bookId), getBookFile(bookId)]);
      if (!alive) return;
      if (!book || !file) {
        setState({ status: 'not-found' });
        return;
      }
      const opened = (await markOpened(bookId)) ?? book;
      useLibrary.getState().upsert(opened);
      if (alive) setState({ status: 'ready', book: opened, file });
    })();
    return () => {
      alive = false;
    };
  }, [bookId]);

  if (state.status === 'not-found') return <ReaderMessage kind="not-found" />;
  if (state.status === 'loading') return <div className="h-full bg-paper" aria-busy="true" />;
  return <ReaderView book={state.book} file={state.file} />;
}

/** A full-page message: book not found, or a book that cannot open. */
export function ReaderMessage({ kind }: { kind: 'not-found' | 'error' }) {
  const { t } = useT();
  useEffect(() => {
    document.title = t('app.name');
  }, [t]);
  const title = kind === 'not-found' ? t('reader.notFound.title') : t('reader.openError.title');
  const body = kind === 'not-found' ? t('reader.notFound.body') : t('reader.openError.body');
  return (
    <main
      className="flex h-full flex-col items-center justify-center bg-page px-6 text-center"
      data-testid="reader-message"
    >
      <BookX size={40} strokeWidth={1.25} aria-hidden className="text-muted" />
      <h1 className="mt-6 max-w-[440px] font-display text-[28px] leading-9 font-medium text-ink">{title}</h1>
      <p className="mt-2 max-w-[400px] text-[15px] leading-6 text-muted">{body}</p>
      <Button variant="outline" icon={ArrowLeft} className="mt-8" onClick={goToShelf}>
        {t('reader.notFound.action')}
      </Button>
    </main>
  );
}
