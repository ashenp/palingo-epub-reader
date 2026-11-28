/** Where the user clicked the Palingo link. */
export type PalingoPlace = 'reader-toolbar' | 'shelf-menu' | 'welcome-book';

export const PALINGO_BASE_URL = 'https://app.palingo.pro/ebook/';

/**
 * The Palingo link for one place (SPEC 5.4). No book data goes in the URL.
 * Pure function.
 */
export function palingoUrl(place: PalingoPlace): string {
  const params = new URLSearchParams({
    utm_source: 'palingo-epub-reader',
    utm_medium: 'extension',
    utm_campaign: 'translate-book',
    utm_content: place,
  });
  return `${PALINGO_BASE_URL}?${params.toString()}`;
}

/** True for a link inside the welcome book that points to Palingo. */
export function isWelcomePalingoLink(href: string): boolean {
  try {
    const url = new URL(href);
    const base = new URL(PALINGO_BASE_URL);
    return url.origin === base.origin && url.pathname === base.pathname;
  } catch {
    return false;
  }
}
