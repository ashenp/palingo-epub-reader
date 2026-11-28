import { useState } from 'react';
import { cx } from './primitives';

/**
 * One object URL per book cover. A cover never changes, but each database
 * read returns a new Blob object; a new URL on each read would reload the
 * image and could revoke a URL that is still loading.
 */
const coverUrls = new Map<string, string>();

export function coverUrl(bookId: string, blob: Blob | null | undefined): string | null {
  if (!blob) return null;
  let url = coverUrls.get(bookId);
  if (!url) {
    url = URL.createObjectURL(blob);
    coverUrls.set(bookId, url);
  }
  return url;
}

/** Release the cover URL of a removed book. */
export function releaseCoverUrl(bookId: string): void {
  const url = coverUrls.get(bookId);
  if (url) URL.revokeObjectURL(url);
  coverUrls.delete(bookId);
}

const FILLS = ['bg-cover-navy', 'bg-cover-green', 'bg-cover-oxblood'] as const;

/** Pick one of three fills from the book ID, so a book always gets the same cover. */
export function coverFillIndex(bookId: string): number {
  let sum = 0;
  for (let i = 0; i < bookId.length; i++) sum = (sum * 31 + bookId.charCodeAt(i)) >>> 0;
  return sum % FILLS.length;
}

interface GeneratedCoverProps {
  bookId: string;
  title: string;
  author: string;
  lang?: string;
}

/** The typographic cover for a book without a cover image (SPEC 6.5). */
export function GeneratedCover({ bookId, title, author, lang }: GeneratedCoverProps) {
  const fill = FILLS[coverFillIndex(bookId)];
  return (
    <div className={cx('@container absolute inset-0', fill)} aria-hidden>
      <div className="absolute inset-[10px] flex flex-col items-center justify-between border border-cover-gold px-[9cqw] pt-[16cqw] pb-[9cqw] text-center">
        <p
          lang={lang || undefined}
          className="line-clamp-4 font-display font-medium text-[13cqw] text-balance text-cover-ink leading-[1.12] tracking-[-0.005em]"
        >
          {title}
        </p>
        <p lang={lang || undefined} className="line-clamp-2 font-ui text-cover-author text-cover-gold small-caps">
          {author}
        </p>
      </div>
    </div>
  );
}

interface BookCoverProps {
  bookId: string;
  cover: Blob | null;
  title: string;
  author: string;
  lang?: string;
  className?: string;
}

/** A 2:3 cover: the image when the book has one, else the generated cover. */
export function BookCover({ bookId, cover, title, author, lang, className }: BookCoverProps) {
  const url = coverUrl(bookId, cover);
  const [failed, setFailed] = useState(false);
  return (
    <div className={cx('relative aspect-[2/3] overflow-hidden rounded-xs bg-wash', className)}>
      {url && !failed ? (
        <img
          src={url}
          alt=""
          className="absolute inset-0 size-full object-cover"
          draggable={false}
          onError={() => setFailed(true)}
        />
      ) : (
        <GeneratedCover bookId={bookId} title={title} author={author} lang={lang} />
      )}
      {/* A 1 px line that sits on top of the image. */}
      <div className="pointer-events-none absolute inset-0 rounded-xs ring-1 ring-line/70 ring-inset" />
    </div>
  );
}
