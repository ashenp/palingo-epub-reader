import { BookError, type BookErrorCode, type ParsedBook } from '../engine/types';
import { addBook, getBook } from './books';
import type { BookRecord } from './db';

export const MAX_COVER_HEIGHT = 600;

/** First 32 hex characters of the SHA-256 of the data. */
export async function hashFile(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}

export type ImportResult =
  | { status: 'added'; book: BookRecord }
  | { status: 'duplicate'; book: BookRecord }
  | { status: 'error'; code: BookErrorCode | 'storage' };

export interface ImportDeps {
  parse: (file: Blob) => Promise<ParsedBook>;
  /** Scale a cover to 600 px high at most. Returns null when the image cannot be read. */
  resizeCover: (cover: Blob) => Promise<Blob | null>;
  now?: () => number;
}

function titleFromFileName(name: string): string {
  return name
    .replace(/\.epub$/i, '')
    .replace(/[_]+/g, ' ')
    .trim();
}

/**
 * Import one file: hash it, return the existing book for a duplicate, or read
 * the metadata and cover and store the book and its file.
 */
export async function importBook(file: File, deps: ImportDeps): Promise<ImportResult> {
  let data: ArrayBuffer;
  try {
    data = await file.arrayBuffer();
  } catch {
    return { status: 'error', code: 'damaged' };
  }
  const id = await hashFile(data);
  const existing = await getBook(id);
  if (existing) return { status: 'duplicate', book: existing };

  const blob = new Blob([data], { type: 'application/epub+zip' });
  let parsed: ParsedBook;
  try {
    parsed = await deps.parse(blob);
  } catch (error) {
    return { status: 'error', code: error instanceof BookError ? error.code : 'damaged' };
  }

  let cover: Blob | null = null;
  if (parsed.cover) {
    try {
      cover = await deps.resizeCover(parsed.cover);
    } catch {
      cover = null;
    }
  }

  const book: BookRecord = {
    id,
    title: parsed.metadata.title || titleFromFileName(file.name),
    author: parsed.metadata.author,
    language: parsed.metadata.language,
    fileName: file.name,
    size: file.size,
    cover,
    addedAt: (deps.now ?? Date.now)(),
    lastOpenedAt: null,
    progress: null,
  };
  try {
    await addBook(book, blob);
  } catch {
    return { status: 'error', code: 'storage' };
  }
  return { status: 'added', book };
}

/** Scale an image to 600 px high at most, with the browser image decoder. */
export async function resizeCoverInBrowser(cover: Blob): Promise<Blob | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(cover);
  } catch {
    return svgCoverToBitmap(cover);
  }
  try {
    if (bitmap.height <= MAX_COVER_HEIGHT && cover.type !== 'image/svg+xml') return cover;
    return await drawScaled(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

async function drawScaled(source: CanvasImageSource, width: number, height: number): Promise<Blob | null> {
  const scale = Math.min(1, MAX_COVER_HEIGHT / height);
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = new OffscreenCanvas(w, h);
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, w, h);
  return canvas.convertToBlob({ type: 'image/webp', quality: 0.86 });
}

/** SVG covers do not decode with createImageBitmap; draw them through an <img>. */
async function svgCoverToBitmap(cover: Blob): Promise<Blob | null> {
  if (!cover.type.includes('svg')) return null;
  const url = URL.createObjectURL(cover);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const width = image.naturalWidth || 400;
    const height = image.naturalHeight || 600;
    return await drawScaled(image, width, height);
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

let persistRequested = false;

/** Ask the browser to keep the library when storage is low. Once per page. */
export async function requestPersistentStorage(): Promise<void> {
  if (persistRequested) return;
  persistRequested = true;
  try {
    if (!(await navigator.storage?.persisted?.())) await navigator.storage?.persist?.();
  } catch {
    // Not available in this browser. The library still works.
  }
}
