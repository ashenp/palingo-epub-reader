import { create } from 'zustand';
import type { BookErrorCode } from '../engine/types';
import { releaseCoverUrl } from '../ui/cover';
import { listBooks, removeBook } from './books';
import type { BookRecord } from './db';
import { type ImportResult, importBook, requestPersistentStorage, resizeCoverInBrowser } from './import';

export type ImportStatus = 'reading' | 'added' | 'duplicate' | 'error';

export interface ImportItem {
  key: string;
  fileName: string;
  status: ImportStatus;
  code?: BookErrorCode | 'storage';
  bookId?: string;
}

interface LibraryState {
  books: BookRecord[];
  loaded: boolean;
  imports: ImportItem[];
  refresh: () => Promise<void>;
  /** Import files one by one. A failed file does not stop the others. */
  importFiles: (files: File[]) => Promise<ImportItem[]>;
  dismissImports: () => void;
  /** Import one file without the import list (the open route shows its own state). */
  importOne: (file: File) => Promise<ImportResult>;
  remove: (id: string) => Promise<void>;
  /** Replace one book in the list (after progress or open time changes). */
  upsert: (book: BookRecord) => void;
}

let importCounter = 0;

export const useLibrary = create<LibraryState>((set, get) => ({
  books: [],
  loaded: false,
  imports: [],
  refresh: async () => {
    const books = await listBooks();
    set({ books, loaded: true });
  },
  importFiles: async (files) => {
    const items: ImportItem[] = files.map((file) => ({
      key: `import-${++importCounter}`,
      fileName: file.name,
      status: 'reading',
    }));
    set({ imports: [...get().imports.filter((item) => item.status === 'reading'), ...items] });
    const update = (key: string, patch: Partial<ImportItem>) =>
      set({ imports: get().imports.map((item) => (item.key === key ? { ...item, ...patch } : item)) });

    let added = false;
    for (const [index, file] of files.entries()) {
      const item = items[index];
      if (!item) continue;
      // The engine loads on demand, so the shelf does not pay for it.
      const started = performance.now();
      const { parseBook } = await import('../engine/foliate-engine');
      const result = await importBook(file, { parse: parseBook, resizeCover: resizeCoverInBrowser });
      // User Timing entry for the performance budget (SPEC 9); it stays in this page.
      performance.measure(`import:${file.name}`, { start: started, end: performance.now() });
      if (result.status === 'error') {
        update(item.key, { status: 'error', code: result.code });
        item.status = 'error';
        item.code = result.code;
        continue;
      }
      update(item.key, { status: result.status, bookId: result.book.id });
      item.status = result.status;
      item.bookId = result.book.id;
      if (result.status === 'added') {
        added = true;
        set({ books: [...get().books.filter((book) => book.id !== result.book.id), result.book] });
      }
    }
    if (added) void requestPersistentStorage();
    return items;
  },
  importOne: async (file) => {
    const { parseBook } = await import('../engine/foliate-engine');
    const result = await importBook(file, { parse: parseBook, resizeCover: resizeCoverInBrowser });
    if (result.status === 'added') {
      set({ books: [...get().books.filter((book) => book.id !== result.book.id), result.book] });
      void requestPersistentStorage();
    }
    return result;
  },
  dismissImports: () => set({ imports: get().imports.filter((item) => item.status === 'reading') }),
  remove: async (id) => {
    await removeBook(id);
    releaseCoverUrl(id);
    set({ books: get().books.filter((book) => book.id !== id) });
  },
  upsert: (book) => set({ books: [...get().books.filter((item) => item.id !== book.id), book] }),
}));
