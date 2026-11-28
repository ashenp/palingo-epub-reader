import type { ReactNode } from 'react';
import { useT } from '../../i18n/provider';
import type { BookRecord } from '../../library/db';
import { BookCover } from '../../ui/cover';
import { Dialog } from '../../ui/overlays';

/** Format a byte count with the UI locale. */
export function useFileSize() {
  const { intl } = useT();
  return (bytes: number) => {
    if (bytes >= 1024 * 1024) {
      return intl.formatNumber(bytes / (1024 * 1024), { style: 'unit', unit: 'megabyte', maximumFractionDigits: 1 });
    }
    return intl.formatNumber(Math.max(1, Math.round(bytes / 1024)), { style: 'unit', unit: 'kilobyte' });
  };
}

function languageName(tag: string, uiLocale: string): string {
  if (!tag) return '';
  try {
    return new Intl.DisplayNames([uiLocale], { type: 'language' }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

interface Props {
  book: BookRecord | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Book details dialog: metadata, file, dates, progress. */
export function BookDetailsDialog({ book, open, onOpenChange }: Props) {
  const { t, intl, percent } = useT();
  const fileSize = useFileSize();
  if (!book) return null;
  const date = (value: number | null) =>
    value ? intl.formatDate(value, { year: 'numeric', month: 'long', day: 'numeric' }) : t('details.never');
  const rows: [string, ReactNode][] = [
    [t('details.author'), book.author || t('common.unknownAuthor')],
    [t('details.language'), languageName(book.language, intl.locale) || '—'],
    [t('details.file'), book.fileName],
    [t('details.size'), fileSize(book.size)],
    [t('details.added'), date(book.addedAt)],
    [t('details.opened'), date(book.lastOpenedAt)],
    [t('details.progress'), book.progress ? percent(book.progress.fraction) : t('common.notStarted')],
  ];
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('details.title')}
      closeLabel={t('common.close')}
      width="md"
    >
      <div className="flex gap-6 max-sm:flex-col">
        <BookCover
          bookId={book.id}
          cover={book.cover}
          title={book.title || t('common.untitled')}
          author={book.author || t('common.unknownAuthor')}
          lang={book.language}
          className="w-[120px] shrink-0 shadow-2"
        />
        <div className="min-w-0 flex-1">
          <p
            lang={book.language || undefined}
            className="font-display text-[20px] leading-7 font-medium text-ink text-balance"
          >
            {book.title || t('common.untitled')}
          </p>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-menu">
            {rows.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-muted">{label}</dt>
                <dd className="min-w-0 break-words text-ink tabular">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </Dialog>
  );
}
