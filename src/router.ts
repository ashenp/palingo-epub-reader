import { useSyncExternalStore } from 'react';
import { parseOpenRoute } from './links/url';

/** Hash routes: `#/` is the shelf, `#/book/<bookId>` is the reader. */
export type Route =
  | { name: 'shelf' }
  | { name: 'book'; bookId: string }
  | { name: 'open'; url: string; token: string | null };

export function parseRoute(hash: string): Route {
  if (hash.startsWith('#/open?')) {
    const open = parseOpenRoute(hash);
    if (open) return { name: 'open', url: open.url, token: open.token };
  }
  const match = /^#\/book\/([0-9a-f]{8,64})\/?$/i.exec(hash);
  if (match?.[1]) return { name: 'book', bookId: match[1].toLowerCase() };
  return { name: 'shelf' };
}

export function bookPath(bookId: string): string {
  return `#/book/${bookId}`;
}

function subscribe(callback: () => void): () => void {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return parseRoute(hash);
}

/** Go to a route. The browser keeps history, so Back returns to the shelf. */
export function navigate(hash: string): void {
  if (window.location.hash === hash) return;
  window.location.hash = hash;
}

/** Leave the reader: go Back when the shelf is the previous entry, else replace. */
export function goToShelf(): void {
  const state = window.history.state as { fromShelf?: boolean } | null;
  if (state?.fromShelf) {
    window.history.back();
    return;
  }
  window.location.hash = '#/';
}

/** Open a book from the shelf, and mark the entry so the reader can go Back. */
export function openBook(bookId: string): void {
  window.history.replaceState({ ...(window.history.state ?? {}) }, '');
  window.history.pushState({ fromShelf: true }, '', bookPath(bookId));
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

/** Replace the current entry with a book, so Back does not run the open route again (SPEC 15.3). */
export function replaceWithBook(bookId: string): void {
  window.history.replaceState(window.history.state, '', bookPath(bookId));
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

/** Go to the open route for a book link. */
export function openLink(hash: string): void {
  window.location.hash = hash;
}
