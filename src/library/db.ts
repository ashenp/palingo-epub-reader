import { type DBSchema, type IDBPDatabase, openDB } from 'idb';

export const DB_NAME = 'palingo-epub-reader';
export const DB_VERSION = 1;

/** The saved reading position. */
export interface Progress {
  cfi: string;
  fraction: number;
  sectionLabel: string;
}

export interface BookRecord {
  /** First 32 hex characters of the SHA-256 of the file. */
  id: string;
  title: string;
  author: string;
  language: string;
  fileName: string;
  size: number;
  /** The cover, 600 px high at most, or null. */
  cover: Blob | null;
  addedAt: number;
  /** Null until the user opens the book. */
  lastOpenedAt: number | null;
  progress: Progress | null;
}

export interface FileRecord {
  bookId: string;
  blob: Blob;
}

export type AnnotationType = 'bookmark' | 'highlight';
export type HighlightColor = 'gold' | 'rose' | 'sage' | 'sky';

export interface AnnotationRecord {
  /** UUID. */
  id: string;
  bookId: string;
  type: AnnotationType;
  cfi: string;
  /** The selected text (highlights), or the start of the page (bookmarks). 2,000 characters maximum. */
  text: string;
  note: string;
  color: HighlightColor | null;
  sectionLabel: string;
  /** Book fraction (0 to 1) at the position, for "Chapter — 42%" lines. Not in SPEC 5.3; see ARCHITECTURE.md. */
  fraction: number;
  createdAt: number;
  updatedAt: number;
}

export interface ReaderSchema extends DBSchema {
  books: { key: string; value: BookRecord };
  files: { key: string; value: FileRecord };
  annotations: { key: string; value: AnnotationRecord; indexes: { bookId: string } };
}

export type ReaderDB = IDBPDatabase<ReaderSchema>;

let dbPromise: Promise<ReaderDB> | null = null;

/** Open (and create on first use) the database. */
export function openReaderDB(): Promise<ReaderDB> {
  dbPromise ??= openDB<ReaderSchema>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('books', { keyPath: 'id' });
        db.createObjectStore('files', { keyPath: 'bookId' });
        const annotations = db.createObjectStore('annotations', { keyPath: 'id' });
        annotations.createIndex('bookId', 'bookId');
      }
    },
    blocking() {
      // A newer version waits in another tab. Close so that it can upgrade.
      void dbPromise?.then((db) => db.close());
      dbPromise = null;
    },
  });
  return dbPromise;
}

/** Close the database and forget the connection (tests). */
export async function closeReaderDB(): Promise<void> {
  const db = await dbPromise;
  db?.close();
  dbPromise = null;
}
