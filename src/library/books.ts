import { type BookRecord, openReaderDB, type Progress } from './db';

export async function getBook(id: string): Promise<BookRecord | undefined> {
  const db = await openReaderDB();
  return db.get('books', id);
}

export async function listBooks(): Promise<BookRecord[]> {
  const db = await openReaderDB();
  return db.getAll('books');
}

export async function getBookFile(id: string): Promise<Blob | undefined> {
  const db = await openReaderDB();
  return (await db.get('files', id))?.blob;
}

/** Add a book and its file in one transaction. */
export async function addBook(book: BookRecord, file: Blob): Promise<void> {
  const db = await openReaderDB();
  const tx = db.transaction(['books', 'files'], 'readwrite');
  await Promise.all([
    tx.objectStore('books').put(book),
    tx.objectStore('files').put({ bookId: book.id, blob: file }),
    tx.done,
  ]);
}

/** Delete a book, its file, and its annotations in one transaction. */
export async function removeBook(id: string): Promise<void> {
  const db = await openReaderDB();
  const tx = db.transaction(['books', 'files', 'annotations'], 'readwrite');
  const annotationKeys = await tx.objectStore('annotations').index('bookId').getAllKeys(id);
  await Promise.all([
    tx.objectStore('books').delete(id),
    tx.objectStore('files').delete(id),
    ...annotationKeys.map((key) => tx.objectStore('annotations').delete(key)),
    tx.done,
  ]);
}

/** Change some fields of a book. Returns the new record, or undefined when the book is gone. */
async function patchBook(id: string, patch: (book: BookRecord) => BookRecord): Promise<BookRecord | undefined> {
  const db = await openReaderDB();
  const tx = db.transaction('books', 'readwrite');
  const book = await tx.store.get(id);
  if (!book) {
    await tx.done;
    return undefined;
  }
  const next = patch(book);
  await Promise.all([tx.store.put(next), tx.done]);
  return next;
}

export function saveProgress(id: string, progress: Progress): Promise<BookRecord | undefined> {
  return patchBook(id, (book) => ({ ...book, progress }));
}

export function markOpened(id: string, at = Date.now()): Promise<BookRecord | undefined> {
  return patchBook(id, (book) => ({ ...book, lastOpenedAt: at }));
}

export type SortKey = 'lastOpened' | 'added' | 'title' | 'author';

/** Sort books for the shelf. Pure. */
export function sortBooks(books: readonly BookRecord[], key: SortKey, locale: string): BookRecord[] {
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  const byTitle = (a: BookRecord, b: BookRecord) => collator.compare(a.title, b.title);
  const list = [...books];
  switch (key) {
    case 'lastOpened':
      return list.sort((a, b) => (b.lastOpenedAt ?? 0) - (a.lastOpenedAt ?? 0) || b.addedAt - a.addedAt);
    case 'added':
      return list.sort((a, b) => b.addedAt - a.addedAt);
    case 'title':
      return list.sort(byTitle);
    case 'author':
      return list.sort((a, b) => collator.compare(a.author, b.author) || byTitle(a, b));
  }
}

/** Keep books whose title or author contains the query. Pure. */
export function filterBooks(books: readonly BookRecord[], query: string, locale: string): BookRecord[] {
  const needle = query.trim().toLocaleLowerCase(locale);
  if (!needle) return [...books];
  const fold = (text: string) =>
    text
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLocaleLowerCase(locale);
  const folded = fold(needle);
  return books.filter((book) => fold(book.title).includes(folded) || fold(book.author).includes(folded));
}

/** A book at 99.5% or more counts as finished. */
export const FINISHED_FRACTION = 0.995;

/** True when the saved position is at the end of the book. Pure. */
export function isFinished(progress: Progress | null | undefined): boolean {
  return (progress?.fraction ?? 0) >= FINISHED_FRACTION;
}

/** The book opened most recently, or undefined. Pure. */
export function lastOpenedBook(books: readonly BookRecord[]): BookRecord | undefined {
  let best: BookRecord | undefined;
  for (const book of books) {
    if (book.lastOpenedAt && (!best || book.lastOpenedAt > (best.lastOpenedAt ?? 0))) best = book;
  }
  return best;
}
