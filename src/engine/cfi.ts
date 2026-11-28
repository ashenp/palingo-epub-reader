import { compare } from '@foliate/epubcfi.js';

/** Compare two EPUB CFIs in book order: negative, zero, or positive. */
export function compareCfi(a: string, b: string): number {
  try {
    return compare(a, b);
  } catch {
    return a.localeCompare(b);
  }
}
