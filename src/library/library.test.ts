import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildEpub } from '../../scripts/lib/epub-writer.mjs';
import { parseBook } from '../engine/foliate-engine';
import { BookError } from '../engine/types';
import {
  addBook,
  filterBooks,
  getBook,
  getBookFile,
  isFinished,
  lastOpenedBook,
  listBooks,
  markOpened,
  removeBook,
  saveProgress,
  sortBooks,
} from './books';
import { type BookRecord, closeReaderDB, DB_NAME, openReaderDB } from './db';
import { hashFile, importBook } from './import';

function epub(title: string, author = 'Ines Calder'): Uint8Array {
  return buildEpub({
    identifier: `urn:test:${title}`,
    title,
    author,
    language: 'en',
    chapters: [{ id: 'c1', title: 'One', body: '<p>Hello.</p>' }],
  });
}

function file(data: Uint8Array | string, name: string): File {
  return new File([data as BlobPart], name, { type: 'application/epub+zip' });
}

function record(id: string, patch: Partial<BookRecord> = {}): BookRecord {
  return {
    id,
    title: id,
    author: '',
    language: 'en',
    fileName: `${id}.epub`,
    size: 1,
    cover: null,
    addedAt: 0,
    lastOpenedAt: null,
    progress: null,
    ...patch,
  };
}

const deps = { parse: parseBook, resizeCover: async (blob: Blob) => blob, now: () => 1000 };

beforeEach(async () => {
  await closeReaderDB();
  indexedDB.deleteDatabase(DB_NAME);
});

afterEach(async () => {
  await closeReaderDB();
});

describe('books repository', () => {
  it('adds, reads, and lists a book with its file', async () => {
    await addBook(record('a'), new Blob(['x']));
    expect((await getBook('a'))?.title).toBe('a');
    // fake-indexeddb clones a happy-dom Blob into a plain object; the record exists.
    expect(await getBookFile('a')).toBeDefined();
    expect((await listBooks()).map((b) => b.id)).toEqual(['a']);
  });

  it('saves progress and the open time', async () => {
    await addBook(record('a'), new Blob(['x']));
    await saveProgress('a', { cfi: 'epubcfi(/6/2!/4)', fraction: 0.5, sectionLabel: 'One' });
    await markOpened('a', 42);
    const book = await getBook('a');
    expect(book?.progress?.fraction).toBe(0.5);
    expect(book?.lastOpenedAt).toBe(42);
    expect(await saveProgress('missing', { cfi: '', fraction: 0, sectionLabel: '' })).toBeUndefined();
  });

  it('removes the book, its file, and its annotations', async () => {
    await addBook(record('a'), new Blob(['x']));
    await addBook(record('b'), new Blob(['y']));
    const db = await openReaderDB();
    const base = {
      fraction: 0,
      type: 'bookmark' as const,
      cfi: '',
      text: '',
      note: '',
      color: null,
      sectionLabel: '',
      createdAt: 0,
      updatedAt: 0,
    };
    await db.put('annotations', { ...base, id: '1', bookId: 'a' });
    await db.put('annotations', { ...base, id: '2', bookId: 'b' });
    await removeBook('a');
    expect(await getBook('a')).toBeUndefined();
    expect(await getBookFile('a')).toBeUndefined();
    expect((await db.getAll('annotations')).map((a) => a.id)).toEqual(['2']);
    expect(await getBook('b')).toBeDefined();
  });

  it('sorts, filters, and finds the last opened book', () => {
    const books = [
      record('a', { title: 'Zebra', author: 'B', addedAt: 1, lastOpenedAt: 5 }),
      record('b', { title: 'apple', author: 'A', addedAt: 3, lastOpenedAt: null }),
      record('c', { title: 'Éclair', author: 'A', addedAt: 2, lastOpenedAt: 9 }),
    ];
    expect(sortBooks(books, 'lastOpened', 'en').map((b) => b.id)).toEqual(['c', 'a', 'b']);
    expect(sortBooks(books, 'added', 'en').map((b) => b.id)).toEqual(['b', 'c', 'a']);
    expect(sortBooks(books, 'title', 'en').map((b) => b.id)).toEqual(['b', 'c', 'a']);
    expect(sortBooks(books, 'author', 'en').map((b) => b.id)).toEqual(['b', 'c', 'a']);
    expect(filterBooks(books, 'ecl', 'en').map((b) => b.id)).toEqual(['c']);
    expect(filterBooks(books, ' ', 'en')).toHaveLength(3);
    expect(lastOpenedBook(books)?.id).toBe('c');
    expect(lastOpenedBook([record('x')])).toBeUndefined();
  });
});

describe('finished state', () => {
  it('counts 99.5% or more as finished', () => {
    const at = (fraction: number) => ({ cfi: '', fraction, sectionLabel: '' });
    expect(isFinished(null)).toBe(false);
    expect(isFinished(at(0.994))).toBe(false);
    expect(isFinished(at(0.995))).toBe(true);
    expect(isFinished(at(1))).toBe(true);
  });
});

describe('import pipeline', () => {
  it('hashes a file to 32 hex characters', async () => {
    const hash = await hashFile(new TextEncoder().encode('abc').buffer as ArrayBuffer);
    expect(hash).toBe('ba7816bf8f01cfea414140de5dae2223');
  });

  it('imports a valid EPUB with its metadata', async () => {
    const result = await importBook(file(epub('Harbour Lights', 'Ines Calder'), 'harbour.epub'), deps);
    expect(result.status).toBe('added');
    if (result.status !== 'added') return;
    expect(result.book).toMatchObject({
      title: 'Harbour Lights',
      author: 'Ines Calder',
      language: 'en',
      addedAt: 1000,
    });
    expect(result.book.id).toHaveLength(32);
    expect(await getBookFile(result.book.id)).toBeDefined();
  });

  it('returns the existing book for a second import of the same file', async () => {
    const data = epub('Twice');
    const first = await importBook(file(data, 'a.epub'), deps);
    const second = await importBook(file(data, 'copy.epub'), deps);
    expect(second.status).toBe('duplicate');
    if (first.status === 'added' && second.status === 'duplicate') expect(second.book.id).toBe(first.book.id);
    expect(await listBooks()).toHaveLength(1);
  });

  it('rejects a file that is not an EPUB', async () => {
    const result = await importBook(file('plain text', 'notes.epub'), deps);
    expect(result).toEqual({ status: 'error', code: 'not-epub' });
    expect(await listBooks()).toHaveLength(0);
  });

  it('rejects a damaged EPUB', async () => {
    const data = epub('Broken');
    const result = await importBook(file(data.slice(0, Math.floor(data.length / 2)), 'broken.epub'), deps);
    expect(result).toEqual({ status: 'error', code: 'damaged' });
  });

  it('reports DRM from the parser', async () => {
    const result = await importBook(file(epub('Locked'), 'locked.epub'), {
      ...deps,
      parse: async () => {
        throw new BookError('drm');
      },
    });
    expect(result).toEqual({ status: 'error', code: 'drm' });
  });
});
