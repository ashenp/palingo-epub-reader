import { useEffect, useMemo, useState } from 'react';
import { bookmarksOnPage } from './annotations-actions';
import { useReader } from './reader-store';

/** True when the current page has a bookmark. */
export function usePageBookmarked(): boolean {
  const annotations = useReader((state) => state.annotations);
  const location = useReader((state) => state.location);
  const engine = useReader((state) => state.engine);
  return useMemo(
    () => (engine ? bookmarksOnPage(annotations, location, (a, b) => engine.compare(a, b)).length > 0 : false),
    [annotations, location, engine],
  );
}

/** A 14 × 22 px accent ribbon at the top right of a bookmarked page (SPEC 6.6). */
export function BookmarkRibbon({ label }: { label: string }) {
  const bookmarked = usePageBookmarked();
  const engine = useReader((state) => state.engine);
  const location = useReader((state) => state.location);
  const barsVisible = useReader((state) => state.barsVisible);
  const [right, setRight] = useState(32);

  // Measure again after each move, because the layout can change with the page.
  const cfi = location?.cfi;
  useEffect(() => {
    if (!bookmarked || !engine || !cfi) return;
    const rect = engine.pageRect();
    if (rect) setRight(Math.max(16, window.innerWidth - rect.right + 8));
  }, [bookmarked, engine, cfi]);

  if (!bookmarked) return null;
  return (
    <svg
      role="img"
      aria-label={label}
      data-testid="bookmark-ribbon"
      width="14"
      height="22"
      viewBox="0 0 14 22"
      className="pointer-events-none absolute top-0 z-10 fill-accent drop-shadow-[0_1px_1px_rgb(var(--shadow-rgb)/18%)] transition-transform transition-panel"
      // The ribbon hangs below the top bar while the bar shows, and from the page edge when it hides.
      style={{ right, transform: `translateY(${barsVisible ? 48 : 0}px)` }}
    >
      <path d="M0 0h14v22l-7-5.5L0 22z" />
    </svg>
  );
}
